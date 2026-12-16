from typing import Optional, List, Tuple
from uuid import UUID
from datetime import date, datetime, time, timezone
import pytz
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import and_, case, or_
from app.models.follow_up import FollowUp, FollowUpStatus
from app.models.client import Client
from app.schemas.follow_up import FollowUpCreate, FollowUpUpdate

IST = pytz.timezone("Asia/Kolkata")


def _now_ist() -> datetime:
    return datetime.now(IST)


def is_follow_up_overdue(fu: FollowUp, now: Optional[datetime] = None) -> bool:
    """Return True if a follow-up is overdue (status is overdue, or pending past scheduled IST date/time)."""
    if fu.status == FollowUpStatus.overdue:
        return True
    if fu.status != FollowUpStatus.pending:
        return False
    now_ist = now or _now_ist()
    today = now_ist.date()
    if fu.follow_up_date < today:
        return True
    if fu.follow_up_date > today or fu.follow_up_time is None:
        return False
    return fu.follow_up_time < now_ist.time()


class FollowUpRepository:
    def _base_query(
        self,
        db: Session,
        user_id: UUID,
        is_admin: bool = False,
        branch: Optional[str] = None,
        branch_filter: Optional[str] = None,
    ):
        query = (
            db.query(FollowUp)
            .join(Client, FollowUp.client_id == Client.id)
            .filter(
                FollowUp.deleted_at.is_(None),
            )
        )
        if not is_admin:
            if branch and branch != "both":
                query = query.filter(Client.branch == branch)
            elif branch_filter and branch_filter != "all":
                query = query.filter(Client.branch == branch_filter)
            query = query.filter(
                or_(
                    Client.assigned_to == user_id,
                    Client.created_by == user_id,
                    FollowUp.created_by == user_id,
                )
            )
        else:
            if branch_filter and branch_filter != "all":
                query = query.filter(Client.branch == branch_filter)
        return query

    def get_by_id(
        self,
        db: Session,
        follow_up_id: UUID,
        user_id: UUID,
        is_admin: bool = False,
        branch: Optional[str] = None,
    ) -> Optional[FollowUp]:
        return self._base_query(db, user_id, is_admin=is_admin, branch=branch).filter(FollowUp.id == follow_up_id).first()

    def get_for_client(
        self,
        db: Session,
        client_id: UUID,
        user_id: UUID,
        is_admin: bool = False,
        branch: Optional[str] = None,
    ) -> List[FollowUp]:
        return (
            self._base_query(db, user_id, is_admin=is_admin, branch=branch)
            .filter(FollowUp.client_id == client_id)
            .order_by(FollowUp.follow_up_date.desc())
            .all()
        )

    def _client_summary_load(self):
        return joinedload(FollowUp.client).load_only(
            Client.id,
            Client.name,
            Client.company_name,
            Client.priority,
            Client.branch,
            Client.current_status_id,
        ).joinedload(Client.current_status)

    def _overdue_filter(self, today: date, now_time: time):
        return or_(
            FollowUp.status == FollowUpStatus.overdue,
            and_(
                FollowUp.status == FollowUpStatus.pending,
                or_(
                    FollowUp.follow_up_date < today,
                    and_(
                        FollowUp.follow_up_date == today,
                        FollowUp.follow_up_time.isnot(None),
                        FollowUp.follow_up_time < now_time,
                    ),
                ),
            ),
        )

    def _due_today_filter(self, today: date, now_time: time):
        return and_(
            FollowUp.status.in_([FollowUpStatus.pending, FollowUpStatus.overdue]),
            FollowUp.follow_up_date == today,
        )

    def get_today(
        self,
        db: Session,
        user_id: UUID,
        is_admin: bool = False,
        branch: Optional[str] = None,
        branch_filter: Optional[str] = None,
    ) -> List[FollowUp]:
        now = _now_ist()
        return (
            self._base_query(db, user_id, is_admin=is_admin, branch=branch, branch_filter=branch_filter)
            .options(self._client_summary_load())
            .filter(self._due_today_filter(now.date(), now.time()))
            .order_by(FollowUp.follow_up_time.asc().nulls_last())
            .limit(50)
            .all()
        )

    def get_upcoming(
        self,
        db: Session,
        user_id: UUID,
        limit: int = 10,
        is_admin: bool = False,
        branch: Optional[str] = None,
        branch_filter: Optional[str] = None,
    ) -> List[FollowUp]:
        today = _now_ist().date()
        return (
            self._base_query(db, user_id, is_admin=is_admin, branch=branch, branch_filter=branch_filter)
            .options(self._client_summary_load())
            .filter(
                FollowUp.follow_up_date > today,
                FollowUp.status == FollowUpStatus.pending,
            )
            .order_by(FollowUp.follow_up_date.asc(), FollowUp.follow_up_time.asc().nulls_last())
            .limit(limit)
            .all()
        )

    def get_overdue(
        self,
        db: Session,
        user_id: UUID,
        is_admin: bool = False,
        branch: Optional[str] = None,
        branch_filter: Optional[str] = None,
        limit: int = 50,
    ) -> List[FollowUp]:
        now = _now_ist()
        return (
            self._base_query(db, user_id, is_admin=is_admin, branch=branch, branch_filter=branch_filter)
            .options(self._client_summary_load())
            .filter(self._overdue_filter(now.date(), now.time()))
            .order_by(FollowUp.follow_up_date.asc(), FollowUp.follow_up_time.asc().nulls_last())
            .limit(limit)
            .all()
        )

    def get_all(
        self,
        db: Session,
        user_id: UUID,
        filter_type: Optional[str] = None,
        page: int = 1,
        page_size: int = 20,
        is_admin: bool = False,
        branch: Optional[str] = None,
        branch_filter: Optional[str] = None,
        search: Optional[str] = None,
        sort_dir: Optional[str] = None,
    ) -> Tuple[List[FollowUp], int]:
        now = _now_ist()
        today = now.date()
        now_time = now.time()
        base_q = self._base_query(
            db, user_id, is_admin=is_admin, branch=branch, branch_filter=branch_filter
        )

        if search and search.strip():
            pattern = f"%{search.strip()}%"
            base_q = base_q.filter(
                or_(
                    FollowUp.title.ilike(pattern),
                    Client.name.ilike(pattern),
                    Client.company_name.ilike(pattern),
                    Client.phone.ilike(pattern),
                )
            )

        if filter_type == "today":
            base_q = base_q.filter(self._due_today_filter(today, now_time))
        elif filter_type == "upcoming":
            base_q = base_q.filter(FollowUp.follow_up_date > today, FollowUp.status == FollowUpStatus.pending)
        elif filter_type == "overdue":
            base_q = base_q.filter(self._overdue_filter(today, now_time))
        elif filter_type == "completed":
            base_q = base_q.filter(FollowUp.status == FollowUpStatus.completed)
        elif filter_type == "cancelled":
            base_q = base_q.filter(FollowUp.status == FollowUpStatus.cancelled)
        else:
            base_q = base_q.filter(FollowUp.status.in_([FollowUpStatus.pending, FollowUpStatus.overdue]))

        total = base_q.count()

        effective_dir = sort_dir if sort_dir in ("asc", "desc") else (
            "desc" if filter_type in ("completed", "cancelled") else "asc"
        )
        if effective_dir == "desc":
            order_clauses = (
                FollowUp.follow_up_date.desc(),
                FollowUp.follow_up_time.desc().nulls_last(),
                FollowUp.created_at.desc(),
            )
        elif filter_type in (None, ""):
            is_past_date = case((FollowUp.follow_up_date >= today, 0), else_=1)
            order_clauses = (
                is_past_date.asc(),
                FollowUp.follow_up_date.asc(),
                FollowUp.follow_up_time.asc().nulls_last(),
                FollowUp.created_at.asc(),
            )
        else:
            order_clauses = (
                FollowUp.follow_up_date.asc(),
                FollowUp.follow_up_time.asc().nulls_last(),
                FollowUp.created_at.asc(),
            )

        items = (
            base_q.options(self._client_summary_load())
            .order_by(*order_clauses)
            .offset((page - 1) * page_size)
            .limit(page_size)
            .all()
        )
        return items, total

    def create(self, db: Session, data: FollowUpCreate, user_id: UUID) -> FollowUp:
        client = db.query(Client).filter(Client.id == data.client_id).first()
        client_branch = client.branch if client else "chennai"
        follow_up = FollowUp(
            client_id=data.client_id,
            title=data.title,
            follow_up_date=data.follow_up_date,
            follow_up_time=data.follow_up_time,
            notes=data.notes,
            created_by=user_id,
            branch=client_branch,
        )
        db.add(follow_up)
        db.commit()
        db.refresh(follow_up)
        return follow_up

    def update(self, db: Session, follow_up: FollowUp, data: FollowUpUpdate) -> FollowUp:
        update_data = data.model_dump(exclude_unset=True)
        for field, value in update_data.items():
            setattr(follow_up, field, value)
        # If rescheduled to the future, restore pending status and allow new reminder notification
        if "follow_up_date" in update_data or "follow_up_time" in update_data:
            if follow_up.status == FollowUpStatus.overdue and not is_follow_up_overdue(follow_up):
                follow_up.status = FollowUpStatus.pending
                follow_up.notification_sent = False
        db.commit()
        db.refresh(follow_up)
        return follow_up

    def complete(self, db: Session, follow_up: FollowUp) -> FollowUp:
        follow_up.status = FollowUpStatus.completed
        follow_up.completed_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(follow_up)
        return follow_up

    def cancel(self, db: Session, follow_up: FollowUp) -> FollowUp:
        follow_up.status = FollowUpStatus.cancelled
        db.commit()
        db.refresh(follow_up)
        return follow_up

    def soft_delete(self, db: Session, follow_up: FollowUp) -> None:
        follow_up.deleted_at = datetime.now(timezone.utc)
        db.commit()

    def count_today(
        self,
        db: Session,
        user_id: UUID,
        is_admin: bool = False,
        branch: Optional[str] = None,
        branch_filter: Optional[str] = None,
    ) -> int:
        now = _now_ist()
        return self._base_query(db, user_id, is_admin=is_admin, branch=branch, branch_filter=branch_filter).filter(
            self._due_today_filter(now.date(), now.time())
        ).count()

    def count_upcoming(
        self,
        db: Session,
        user_id: UUID,
        is_admin: bool = False,
        branch: Optional[str] = None,
        branch_filter: Optional[str] = None,
    ) -> int:
        today = _now_ist().date()
        return self._base_query(db, user_id, is_admin=is_admin, branch=branch, branch_filter=branch_filter).filter(
            FollowUp.follow_up_date > today,
            FollowUp.status == FollowUpStatus.pending,
        ).count()

    def count_overdue(
        self,
        db: Session,
        user_id: UUID,
        is_admin: bool = False,
        branch: Optional[str] = None,
        branch_filter: Optional[str] = None,
    ) -> int:
        now = _now_ist()
        return self._base_query(db, user_id, is_admin=is_admin, branch=branch, branch_filter=branch_filter).filter(
            self._overdue_filter(now.date(), now.time())
        ).count()


follow_up_repo = FollowUpRepository()
