from fastapi import APIRouter, Depends, Query, status as http_status
from sqlalchemy.orm import Session, joinedload
from typing import Optional, List
from uuid import UUID
from math import ceil

from app.core.dependencies import get_db, get_current_user
from app.models.user import User
from app.schemas.follow_up import FollowUpCreate, FollowUpUpdate, FollowUpOut, CompleteFollowUpRequest
from app.schemas.activity import ActivityOut
from app.schemas.common import PaginatedResponse
from app.models.follow_up import FollowUpStatus
from app.services.follow_up_service import follow_up_service
from app.repositories.follow_up_repo import follow_up_repo, is_follow_up_overdue

router = APIRouter(prefix="/follow-ups", tags=["Follow-ups"])


def _enrich(fu) -> FollowUpOut:
    """Add embedded client data to follow-up output and reflect real-time overdue status."""
    out = FollowUpOut.model_validate(fu)
    if is_follow_up_overdue(fu):
        out.status = FollowUpStatus.overdue
    if fu.client:
        out.client_name = fu.client.name
        out.client_company = fu.client.company_name
        out.client_priority = fu.client.priority.value if fu.client.priority else None
        if fu.client.current_status:
            out.client_status_name = fu.client.current_status.name
            out.client_status_color = fu.client.current_status.color
    return out


@router.get("", response_model=PaginatedResponse)
@router.get("/", response_model=PaginatedResponse)
def list_follow_ups(
    filter_type: Optional[str] = Query(None, pattern="^(today|upcoming|overdue|completed|cancelled)?$"),
    branch: Optional[str] = Query(None, description="Admin branch filter"),
    search: Optional[str] = Query(None, max_length=100, description="Search by title, client name, company, or phone"),
    sort_dir: Optional[str] = Query(None, pattern="^(asc|desc)?$", description="Sort direction for follow_up_date and follow_up_time"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.models.user import UserRole
    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")
    branch_filter = branch if is_admin else None
    items, total = follow_up_repo.get_all(
        db,
        current_user.id,
        filter_type,
        page,
        page_size,
        is_admin=is_admin,
        branch=current_user.branch,
        branch_filter=branch_filter,
        search=search,
        sort_dir=sort_dir,
    )
    return PaginatedResponse(
        items=[_enrich(fu) for fu in items],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=ceil(total / page_size) if total > 0 else 0,
    )


@router.post("", response_model=FollowUpOut, status_code=http_status.HTTP_201_CREATED)
@router.post("/", response_model=FollowUpOut, status_code=http_status.HTTP_201_CREATED)
def create_follow_up(
    data: FollowUpCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.models.user import UserRole
    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")
    fu = follow_up_service.create_follow_up(db, data, current_user.id, is_admin=is_admin, branch=current_user.branch)
    return FollowUpOut.model_validate(fu)


@router.get("/timeline", response_model=List[ActivityOut])
def get_activity_timeline(
    limit: int = Query(50, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return recent activity timeline scoped to user/branch permissions."""
    from app.models.activity import Activity
    from app.models.client import Client
    from app.models.user import UserRole
    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")

    query = (
        db.query(Activity)
        .join(Client, Activity.client_id == Client.id)
        .options(
            joinedload(Activity.user),
            joinedload(Activity.client).load_only(Client.id, Client.name, Client.branch),
        )
        .filter(Client.deleted_at.is_(None))
    )
    if not is_admin:
        from sqlalchemy import or_
        if current_user.branch and current_user.branch != "both":
            query = query.filter(Client.branch == current_user.branch)
        query = query.filter(
            or_(
                Client.assigned_to == current_user.id,
                Client.created_by == current_user.id,
                Activity.user_id == current_user.id,
            )
        )

    activities = query.order_by(Activity.created_at.desc()).limit(limit).all()
    results = []
    for a in activities:
        out = ActivityOut.model_validate(a)
        if a.user:
            out.user_name = a.user.name
        if a.client:
            out.client_name = a.client.name
            out.branch = a.client.branch
        results.append(out)
    return results


@router.get("/{follow_up_id}", response_model=FollowUpOut)
def get_follow_up(
    follow_up_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.models.user import UserRole
    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")
    fu = follow_up_service.get_follow_up_or_404(db, follow_up_id, current_user.id, is_admin=is_admin, branch=current_user.branch)
    return _enrich(fu)


@router.put("/{follow_up_id}", response_model=FollowUpOut)
def update_follow_up(
    follow_up_id: UUID,
    data: FollowUpUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.models.user import UserRole
    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")
    fu = follow_up_service.update_follow_up(db, follow_up_id, data, current_user.id, is_admin=is_admin, branch=current_user.branch)
    return _enrich(fu)


@router.post("/{follow_up_id}/complete", response_model=FollowUpOut)
def complete_follow_up(
    follow_up_id: UUID,
    data: CompleteFollowUpRequest = CompleteFollowUpRequest(),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.models.user import UserRole
    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")
    fu = follow_up_service.complete_follow_up(db, follow_up_id, data, current_user.id, is_admin=is_admin, branch=current_user.branch)
    return _enrich(fu)


@router.post("/{follow_up_id}/cancel", response_model=FollowUpOut)
def cancel_follow_up(
    follow_up_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.models.user import UserRole
    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")
    fu = follow_up_service.cancel_follow_up(db, follow_up_id, current_user.id, is_admin=is_admin, branch=current_user.branch)
    return _enrich(fu)


@router.delete("/{follow_up_id}", status_code=http_status.HTTP_204_NO_CONTENT)
def delete_follow_up(
    follow_up_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.models.user import UserRole
    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")
    follow_up_service.delete_follow_up(db, follow_up_id, current_user.id, is_admin=is_admin, branch=current_user.branch)
