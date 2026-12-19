import os
import threading
import time
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from sqlalchemy import func, case, or_, and_
from typing import List, Optional

from app.core.dependencies import get_db, get_current_user
from app.models.user import User, UserRole
from app.models.status import Status
from app.models.client import Client
from app.models.follow_up import FollowUp, FollowUpStatus
from app.repositories.follow_up_repo import follow_up_repo, is_follow_up_overdue, _now_ist
from app.schemas.notification import DashboardStats
from app.schemas.follow_up import FollowUpOut

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])

_STATUS_MAP_LOCK = threading.Lock()
_STATUS_MAP_CACHE: tuple[dict, float] | None = None
_STATUS_MAP_TTL_SECONDS = 300.0


def _get_kpi_status_map(db: Session) -> dict:
    global _STATUS_MAP_CACHE
    use_cache = not os.environ.get("PYTEST_CURRENT_TEST")
    if use_cache:
        now = time.monotonic()
        with _STATUS_MAP_LOCK:
            if _STATUS_MAP_CACHE and _STATUS_MAP_CACHE[1] > now:
                return _STATUS_MAP_CACHE[0]
    rows = (
        db.query(Status.slug, Status.id)
        .filter(Status.slug.in_(["won", "lost", "new_lead"]))
        .all()
    )
    status_map = {slug: sid for slug, sid in rows}
    if use_cache:
        with _STATUS_MAP_LOCK:
            _STATUS_MAP_CACHE = (status_map, time.monotonic() + _STATUS_MAP_TTL_SECONDS)
    return status_map


@router.get("/stats", response_model=DashboardStats)
def get_dashboard_stats(
    branch: Optional[str] = Query(None, description="Admin branch filter: chennai, hosur, or all"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return all dashboard KPI counts scoped to branch using consolidated aggregate queries."""
    user_id = current_user.id
    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")
    branch_filter = branch if (is_admin or current_user.branch == "both") else None

    # 1. Cached won/lost/new_lead status IDs (avoids a DB round-trip per dashboard load)
    status_map = _get_kpi_status_map(db)
    new_lead_id = status_map.get("new_lead")
    won_id = status_map.get("won")
    lost_id = status_map.get("lost")

    # 2. Consolidated client KPIs in 1 query
    client_filters = [Client.deleted_at.is_(None)]
    if not is_admin and current_user.branch != "both":
        if current_user.branch:
            client_filters.append(Client.branch == current_user.branch)
        client_filters.append(or_(Client.assigned_to == user_id, Client.created_by == user_id))
    elif branch_filter and branch_filter != "all":
        client_filters.append(Client.branch == branch_filter)

    client_agg = db.query(
        func.count(Client.id).label("total_clients"),
        func.coalesce(func.sum(case((Client.current_status_id == new_lead_id, 1), else_=0)), 0).label("new_leads") if new_lead_id else func.literal(0).label("new_leads"),
        func.coalesce(func.sum(case((Client.current_status_id == won_id, 1), else_=0)), 0).label("won_leads") if won_id else func.literal(0).label("won_leads"),
        func.coalesce(func.sum(case((Client.current_status_id == lost_id, 1), else_=0)), 0).label("lost_leads") if lost_id else func.literal(0).label("lost_leads"),
    ).filter(*client_filters).one()

    # 3. Consolidated follow-up KPIs in 1 query (IST-aware)
    now_ist = _now_ist()
    today = now_ist.date()
    now_time = now_ist.time()
    fu_filters = [
        FollowUp.deleted_at.is_(None),
        FollowUp.status.in_([FollowUpStatus.pending, FollowUpStatus.overdue]),
    ]
    if not is_admin and current_user.branch != "both":
        if current_user.branch:
            fu_filters.append(Client.branch == current_user.branch)
        fu_filters.append(or_(Client.assigned_to == user_id, Client.created_by == user_id, FollowUp.created_by == user_id))
    elif branch_filter and branch_filter != "all":
        fu_filters.append(Client.branch == branch_filter)

    is_overdue_expr = follow_up_repo._overdue_filter(today, now_time)
    is_today_expr = follow_up_repo._due_today_filter(today, now_time)
    is_upcoming_expr = and_(FollowUp.status == FollowUpStatus.pending, FollowUp.follow_up_date > today)

    fu_agg = (
        db.query(
            func.coalesce(func.sum(case((is_today_expr, 1), else_=0)), 0).label("today"),
            func.coalesce(func.sum(case((is_upcoming_expr, 1), else_=0)), 0).label("upcoming"),
            func.coalesce(func.sum(case((is_overdue_expr, 1), else_=0)), 0).label("overdue"),
        )
        .join(Client, FollowUp.client_id == Client.id)
        .filter(*fu_filters)
        .one()
    )

    return DashboardStats(
        total_clients=int(client_agg.total_clients or 0),
        new_leads=int(client_agg.new_leads or 0),
        follow_ups_today=int(fu_agg.today or 0),
        upcoming_follow_ups=int(fu_agg.upcoming or 0),
        overdue_follow_ups=int(fu_agg.overdue or 0),
        won_leads=int(client_agg.won_leads or 0),
        lost_leads=int(client_agg.lost_leads or 0),
    )


def _enrich_follow_up(fu) -> FollowUpOut:
    out = FollowUpOut.model_validate(fu)
    if is_follow_up_overdue(fu):
        out.status = FollowUpStatus.overdue
    if fu.client:
        out.client_name = fu.client.name
        out.client_company = fu.client.company_name
        out.client_priority = fu.client.priority.value if fu.client.priority else None
        out.branch = fu.client.branch
        if fu.client.current_status:
            out.client_status_name = fu.client.current_status.name
            out.client_status_color = fu.client.current_status.color
    return out


@router.get("/today", response_model=List[FollowUpOut])
def get_today_follow_ups(
    branch: Optional[str] = Query(None, description="Admin branch filter"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return today's scheduled follow-ups with client info."""
    from app.models.user import UserRole
    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")
    branch_filter = branch if is_admin else None
    follow_ups = follow_up_repo.get_today(
        db, current_user.id, is_admin=is_admin, branch=current_user.branch, branch_filter=branch_filter
    )
    return [_enrich_follow_up(fu) for fu in follow_ups]


@router.get("/upcoming", response_model=List[FollowUpOut])
def get_upcoming_follow_ups(
    limit: int = Query(10, ge=1, le=50),
    branch: Optional[str] = Query(None, description="Admin branch filter"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return upcoming follow-ups (future dates)."""
    from app.models.user import UserRole
    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")
    branch_filter = branch if is_admin else None
    follow_ups = follow_up_repo.get_upcoming(
        db, current_user.id, limit, is_admin=is_admin, branch=current_user.branch, branch_filter=branch_filter
    )
    return [_enrich_follow_up(fu) for fu in follow_ups]


@router.get("/overdue", response_model=List[FollowUpOut])
def get_overdue_follow_ups(
    branch: Optional[str] = Query(None, description="Admin branch filter"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return all overdue follow-ups (past pending)."""
    from app.models.user import UserRole
    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")
    branch_filter = branch if is_admin else None
    follow_ups = follow_up_repo.get_overdue(
        db, current_user.id, is_admin=is_admin, branch=current_user.branch, branch_filter=branch_filter
    )
    return [_enrich_follow_up(fu) for fu in follow_ups]
