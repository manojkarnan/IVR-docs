"""
WhatsApp Cloud API integration for sending follow-up reminders.

CRITICAL RULES:
1. Reminders are sent ONLY to the assigned employee's WhatsApp number.
2. NEVER send any message to the client.
3. If no provider is configured, log with status='skipped' — never pretend sent.
4. Track every attempt in the whatsapp_logs table.
"""

import logging
from datetime import datetime
from typing import Optional
import pytz

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.follow_up import FollowUp
from app.models.user import User
from app.models.whatsapp_log import WhatsAppLog, WhatsAppStatus

logger = logging.getLogger("leadflow.whatsapp")

IST = pytz.timezone("Asia/Kolkata")


def _format_time_ist(fu: FollowUp) -> str:
    """Format follow-up time in IST for the message."""
    if fu.follow_up_time:
        return fu.follow_up_time.strftime("%I:%M %p")
    return "Not specified"


def _build_whatsapp_message(
    employee_name: str,
    client_name: str,
    client_phone: str,
    scheduled_time: str,
    notes: Optional[str] = None,
) -> str:
    """Build the WhatsApp reminder message body."""
    msg = f"""Hi {employee_name}! Follow-up Reminder 🔔

It is time to contact your client.

Client: {client_name}
Client Phone: {client_phone}
Scheduled Time: {scheduled_time}"""

    if notes:
        msg += f"\nNotes: {notes}"

    msg += "\n\nPlease call the client and update the follow-up status in LeadFlow CRM."
    return msg


def is_whatsapp_configured() -> bool:
    """Check if WhatsApp provider is properly configured."""
    return (
        settings.WHATSAPP_ENABLED
        and bool(settings.WHATSAPP_PHONE_NUMBER_ID)
        and bool(settings.WHATSAPP_ACCESS_TOKEN)
    )


def send_whatsapp_reminder(db: Session, follow_up: FollowUp) -> Optional[WhatsAppLog]:
    """
    Send a WhatsApp reminder to the assigned employee for a follow-up.

    Returns the WhatsAppLog entry, or None if no employee/phone found.
    """
    client = follow_up.client
    if not client:
        logger.warning("Follow-up %s has no client — skipping WhatsApp", follow_up.id)
        return None

    # Determine the assigned employee
    # Priority: client.assigned_to > follow_up.created_by
    assigned_user_id = client.assigned_to or follow_up.created_by

    employee = db.query(User).filter(User.id == assigned_user_id).first()
    if not employee:
        logger.error(
            "Cannot find assigned employee %s for follow-up %s",
            assigned_user_id, follow_up.id,
        )
        log = WhatsAppLog(
            follow_up_id=follow_up.id,
            recipient_user_id=assigned_user_id,
            message_body="Employee not found in database",
            status=WhatsAppStatus.failed,
            error_message=f"Employee {assigned_user_id} not found",
        )
        db.add(log)
        return log

    recipient_phone = employee.whatsapp_phone
    if not recipient_phone:
        logger.warning(
            "Employee %s (%s) has no WhatsApp phone number — recording error",
            employee.name, employee.id,
        )
        log = WhatsAppLog(
            follow_up_id=follow_up.id,
            recipient_user_id=employee.id,
            recipient_phone=None,
            message_body="No WhatsApp phone number configured for employee",
            status=WhatsAppStatus.failed,
            error_message=f"Employee '{employee.name}' has no WhatsApp phone number. Admin should update the phone number in Employee Management.",
        )
        db.add(log)
        return log

    # Build message
    scheduled_time_str = _format_time_ist(follow_up)
    message = _build_whatsapp_message(
        employee_name=employee.name,
        client_name=client.name,
        client_phone=client.phone or "N/A",
        scheduled_time=scheduled_time_str,
        notes=follow_up.notes,
    )

    # Check if provider is configured
    if not is_whatsapp_configured():
        logger.info(
            "WhatsApp not configured — recording SKIPPED for follow-up %s (employee: %s)",
            follow_up.id, employee.name,
        )
        log = WhatsAppLog(
            follow_up_id=follow_up.id,
            recipient_user_id=employee.id,
            recipient_phone=recipient_phone,
            message_body=message,
            status=WhatsAppStatus.skipped,
            error_message="WhatsApp provider not configured. Set WHATSAPP_ENABLED=True and configure API credentials.",
        )
        db.add(log)
        return log

    # Send via Meta Cloud API
    return _send_via_cloud_api(db, follow_up, employee, recipient_phone, message)


def _send_via_cloud_api(
    db: Session,
    follow_up: FollowUp,
    employee: User,
    phone: str,
    message: str,
) -> WhatsAppLog:
    """Send message via Meta WhatsApp Cloud API."""
    import httpx

    log = WhatsAppLog(
        follow_up_id=follow_up.id,
        recipient_user_id=employee.id,
        recipient_phone=phone,
        message_body=message,
        status=WhatsAppStatus.pending,
    )
    db.add(log)
    db.flush()  # Get the log ID

    url = f"{settings.WHATSAPP_API_URL}/{settings.WHATSAPP_PHONE_NUMBER_ID}/messages"
    headers = {
        "Authorization": f"Bearer {settings.WHATSAPP_ACCESS_TOKEN}",
        "Content-Type": "application/json",
    }

    # Format phone for API (remove + prefix if present, API expects digits only)
    api_phone = phone.lstrip("+")

    payload = {
        "messaging_product": "whatsapp",
        "to": api_phone,
        "type": "text",
        "text": {"body": message},
    }

    try:
        with httpx.Client(timeout=30.0) as client:
            response = client.post(url, json=payload, headers=headers)

        if response.status_code in (200, 201):
            data = response.json()
            msg_id = data.get("messages", [{}])[0].get("id", "")
            log.status = WhatsAppStatus.sent
            log.provider_message_id = msg_id
            log.sent_at = datetime.now(IST)
            logger.info(
                "WhatsApp sent to %s (%s) for follow-up %s — msg_id: %s",
                employee.name, phone, follow_up.id, msg_id,
            )
        else:
            error_body = response.text[:500]
            log.status = WhatsAppStatus.failed
            log.error_message = f"HTTP {response.status_code}: {error_body}"
            logger.error(
                "WhatsApp API error for follow-up %s: %s %s",
                follow_up.id, response.status_code, error_body,
            )
    except httpx.TimeoutException:
        log.status = WhatsAppStatus.failed
        log.error_message = "Request timed out after 30 seconds"
        logger.error("WhatsApp timeout for follow-up %s", follow_up.id)
    except Exception as e:
        log.status = WhatsAppStatus.failed
        log.error_message = str(e)[:500]
        logger.exception("WhatsApp send error for follow-up %s", follow_up.id)

    return log
