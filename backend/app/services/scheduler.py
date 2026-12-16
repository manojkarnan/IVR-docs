"""
Background scheduler for automatic follow-up reminder notifications.

Runs as an asyncio background task inside the FastAPI lifespan. Every
SCHEDULER_INTERVAL_SECONDS it scans for pending follow-ups whose scheduled
date+time has arrived and creates in-app notifications for the assigned user.

CRITICAL POLICY & PRIVACY RULES:
  1. The client must NEVER receive any notification, SMS, or WhatsApp message.
  2. Follow-up reminders are strictly INTERNAL alerts sent ONLY to the
     responsible Admin / Employee assigned to the follow-up (fu.created_by).
  3. The client's phone number is used solely inside the admin's UI for
     the "Call Client" action button.
  4. WhatsApp reminders are dispatched ONLY to the assigned employee's
     personal WhatsApp number (User.whatsapp_phone).

Duplicate prevention:
  - The FollowUp.notification_sent boolean is checked BEFORE creating a
    notification. It is set to True immediately after the notification row
    is inserted, all inside the same DB transaction.
  - WhatsApp logs are checked for existing records with the same follow_up_id
    to prevent duplicate messages.
  - This flag is persisted in the database, so restarting the backend or
    refreshing the page will NOT create duplicate notifications.

Timezone:
  - All comparisons use Asia/Kolkata (IST) timezone consistently.
"""

import asyncio
import logging
from datetime import datetime, date, time, timedelta

import pytz
from sqlalchemy.orm import Session, joinedload

from app.db.session import SessionLocal
from app.models.follow_up import FollowUp, FollowUpStatus
from app.models.notification import Notification, NotificationType
from app.models.user import User, UserRole
from app.models.whatsapp_log import WhatsAppLog

logger = logging.getLogger("leadflow.scheduler")

# How often the scheduler ticks (seconds)
SCHEDULER_INTERVAL_SECONDS = 15

# Grace period after scheduled time before marking as missed/overdue
OVERDUE_GRACE_MINUTES = 2

# Asia/Kolkata timezone
IST = pytz.timezone("Asia/Kolkata")


def _is_due(follow_up: FollowUp, now: datetime) -> bool:
    """Return True if the follow-up's scheduled datetime is <= now (IST)."""
    fu_date: date = follow_up.follow_up_date
    fu_time: time | None = follow_up.follow_up_time

    now_date = now.date()
    now_time = now.time()

    if fu_date > now_date:
        return False

    if fu_date < now_date:
        # Past date → definitely due
        return True

    # Same date — compare times if set
    if fu_time is None:
        # No specific time → treat as due when the date is reached
        return True

    return fu_time <= now_time


def _is_missed(follow_up: FollowUp, now: datetime) -> bool:
    """Return True if a pending follow-up's scheduled time has been missed."""
    fu_date: date = follow_up.follow_up_date
    fu_time: time | None = follow_up.follow_up_time

    if fu_date < now.date():
        return True
    if fu_date > now.date() or fu_time is None:
        return False

    scheduled_dt = IST.localize(datetime.combine(fu_date, fu_time))
    return now >= scheduled_dt + timedelta(minutes=OVERDUE_GRACE_MINUTES)


def _get_target_user_ids(follow_up: FollowUp, admin_ids: list) -> list:
    """Return deduplicated list of user IDs to notify (creator, assignee, active admins)."""
    ids = []
    for uid in [follow_up.created_by, follow_up.client.assigned_to if follow_up.client else None, *admin_ids]:
        if uid and uid not in ids:
            ids.append(uid)
    return ids


def _ensure_notification(
    db: Session,
    user_id,
    notif_type: NotificationType,
    title: str,
    body: str,
    follow_up: FollowUp,
    existing_keys: set | None = None,
) -> bool:
    """Create a notification for (follow_up_id, user_id, type) if it does not already exist."""
    key = (follow_up.id, user_id, notif_type)
    if existing_keys is not None:
        if key in existing_keys:
            return False
    else:
        existing = (
            db.query(Notification.id)
            .filter(
                Notification.follow_up_id == follow_up.id,
                Notification.user_id == user_id,
                Notification.type == notif_type,
            )
            .first()
        )
        if existing:
            return False

    db.add(
        Notification(
            user_id=user_id,
            type=notif_type,
            title=title,
            body=body,
            client_id=follow_up.client_id,
            follow_up_id=follow_up.id,
        )
    )
    if existing_keys is not None:
        existing_keys.add(key)
    return True


def _build_notification_body(follow_up: FollowUp, missed: bool = False) -> str:
    """Build a rich notification body with all required details."""
    client = follow_up.client
    if missed:
        parts = [
            f"Missed scheduled follow-up with {client.name}.",
            "The scheduled time has passed and this follow-up is still Pending.",
            "",
        ]
    else:
        parts = [
            f"It's time to follow up with {client.name}.",
            "Please call the client and discuss the scheduled follow-up details.",
            "",
        ]

    parts.append(f"📋 Follow-up: {follow_up.title}")

    if follow_up.notes:
        parts.append(f"📝 Details: {follow_up.notes}")

    fu_time_str = follow_up.follow_up_time.strftime("%I:%M %p") if follow_up.follow_up_time else "Not set"
    parts.append(f"📅 Scheduled: {follow_up.follow_up_date.strftime('%d %b %Y')} at {fu_time_str}")

    if client.phone:
        parts.append(f"📞 Phone: {client.phone}")

    if client.company_name:
        parts.append(f"🏢 Company: {client.company_name}")

    return "\n".join(parts)


