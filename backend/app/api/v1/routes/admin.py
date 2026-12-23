"""
Admin-only API routes for employee management, follow-up overview,
employee performance metrics, and WhatsApp configuration status.

All endpoints require the current user to have admin role.
"""

from fastapi import APIRouter, Depends, Query, HTTPException, status as http_status
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func, and_, case
from typing import Optional, List
from uuid import UUID
from datetime import date
import pytz

from app.core.dependencies import get_db, get_current_active_admin, invalidate_user_cache
from app.models.user import User
from app.models.client import Client
from app.models.follow_up import FollowUp, FollowUpStatus
from app.models.status import Status
from app.models.whatsapp_log import WhatsAppLog, WhatsAppStatus
from app.core.security import get_password_hash
from app.schemas.admin import (
    EmployeeCreate,
    EmployeeUpdate,
    EmployeeOut,
    ResetPasswordRequest,
    AssignClientRequest,
    AdminFollowUpOut,
    EmployeePerformance,
    PerformanceResponse,
    WhatsAppConfigStatus,
    WhatsAppLogOut,
)

router = APIRouter(prefix="/admin", tags=["Admin"])

IST = pytz.timezone("Asia/Kolkata")


# ─── Branches ────────────────────────────────────────────────────────

@router.get("/branches")
def list_branches(
    admin: User = Depends(get_current_active_admin),
    db: Session = Depends(get_db),
):
    """List all company branches."""
    from app.models.branch import Branch
    branches = db.query(Branch).filter(Branch.is_active == True).all()
    return [{"id": b.id, "name": b.name, "code": b.code} for b in branches]


# ─── Employee Management ─────────────────────────────────────────────

@router.get("/employees", response_model=List[EmployeeOut])
def list_employees(
    branch: Optional[str] = Query(None, description="Filter employees by branch: chennai, hosur, or all"),
    admin: User = Depends(get_current_active_admin),
    db: Session = Depends(get_db),
):
    """List all active employees/users with optional branch filter."""
    query = db.query(User).filter(User.is_active == True)
    if branch and branch != "all":
        query = query.filter(User.branch == branch)
    users = query.order_by(User.name).all()
    if not users:
        return []

    user_ids = [u.id for u in users]
    client_counts = dict(
        db.query(Client.assigned_to, func.count(Client.id))
        .filter(Client.assigned_to.in_(user_ids), Client.deleted_at.is_(None))
        .group_by(Client.assigned_to)
        .all()
    )
    fu_counts = dict(
        db.query(Client.assigned_to, func.count(FollowUp.id))
        .join(Client, FollowUp.client_id == Client.id)
        .filter(Client.assigned_to.in_(user_ids), FollowUp.deleted_at.is_(None))
        .group_by(Client.assigned_to)
        .all()
    )

    result = []
    for u in users:
        out = EmployeeOut.model_validate(u)
        out.branch = u.branch
        out.total_clients = client_counts.get(u.id, 0)
        out.total_follow_ups = fu_counts.get(u.id, 0)
        result.append(out)
    return result


@router.get("/employees/all", response_model=List[EmployeeOut])
def list_all_employees(
    branch: Optional[str] = Query(None, description="Filter employees by branch: chennai, hosur, or all"),
    admin: User = Depends(get_current_active_admin),
    db: Session = Depends(get_db),
):
    """List ALL employees including inactive ones with branch filter."""
    query = db.query(User)
    if branch and branch != "all":
        query = query.filter(User.branch == branch)
    users = query.order_by(User.name).all()
    if not users:
        return []

    user_ids = [u.id for u in users]
    client_counts = dict(
        db.query(Client.assigned_to, func.count(Client.id))
        .filter(Client.assigned_to.in_(user_ids), Client.deleted_at.is_(None))
        .group_by(Client.assigned_to)
        .all()
    )

    result = []
    for u in users:
        out = EmployeeOut.model_validate(u)
        out.branch = u.branch
        out.total_clients = client_counts.get(u.id, 0)
        result.append(out)
    return result


