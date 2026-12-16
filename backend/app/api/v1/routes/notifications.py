from fastapi import APIRouter, Depends, Query, status as http_status
from sqlalchemy.orm import Session
from typing import List
from uuid import UUID

from app.core.dependencies import get_db, get_current_user
from app.models.user import User
from app.schemas.notification import NotificationOut, UnreadCountOut
from app.repositories.notification_repo import notification_repo
from app.repositories.follow_up_repo import is_follow_up_overdue
from app.models.follow_up import FollowUpStatus

router = APIRouter(prefix="/notifications", tags=["Notifications"])


def _enrich_notification(n) -> NotificationOut:
    """Add embedded client and follow-up data to notification output."""
    out = NotificationOut.model_validate(n)
    if n.client:
        out.client_name = n.client.name
        out.client_phone = n.client.phone
    if n.follow_up:
        out.follow_up_title = n.follow_up.title
        out.follow_up_date = n.follow_up.follow_up_date
        out.follow_up_time = n.follow_up.follow_up_time
        status_val = FollowUpStatus.overdue.value if is_follow_up_overdue(n.follow_up) else (
            n.follow_up.status.value if hasattr(n.follow_up.status, "value") else str(n.follow_up.status)
        )
        out.follow_up_status = status_val
    return out


@router.get("", response_model=List[NotificationOut])
@router.get("/", response_model=List[NotificationOut])
def list_notifications(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=50),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List notifications for the current user (unread first, max 3 follow-up alerts per client profile)."""
    from app.models.notification import NotificationType
    notifications = notification_repo.get_for_user(db, current_user.id, page, page_size)
    filtered = []
    per_client_type_counts: dict[tuple, int] = {}
    for n in notifications:
        ntype = n.type.value if hasattr(n.type, "value") else str(n.type)
        if n.client_id and ntype in (NotificationType.follow_up_due.value, NotificationType.follow_up_overdue.value):
            limit = 1 if ntype == NotificationType.follow_up_due.value else 2
            key = (n.client_id, ntype)
            if per_client_type_counts.get(key, 0) >= limit:
                continue
            per_client_type_counts[key] = per_client_type_counts.get(key, 0) + 1
        filtered.append(_enrich_notification(n))
    return filtered


@router.get("/unread-count", response_model=UnreadCountOut)
def get_unread_count(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get count of unread notifications for badge display."""
    count = notification_repo.unread_count(db, current_user.id)
    return UnreadCountOut(count=count)


@router.put("/{notification_id}/read", response_model=NotificationOut)
def mark_read(
    notification_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Mark a single notification as read."""
    from fastapi import HTTPException
    notification = notification_repo.get_by_id(db, notification_id, current_user.id)
    if not notification:
        raise HTTPException(status_code=http_status.HTTP_404_NOT_FOUND, detail="Notification not found")
    updated = notification_repo.mark_read(db, notification)
    return _enrich_notification(updated)


@router.put("/read-all", status_code=http_status.HTTP_204_NO_CONTENT)
def mark_all_read(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Mark all notifications as read."""
    notification_repo.mark_all_read(db, current_user.id)

