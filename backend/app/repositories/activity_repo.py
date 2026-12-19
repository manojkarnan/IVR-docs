from typing import List, Any, Dict, Optional
from uuid import UUID
from sqlalchemy.orm import Session, joinedload
from app.models.activity import Activity, ActivityType
from app.models.client import Client
from app.models.user import User


class ActivityRepository:
    def get_for_client(self, db: Session, client_id: UUID, limit: int = 50) -> List[Activity]:
        return (
            db.query(Activity)
            .options(
                joinedload(Activity.user).load_only(User.id, User.name, User.branch),
                joinedload(Activity.client).load_only(Client.id, Client.branch),
            )
            .filter(Activity.client_id == client_id)
            .order_by(Activity.created_at.desc())
            .limit(limit)
            .all()
        )

    def log(
        self,
        db: Session,
        client_id: UUID,
        activity_type: ActivityType,
        title: str,
        description: Optional[str] = None,
        user_id: Optional[UUID] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> Activity:
        activity = Activity(
            client_id=client_id,
            user_id=user_id,
            type=activity_type,
            title=title,
            description=description,
            metadata_=metadata,
        )
        db.add(activity)
        db.flush()  # flush so ID is generated but transaction not committed yet
        return activity


activity_repo = ActivityRepository()
