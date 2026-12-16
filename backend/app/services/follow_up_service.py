from typing import Optional
from uuid import UUID
from sqlalchemy.orm import Session
from fastapi import HTTPException, status

from app.models.follow_up import FollowUp, FollowUpStatus
from app.models.activity import ActivityType
from app.repositories.follow_up_repo import follow_up_repo
from app.repositories.activity_repo import activity_repo
from app.schemas.follow_up import FollowUpCreate, FollowUpUpdate, CompleteFollowUpRequest
from app.services.client_service import client_service


class FollowUpService:
    def get_follow_up_or_404(
        self,
        db: Session,
        follow_up_id: UUID,
        user_id: UUID,
        is_admin: bool = False,
        branch: Optional[str] = None,
    ) -> FollowUp:
        fu = follow_up_repo.get_by_id(db, follow_up_id, user_id, is_admin=is_admin, branch=branch)
        if not fu:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Follow-up not found")
        return fu

    def create_follow_up(
        self,
        db: Session,
        data: FollowUpCreate,
        user_id: UUID,
        is_admin: bool = False,
        branch: Optional[str] = None,
    ) -> FollowUp:
        # Ensure client exists and belongs to user & branch
        client_service.get_client_or_404(db, data.client_id, user_id, is_admin=is_admin, branch=branch)

        follow_up = follow_up_repo.create(db, data, user_id)

        # Log activity
        activity_repo.log(
            db,
            client_id=data.client_id,
            activity_type=ActivityType.follow_up_created,
            title=f"Follow-up scheduled: {data.title}",
            description=f"Follow-up set for {data.follow_up_date}",
            user_id=user_id,
            metadata={"follow_up_id": str(follow_up.id), "date": str(data.follow_up_date)},
        )
        db.commit()
        return follow_up

    def update_follow_up(
        self,
        db: Session,
        follow_up_id: UUID,
        data: FollowUpUpdate,
        user_id: UUID,
        is_admin: bool = False,
        branch: Optional[str] = None,
    ) -> FollowUp:
        follow_up = self.get_follow_up_or_404(db, follow_up_id, user_id, is_admin=is_admin, branch=branch)
        return follow_up_repo.update(db, follow_up, data)

    def complete_follow_up(
        self,
        db: Session,
        follow_up_id: UUID,
        data: CompleteFollowUpRequest,
        user_id: UUID,
        is_admin: bool = False,
        branch: Optional[str] = None,
    ) -> FollowUp:
        follow_up = self.get_follow_up_or_404(db, follow_up_id, user_id, is_admin=is_admin, branch=branch)

        if follow_up.status == FollowUpStatus.completed:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Follow-up already completed")

        follow_up = follow_up_repo.complete(db, follow_up)

        activity_repo.log(
            db,
            client_id=follow_up.client_id,
            activity_type=ActivityType.follow_up_completed,
            title=f"Follow-up completed: {follow_up.title}",
            description=data.notes,
            user_id=user_id,
            metadata={"follow_up_id": str(follow_up.id)},
        )
        db.commit()
        return follow_up

    def cancel_follow_up(
        self,
        db: Session,
        follow_up_id: UUID,
        user_id: UUID,
        is_admin: bool = False,
        branch: Optional[str] = None,
    ) -> FollowUp:
        follow_up = self.get_follow_up_or_404(db, follow_up_id, user_id, is_admin=is_admin, branch=branch)
        follow_up = follow_up_repo.cancel(db, follow_up)

        activity_repo.log(
            db,
            client_id=follow_up.client_id,
            activity_type=ActivityType.follow_up_cancelled,
            title=f"Follow-up cancelled: {follow_up.title}",
            user_id=user_id,
        )
        db.commit()
        return follow_up

    def delete_follow_up(
        self,
        db: Session,
        follow_up_id: UUID,
        user_id: UUID,
        is_admin: bool = False,
        branch: Optional[str] = None,
    ) -> None:
        follow_up = self.get_follow_up_or_404(db, follow_up_id, user_id, is_admin=is_admin, branch=branch)
        follow_up_repo.soft_delete(db, follow_up)


follow_up_service = FollowUpService()