def process_due_follow_ups(db: Session) -> int:
    """
    Check all pending follow-ups whose scheduled time has arrived or been missed,
    create due and overdue in-app notifications, and trigger WhatsApp reminders.

    Returns the number of notifications created.
    """
    now = datetime.now(IST)

    admin_ids = [
        row[0]
        for row in db.query(User.id)
        .filter(User.role == UserRole.admin, User.is_active == True)  # noqa: E712
        .all()
    ]

    # Fetch all pending/overdue follow-ups up to today (both due and missed)
    follow_ups = (
        db.query(FollowUp)
        .options(joinedload(FollowUp.client))
        .filter(
            FollowUp.status.in_([FollowUpStatus.pending, FollowUpStatus.overdue]),
            FollowUp.deleted_at.is_(None),
            FollowUp.follow_up_date <= now.date(),
        )
        .all()
    )

    if not follow_ups:
        return 0

    fu_ids = [fu.id for fu in follow_ups]
    client_ids = list({fu.client_id for fu in follow_ups if fu.client_id})

    # Batch-fetch existing notification keys and per-client counts (max 1 due + 2 overdue = 3 per profile)
    existing_keys = set(
        db.query(Notification.follow_up_id, Notification.user_id, Notification.type)
        .filter(
            Notification.follow_up_id.in_(fu_ids),
            Notification.type.in_([NotificationType.follow_up_due, NotificationType.follow_up_overdue]),
        )
        .all()
    )
    client_type_counts: dict[tuple, int] = {}
    if client_ids:
        for cid, uid, ntype in (
            db.query(Notification.client_id, Notification.user_id, Notification.type)
            .filter(
                Notification.client_id.in_(client_ids),
                Notification.type.in_([NotificationType.follow_up_due, NotificationType.follow_up_overdue]),
            )
            .all()
        ):
            k = (cid, uid, ntype)
            client_type_counts[k] = client_type_counts.get(k, 0) + 1
    logged_wa_ids = {
        row[0]
        for row in db.query(WhatsAppLog.follow_up_id)
        .filter(WhatsAppLog.follow_up_id.in_(fu_ids))
        .all()
    }

    count = 0
    dirty = False
    for fu in follow_ups:
        if not fu.client or not _is_due(fu, now):
            continue

        target_user_ids = _get_target_user_ids(fu, admin_ids)

        # 1. Scheduled-time reminder notification (max 1 per client profile per user)
        if not fu.notification_sent:
            due_body = _build_notification_body(fu, missed=False)
            for uid in target_user_ids:
                due_key = (fu.client_id, uid, NotificationType.follow_up_due)
                if client_type_counts.get(due_key, 0) >= 1:
                    continue
                if _ensure_notification(
                    db,
                    uid,
                    NotificationType.follow_up_due,
                    f"Follow-up Reminder: {fu.client.name}",
                    due_body,
                    fu,
                    existing_keys=existing_keys,
                ):
                    client_type_counts[due_key] = client_type_counts.get(due_key, 0) + 1
                    count += 1
            if fu.id not in logged_wa_ids:
                _send_whatsapp_if_needed(db, fu)
                logged_wa_ids.add(fu.id)
            fu.notification_sent = True
            dirty = True

        # 2. Missed / overdue notification (max 2 per client profile per user -> total max 3)
        if _is_missed(fu, now):
            if fu.status != FollowUpStatus.overdue:
                fu.status = FollowUpStatus.overdue
                dirty = True
            missed_body = _build_notification_body(fu, missed=True)
            for uid in target_user_ids:
                overdue_key = (fu.client_id, uid, NotificationType.follow_up_overdue)
                if client_type_counts.get(overdue_key, 0) >= 2:
                    continue
                if _ensure_notification(
                    db,
                    uid,
                    NotificationType.follow_up_overdue,
                    f"Missed Follow-up: {fu.client.name}",
                    missed_body,
                    fu,
                    existing_keys=existing_keys,
                ):
                    client_type_counts[overdue_key] = client_type_counts.get(overdue_key, 0) + 1
                    count += 1

    if count > 0 or dirty:
        db.commit()
        if count > 0:
            logger.info("Created %d follow-up reminder/missed notification(s)", count)

    return count


def _send_whatsapp_if_needed(db: Session, follow_up: FollowUp) -> None:
    """Send WhatsApp reminder if not already sent for this follow-up."""
    # Check for existing WhatsApp log to prevent duplicates
    existing_log = (
        db.query(WhatsAppLog.id)
        .filter(WhatsAppLog.follow_up_id == follow_up.id)
        .first()
    )
    if existing_log:
        logger.debug(
            "WhatsApp already logged for follow-up %s — skipping",
            follow_up.id,
        )
        return

    try:
        from app.services.whatsapp_service import send_whatsapp_reminder
        send_whatsapp_reminder(db, follow_up)
    except Exception:
        logger.exception("Error sending WhatsApp for follow-up %s", follow_up.id)


async def follow_up_scheduler_loop():
    """
    Async loop that ticks every SCHEDULER_INTERVAL_SECONDS.
    Each tick opens its own DB session to avoid session leaks.
    """
    logger.info("Follow-up reminder scheduler started (interval=%ds)", SCHEDULER_INTERVAL_SECONDS)

    while True:
        try:
            db = SessionLocal()
            try:
                process_due_follow_ups(db)
            finally:
                db.close()
        except Exception:
            logger.exception("Error in follow-up scheduler tick")

        await asyncio.sleep(SCHEDULER_INTERVAL_SECONDS)