@router.post("/employees", response_model=EmployeeOut, status_code=http_status.HTTP_201_CREATED)
def create_employee(
    data: EmployeeCreate,
    admin: User = Depends(get_current_active_admin),
    db: Session = Depends(get_db),
):
    """Create a new employee account with assigned branch."""
    # Check for duplicate email
    existing = db.query(User).filter(User.email == data.email).first()
    if existing:
        raise HTTPException(
            status_code=http_status.HTTP_400_BAD_REQUEST,
            detail="An account with this email/username already exists",
        )

    # Check for duplicate WhatsApp phone
    if data.whatsapp_phone:
        phone_exists = db.query(User).filter(
            User.whatsapp_phone == data.whatsapp_phone
        ).first()
        if phone_exists:
            raise HTTPException(
                status_code=http_status.HTTP_400_BAD_REQUEST,
                detail=f"WhatsApp number {data.whatsapp_phone} is already registered to {phone_exists.name}",
            )

    user = User(
        name=data.name,
        email=data.email,
        password_hash=get_password_hash(data.password),
        whatsapp_phone=data.whatsapp_phone,
        role=data.role,
        branch=data.branch or "chennai",
        is_active=data.is_active,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    out = EmployeeOut.model_validate(user)
    out.branch = user.branch
    return out


@router.put("/employees/{employee_id}", response_model=EmployeeOut)
def update_employee(
    employee_id: UUID,
    data: EmployeeUpdate,
    admin: User = Depends(get_current_active_admin),
    db: Session = Depends(get_db),
):
    """Update an employee's details including branch reassignment."""
    employee = db.query(User).filter(User.id == employee_id).first()
    if not employee:
        raise HTTPException(
            status_code=http_status.HTTP_404_NOT_FOUND,
            detail="Employee not found",
        )

    # Check for duplicate email if changing
    if data.email and data.email != employee.email:
        existing = db.query(User).filter(User.email == data.email, User.id != employee_id).first()
        if existing:
            raise HTTPException(
                status_code=http_status.HTTP_400_BAD_REQUEST,
                detail="An account with this email/username already exists",
            )

    # Check for duplicate WhatsApp phone if changing
    if data.whatsapp_phone and data.whatsapp_phone != employee.whatsapp_phone:
        phone_exists = db.query(User).filter(
            User.whatsapp_phone == data.whatsapp_phone,
            User.id != employee_id,
        ).first()
        if phone_exists:
            raise HTTPException(
                status_code=http_status.HTTP_400_BAD_REQUEST,
                detail=f"WhatsApp number {data.whatsapp_phone} is already registered to {phone_exists.name}",
            )

    old_branch = employee.branch
    update_data = data.model_dump(exclude_unset=True)
    if "password" in update_data and update_data["password"]:
        employee.password_hash = get_password_hash(update_data.pop("password"))
        employee.refresh_token_hash = None
    for field, value in update_data.items():
        setattr(employee, field, value)

    # If branch changed, update assigned clients' branch accordingly to preserve consistency
    if data.branch and data.branch != old_branch:
        db.query(Client).filter(Client.assigned_to == employee_id).update({"branch": data.branch})
        db.query(FollowUp).filter(
            FollowUp.client_id.in_(
                db.query(Client.id).filter(Client.assigned_to == employee_id)
            )
        ).update({"branch": data.branch}, synchronize_session=False)

    db.commit()
    invalidate_user_cache(employee.id)
    db.refresh(employee)

    out = EmployeeOut.model_validate(employee)
    out.branch = employee.branch
    out.total_clients = db.query(Client).filter(
        Client.assigned_to == employee.id, Client.deleted_at.is_(None)
    ).count()
    return out


@router.put("/employees/{employee_id}/reset-password")
def reset_employee_password(
    employee_id: UUID,
    data: ResetPasswordRequest,
    admin: User = Depends(get_current_active_admin),
    db: Session = Depends(get_db),
):
    """Admin resets an employee's password."""
    employee = db.query(User).filter(User.id == employee_id).first()
    if not employee:
        raise HTTPException(
            status_code=http_status.HTTP_404_NOT_FOUND,
            detail="Employee not found",
        )
    employee.password_hash = get_password_hash(data.new_password)
    employee.refresh_token_hash = None
    db.commit()
    invalidate_user_cache(employee.id)
    return {
        "message": f"Password reset successfully for {employee.name}",
        "employee_id": str(employee_id),
    }


@router.put("/employees/{employee_id}/toggle-status")
def toggle_employee_status(
    employee_id: UUID,
    admin: User = Depends(get_current_active_admin),
    db: Session = Depends(get_db),
):
    """Toggle active/inactive status for an employee."""
    employee = db.query(User).filter(User.id == employee_id).first()
    if not employee:
        raise HTTPException(
            status_code=http_status.HTTP_404_NOT_FOUND,
            detail="Employee not found",
        )
    if employee.id == admin.id:
        raise HTTPException(
            status_code=http_status.HTTP_400_BAD_REQUEST,
            detail="You cannot deactivate your own admin account",
        )
    employee.is_active = not employee.is_active
    db.commit()
    invalidate_user_cache(employee.id)
    db.refresh(employee)
    return {
        "message": f"Employee {employee.name} is now {'active' if employee.is_active else 'deactivated'}",
        "is_active": employee.is_active,
        "employee_id": str(employee_id),
    }


# ─── Client Assignment ───────────────────────────────────────────────

@router.put("/clients/{client_id}/assign")
def assign_client_to_employee(
    client_id: UUID,
    data: AssignClientRequest,
    admin: User = Depends(get_current_active_admin),
    db: Session = Depends(get_db),
):
    """Assign a client to a specific employee."""
    client = db.query(Client).filter(
        Client.id == client_id, Client.deleted_at.is_(None)
    ).first()
    if not client:
        raise HTTPException(
            status_code=http_status.HTTP_404_NOT_FOUND,
            detail="Client not found",
        )

    employee = db.query(User).filter(
        User.id == data.employee_id, User.is_active == True
    ).first()
    if not employee:
        raise HTTPException(
            status_code=http_status.HTTP_404_NOT_FOUND,
            detail="Employee not found or inactive",
        )

    client.assigned_to = data.employee_id
    if employee.branch:
        client.branch = employee.branch
        db.query(FollowUp).filter(FollowUp.client_id == client.id).update(
            {"branch": employee.branch}, synchronize_session=False
        )
    db.commit()
    db.refresh(client)

    return {
        "message": f"Client '{client.name}' assigned to {employee.name} ({client.branch.capitalize()} Branch)",
        "client_id": str(client.id),
        "assigned_to": str(employee.id),
        "employee_name": employee.name,
        "branch": client.branch,
    }


# ─── Admin: All Clients (with assignment info) ───────────────────────

@router.get("/clients")
def list_all_clients(
    search: Optional[str] = Query(None),
    branch: Optional[str] = Query(None, description="Filter clients by branch: chennai, hosur, or all"),
    assigned_to: Optional[UUID] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    limit: Optional[int] = Query(None, ge=1, le=200),
    admin: User = Depends(get_current_active_admin),
    db: Session = Depends(get_db),
):
    """List all clients with assignment and branch information (admin view)."""
    if limit is not None:
        page_size = limit
    query = (
        db.query(Client)
        .options(
            joinedload(Client.current_status),
            joinedload(Client.assigned_employee),
            joinedload(Client.creator),
        )
        .filter(Client.deleted_at.is_(None))
    )

    if branch and branch != "all":
        query = query.filter(Client.branch == branch)

    if search:
        pattern = f"%{search}%"
        from sqlalchemy import or_
        query = query.filter(
            or_(
                Client.name.ilike(pattern),
                Client.company_name.ilike(pattern),
                Client.phone.ilike(pattern),
                Client.email.ilike(pattern),
            )
        )

    if assigned_to:
        query = query.filter(Client.assigned_to == assigned_to)

    total = query.count()
    items = query.order_by(Client.created_at.desc()).offset((page - 1) * page_size).limit(page_size).all()

    client_ids = [c.id for c in items]
    fu_counts = (
        dict(
            db.query(FollowUp.client_id, func.count(FollowUp.id))
            .filter(FollowUp.client_id.in_(client_ids), FollowUp.deleted_at.is_(None))
            .group_by(FollowUp.client_id)
            .all()
        )
        if client_ids
        else {}
    )

    results = []
    for c in items:
        results.append({
            "id": str(c.id),
            "name": c.name,
            "company_name": c.company_name,
            "phone": c.phone,
            "email": c.email,
            "branch": c.branch or "chennai",
            "priority": c.priority.value if c.priority else None,
            "current_status": {
                "id": str(c.current_status.id),
                "name": c.current_status.name,
                "color": c.current_status.color,
            } if c.current_status else None,
            "assigned_to": str(c.assigned_to) if c.assigned_to else None,
            "assigned_employee_name": c.assigned_employee.name if c.assigned_employee else None,
            "created_by_name": c.creator.name if c.creator else None,
            "follow_up_count": fu_counts.get(c.id, 0),
            "created_at": c.created_at.isoformat() if c.created_at else None,
        })

    return {"items": results, "total": total, "page": page, "page_size": page_size}


@router.get("/clients/{client_id}/activities")
def admin_get_client_activities(
    client_id: UUID,
    limit: int = Query(50, ge=1, le=200),
    admin: User = Depends(get_current_active_admin),
    db: Session = Depends(get_db),
):
    """Admin view of all activities for a client."""
    from app.repositories.activity_repo import activity_repo
    from app.schemas.activity import ActivityOut
    activities = activity_repo.get_for_client(db, client_id, limit)
    result = []
    for a in activities:
        out = ActivityOut.model_validate(a)
        if a.user:
            out.user_name = a.user.name
        result.append(out)
    return result


# ─── Follow-up Reminders (Admin View) ────────────────────────────────

@router.get("/follow-ups", response_model=List[AdminFollowUpOut])
def list_all_follow_ups(
    status_filter: Optional[str] = Query(None, description="pending|completed|cancelled|overdue"),
    branch: Optional[str] = Query(None, description="Filter follow-ups by branch: chennai, hosur, or all"),
    employee_id: Optional[UUID] = Query(None),
    admin: User = Depends(get_current_active_admin),
    db: Session = Depends(get_db),
):
    """List all follow-ups across all employees with assignment and branch info."""
    query = (
        db.query(FollowUp)
        .join(Client, FollowUp.client_id == Client.id)
        .options(
            joinedload(FollowUp.client).joinedload(Client.assigned_employee),
            joinedload(FollowUp.client).joinedload(Client.current_status),
        )
        .filter(FollowUp.deleted_at.is_(None))
    )

    if branch and branch != "all":
        query = query.filter(Client.branch == branch)

    today = date.today()

    if status_filter == "pending":
        query = query.filter(FollowUp.status == FollowUpStatus.pending)
    elif status_filter == "completed":
        query = query.filter(FollowUp.status == FollowUpStatus.completed)
    elif status_filter == "cancelled":
        query = query.filter(FollowUp.status == FollowUpStatus.cancelled)
    elif status_filter == "overdue":
        query = query.filter(
            FollowUp.status == FollowUpStatus.pending,
            FollowUp.follow_up_date < today,
        )

    if employee_id:
        query = query.filter(Client.assigned_to == employee_id)

    follow_ups = query.order_by(FollowUp.follow_up_date.desc()).limit(200).all()

    fu_ids = [fu.id for fu in follow_ups]
    wa_map = {}
    if fu_ids:
        wa_rows = (
            db.query(WhatsAppLog)
            .filter(WhatsAppLog.follow_up_id.in_(fu_ids))
            .order_by(WhatsAppLog.created_at.desc())
            .all()
        )
        for wl in wa_rows:
            if wl.follow_up_id not in wa_map:
                wa_map[wl.follow_up_id] = wl

    results = []
    for fu in follow_ups:
        wa_log = wa_map.get(fu.id)

        out = AdminFollowUpOut(
            id=fu.id,
            client_id=fu.client_id,
            client_name=fu.client.name if fu.client else "Unknown",
            client_phone=fu.client.phone if fu.client else None,
            branch=fu.client.branch if fu.client else fu.branch,
            assigned_employee_id=fu.client.assigned_to if fu.client else None,
            assigned_employee_name=(
                fu.client.assigned_employee.name
                if fu.client and fu.client.assigned_employee
                else None
            ),
            assigned_employee_whatsapp=(
                fu.client.assigned_employee.whatsapp_phone
                if fu.client and fu.client.assigned_employee
                else None
            ),
            title=fu.title,
            follow_up_date=fu.follow_up_date,
            follow_up_time=fu.follow_up_time,
            notes=fu.notes,
            status=fu.status,
            notification_sent=fu.notification_sent,
            whatsapp_status=wa_log.status.value if wa_log else None,
            created_at=fu.created_at,
        )
        results.append(out)

    return results


# ─── Employee Performance ────────────────────────────────────────────

@router.get("/performance", response_model=PerformanceResponse)
def get_employee_performance(
    branch: Optional[str] = Query(None, description="Filter performance by branch: chennai, hosur, or all"),
    date_from: Optional[date] = Query(None),
    date_to: Optional[date] = Query(None),
    admin: User = Depends(get_current_active_admin),
    db: Session = Depends(get_db),
):
    """Get performance metrics for all employees and branches from real database records."""
    emp_query = db.query(User).filter(User.is_active == True)
    if branch and branch != "all":
        emp_query = emp_query.filter(User.branch == branch)
    employees = emp_query.order_by(User.name).all()

    status_rows = db.query(Status.slug, Status.id).filter(Status.slug.in_(["won", "lost"])).all()
    status_map = {slug: sid for slug, sid in status_rows}
    won_id = status_map.get("won")
    lost_id = status_map.get("lost")
    today = date.today()

    def _calc_branch_metrics(b_name: Optional[str]):
        c_filters = [Client.deleted_at.is_(None)]
        f_filters = [FollowUp.deleted_at.is_(None)]
        u_filters = [User.is_active == True]
        if b_name:
            c_filters.append(Client.branch == b_name)
            f_filters.append(Client.branch == b_name)
            u_filters.append(User.branch == b_name)

        c_agg = db.query(
            func.count(Client.id).label("total"),
            func.coalesce(func.sum(case((Client.current_status_id == won_id, 1), else_=0)), 0).label("won") if won_id else func.literal(0).label("won"),
            func.coalesce(func.sum(case((Client.current_status_id == lost_id, 1), else_=0)), 0).label("lost") if lost_id else func.literal(0).label("lost"),
        ).filter(*c_filters).one()

        f_agg = (
            db.query(
                func.coalesce(func.sum(case((and_(FollowUp.follow_up_date == today, FollowUp.status == FollowUpStatus.pending), 1), else_=0)), 0).label("due_today"),
                func.coalesce(func.sum(case((and_(FollowUp.follow_up_date < today, FollowUp.status == FollowUpStatus.pending), 1), else_=0)), 0).label("overdue"),
                func.coalesce(func.sum(case((FollowUp.status == FollowUpStatus.completed, 1), else_=0)), 0).label("completed"),
            )
            .join(Client, FollowUp.client_id == Client.id)
            .filter(*f_filters)
            .one()
        )
        total_emps = db.query(func.count(User.id)).filter(*u_filters).scalar() or 0

        return {
            "total_employees": int(total_emps),
            "total_clients": int(c_agg.total or 0),
            "follow_ups_due_today": int(f_agg.due_today or 0),
            "overdue_follow_ups": int(f_agg.overdue or 0),
            "total_follow_ups_completed": int(f_agg.completed or 0),
            "clients_won": int(c_agg.won or 0),
            "clients_lost": int(c_agg.lost or 0),
        }

    overall_metrics = _calc_branch_metrics(None)
    chennai_metrics = _calc_branch_metrics("chennai")
    hosur_metrics = _calc_branch_metrics("hosur")

    emp_ids = [e.id for e in employees]
    emp_client_stats = {}
    emp_fu_stats = {}

    if emp_ids:
        c_rows = (
            db.query(
                Client.assigned_to,
                func.count(Client.id).label("total"),
                func.coalesce(func.sum(case((Client.current_status_id == won_id, 1), else_=0)), 0).label("won") if won_id else func.literal(0).label("won"),
                func.coalesce(func.sum(case((Client.current_status_id == lost_id, 1), else_=0)), 0).label("lost") if lost_id else func.literal(0).label("lost"),
            )
            .filter(Client.assigned_to.in_(emp_ids), Client.deleted_at.is_(None))
            .group_by(Client.assigned_to)
            .all()
        )
        for row in c_rows:
            emp_client_stats[row[0]] = (int(row.total or 0), int(row.won or 0), int(row.lost or 0))

        fu_filters = [Client.assigned_to.in_(emp_ids), FollowUp.deleted_at.is_(None)]
        if date_from:
            fu_filters.append(FollowUp.follow_up_date >= date_from)
        if date_to:
            fu_filters.append(FollowUp.follow_up_date <= date_to)

        f_rows = (
            db.query(
                Client.assigned_to,
                func.coalesce(func.sum(case((FollowUp.status == FollowUpStatus.completed, 1), else_=0)), 0).label("completed"),
                func.coalesce(func.sum(case((and_(FollowUp.status == FollowUpStatus.pending, FollowUp.follow_up_date >= today), 1), else_=0)), 0).label("pending"),
                func.coalesce(func.sum(case((and_(FollowUp.status == FollowUpStatus.pending, FollowUp.follow_up_date < today), 1), else_=0)), 0).label("overdue"),
            )
            .join(Client, FollowUp.client_id == Client.id)
            .filter(*fu_filters)
            .group_by(Client.assigned_to)
            .all()
        )
        for row in f_rows:
            emp_fu_stats[row[0]] = (int(row.completed or 0), int(row.pending or 0), int(row.overdue or 0))

    results = []
    total_clients_sum = 0
    total_completed_sum = 0
    total_won_sum = 0

    for emp in employees:
        total_clients, clients_won, clients_lost = emp_client_stats.get(emp.id, (0, 0, 0))
        completed, pending, overdue = emp_fu_stats.get(emp.id, (0, 0, 0))

        results.append(EmployeePerformance(
            employee_id=emp.id,
            employee_name=emp.name,
            email=emp.email,
            branch=emp.branch,
            whatsapp_phone=emp.whatsapp_phone,
            total_clients=total_clients,
            follow_ups_completed=completed,
            follow_ups_pending=pending,
            follow_ups_overdue=overdue,
            clients_won=clients_won,
            clients_lost=clients_lost,
        ))

        total_clients_sum += total_clients
        total_completed_sum += completed
        total_won_sum += clients_won

    active_summary = (
        chennai_metrics if branch == "chennai" else (
            hosur_metrics if branch == "hosur" else overall_metrics
        )
    )

    return PerformanceResponse(
        employees=results,
        summary={
            **active_summary,
            "branch_filter": branch or "all",
            "total_clients_assigned": total_clients_sum,
            "chennai_stats": chennai_metrics,
            "hosur_stats": hosur_metrics,
            "overall_stats": overall_metrics,
        },
        branch_comparison={
            "chennai": chennai_metrics,
            "hosur": hosur_metrics,
        },
    )


# ─── WhatsApp Status ─────────────────────────────────────────────────

@router.get("/whatsapp/status", response_model=WhatsAppConfigStatus)
def get_whatsapp_status(
    admin: User = Depends(get_current_active_admin),
):
    """Check WhatsApp integration configuration status."""
    from app.services.whatsapp_service import is_whatsapp_configured
    from app.core.config import settings

    configured = is_whatsapp_configured()
    enabled = settings.WHATSAPP_ENABLED

    if configured:
        message = "WhatsApp Cloud API is configured and active."
    elif enabled:
        message = "WhatsApp is enabled but credentials are missing. Check WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN."
    else:
        message = "WhatsApp is disabled. Set WHATSAPP_ENABLED=True and configure API credentials in .env to enable."

    return WhatsAppConfigStatus(
        enabled=enabled,
        provider_configured=configured,
        message=message,
    )


@router.get("/whatsapp/logs", response_model=List[WhatsAppLogOut])
def get_whatsapp_logs(
    follow_up_id: Optional[UUID] = Query(None),
    status_filter: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    admin: User = Depends(get_current_active_admin),
    db: Session = Depends(get_db),
):
    """Get WhatsApp message logs for monitoring."""
    query = db.query(WhatsAppLog)

    if follow_up_id:
        query = query.filter(WhatsAppLog.follow_up_id == follow_up_id)

    if status_filter:
        try:
            ws = WhatsAppStatus(status_filter)
            query = query.filter(WhatsAppLog.status == ws)
        except ValueError:
            pass

    logs = query.order_by(WhatsAppLog.created_at.desc()).limit(limit).all()
    return [WhatsAppLogOut.model_validate(log) for log in logs]
