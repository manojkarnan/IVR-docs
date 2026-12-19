from typing import List, Optional
from uuid import UUID
from datetime import datetime, timezone
from sqlalchemy.orm import Session, joinedload
from app.models.client import Client
from app.models.follow_up import FollowUp
from app.models.notification import Notification, NotificationType


class NotificationRepository:
    def get_for_user(self, db: Session, user_id: UUID, page: int = 1, page_size: int = 20) -> List[Notification]:
        return (
            db.query(Notification)
            .options(
                joinedload(Notification.client).load_only(Client.id, Client.name, Client.phone),
                joinedload(Notification.follow_up).load_only(
                    FollowUp.id,
                    FollowUp.title,
                    FollowUp.follow_up_date,
                    FollowUp.follow_up_time,
                    FollowUp.status,
                ),
            )
            .filter(Notification.user_id == user_id)
            .order_by(Notification.is_read.asc(), Notification.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
            .all()
        )

    def unread_count(self, db: Session, user_id: UUID) -> int:
        return db.query(Notification).filter(
            Notification.user_id == user_id,
            Notification.is_read == False,
        ).count()

    def get_by_id(self, db: Session, notification_id: UUID, user_id: UUID) -> Optional[Notification]:
        return db.query(Notification).filter(
            Notification.id == notification_id,
            Notification.user_id == user_id,
        ).first()

    def mark_read(self, db: Session, notification: Notification) -> Notification:
        notification.is_read = True
        notification.read_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(notification)
        return notification

    def mark_all_read(self, db: Session, user_id: UUID) -> None:
        db.query(Notification).filter(
            Notification.user_id == user_id,
            Notification.is_read == False,
        ).update({"is_read": True, "read_at": datetime.now(timezone.utc)})
        db.commit()

    def create(
        self,
        db: Session,
        user_id: UUID,
        notification_type: NotificationType,
        title: str,
        body: Optional[str] = None,
        client_id: Optional[UUID] = None,
        follow_up_id: Optional[UUID] = None,
    ) -> Notification:
        notification = Notification(
            user_id=user_id,
            type=notification_type,
            title=title,
            body=body,
            client_id=client_id,
            follow_up_id=follow_up_id,
        )
        db.add(notification)
        db.commit()
        db.refresh(notification)
        return notification


notification_repo = NotificationRepository()
