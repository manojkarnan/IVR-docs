from fastapi import APIRouter, Depends, Query, Response, status as http_status
from sqlalchemy.orm import Session
from typing import Optional, List
from uuid import UUID
from math import ceil
from datetime import datetime

from app.core.dependencies import get_db, get_current_user
from app.models.user import User
from app.models.client import Priority, LeadSource
from app.schemas.client import ClientCreate, ClientUpdate, ClientOut, ClientListOut, StatusUpdateRequest
from app.schemas.activity import ActivityCreate, ActivityOut, StatusHistoryOut
from app.schemas.common import PaginatedResponse
from app.services.client_service import client_service
from app.repositories.activity_repo import activity_repo
from app.repositories.follow_up_repo import follow_up_repo
from app.schemas.follow_up import FollowUpOut

router = APIRouter(prefix="/clients", tags=["Clients"])


@router.get("", response_model=PaginatedResponse)
@router.get("/", response_model=PaginatedResponse)
def list_clients(
    search: Optional[str] = Query(None, description="Search by name, company, phone, or email"),
    status_id: Optional[UUID] = Query(None),
    priority: Optional[Priority] = Query(None),
    lead_source: Optional[LeadSource] = Query(None),
    is_lead: Optional[bool] = Query(None, description="Filter leads (true) vs clients (false)"),
    branch: Optional[str] = Query(None, description="Admin branch filter: chennai, hosur, or all"),
    sort_by: str = Query("created_at", pattern="^(created_at|updated_at|name|priority|branch)$"),
    sort_dir: str = Query("desc", pattern="^(asc|desc)$"),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    limit: Optional[int] = Query(None, ge=1, le=100, description="Max items to return (overrides page_size)"),
    offset: Optional[int] = Query(None, ge=0, description="Row offset (overrides page)"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.models.user import UserRole
    effective_limit = limit if limit is not None else page_size
    effective_offset = offset if offset is not None else (page - 1) * effective_limit
    effective_page = (effective_offset // effective_limit) + 1
    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")
    branch_filter = branch if is_admin else None
    items, total = client_service.list_clients(
        db,
        current_user.id,
        search,
        status_id,
        priority,
        lead_source,
        is_lead=is_lead,
        sort_by=sort_by,
        sort_dir=sort_dir,
        page=effective_page,
        page_size=effective_limit,
        limit=effective_limit,
        offset=effective_offset,
        is_admin=is_admin,
        branch=current_user.branch,
        branch_filter=branch_filter,
    )
    return PaginatedResponse(
        items=[ClientListOut.model_validate(c) for c in items],
        total=total,
        page=effective_page,
        page_size=effective_limit,
        total_pages=ceil(total / effective_limit) if total > 0 else 0,
    )


@router.get("/export")
def export_clients_excel(
    search: Optional[str] = Query(None, description="Search by name, company, phone, or email"),
    status_id: Optional[UUID] = Query(None),
    priority: Optional[Priority] = Query(None),
    lead_source: Optional[LeadSource] = Query(None),
    is_lead: Optional[bool] = Query(None, description="Filter leads (true) vs clients (false)"),
    branch: Optional[str] = Query(None, description="Admin branch filter: chennai, hosur, or all"),
    sort_by: str = Query("created_at", pattern="^(created_at|updated_at|name|priority|branch)$"),
    sort_dir: str = Query("desc", pattern="^(asc|desc)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Export filtered Leads or Clients to an Excel (.xlsx) workbook respecting branch isolation."""
    from app.models.user import UserRole
    from app.services.excel_export import build_xlsx_bytes

    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")
    branch_filter = branch if is_admin else None
    items, _ = client_service.list_clients(
        db,
        current_user.id,
        search,
        status_id,
        priority,
        lead_source,
        is_lead=is_lead,
        sort_by=sort_by,
        sort_dir=sort_dir,
        page=1,
        page_size=5000,
        is_admin=is_admin,
        branch=current_user.branch,
        branch_filter=branch_filter,
    )

    def _branch_label(b: Optional[str]) -> str:
        if b == "hosur":
            return "Hosur"
        if b == "both":
            return "Both"
        return "Chennai"

    if is_lead is True:
        sheet_name = "Leads"
        headers = ["S.No", "Name", "Branch", "Phone", "Email", "Status", "Lead Source", "Priority", "Date"]
        rows = [
            [
                idx,
                c.name,
                _branch_label(c.branch),
                c.phone or "",
                c.email or "",
                c.current_status.name if c.current_status else "",
                c.lead_source or "",
                c.priority.value.capitalize() if c.priority else "",
                c.created_at.strftime("%d/%m/%Y") if c.created_at else "",
            ]
            for idx, c in enumerate(items, start=1)
        ]
        filename = f"leads_export_{datetime.now().strftime('%Y-%m-%d')}.xlsx"
    else:
        sheet_name = "Clients"
        headers = ["S.No", "Name", "Contact Phone", "Email ID", "Application No", "Reference No", "Branch", "Status", "Priority", "Date"]
        rows = [
            [
                idx,
                c.name,
                c.phone or "",
                c.email or "",
                c.application_no or "",
                c.reference_no or "",
                _branch_label(c.branch),
                c.current_status.name if c.current_status else "",
                c.priority.value.capitalize() if c.priority else "",
                c.created_at.strftime("%d/%m/%Y") if c.created_at else "",
            ]
            for idx, c in enumerate(items, start=1)
        ]
        filename = f"clients_export_{datetime.now().strftime('%Y-%m-%d')}.xlsx"

    xlsx_bytes = build_xlsx_bytes(sheet_name, headers, rows)
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("", response_model=ClientOut, status_code=http_status.HTTP_201_CREATED)
@router.post("/", response_model=ClientOut, status_code=http_status.HTTP_201_CREATED)
def create_client(
    data: ClientCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.models.user import UserRole
    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")
    return client_service.create_client(db, data, current_user.id, branch=current_user.branch, is_admin=is_admin)


@router.get("/{client_id}", response_model=ClientOut)
def get_client(
    client_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.models.user import UserRole
    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")
    return client_service.get_client_or_404(db, client_id, current_user.id, is_admin=is_admin, branch=current_user.branch)


@router.put("/{client_id}", response_model=ClientOut)
def update_client(
    client_id: UUID,
    data: ClientUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.models.user import UserRole
    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")
    return client_service.update_client(db, client_id, data, current_user.id, is_admin=is_admin, branch=current_user.branch)


@router.delete("/{client_id}", status_code=http_status.HTTP_204_NO_CONTENT)
def delete_client(
    client_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.models.user import UserRole
    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")
    client_service.delete_client(db, client_id, current_user.id, is_admin=is_admin, branch=current_user.branch)


@router.put("/{client_id}/status", response_model=ClientOut)
def update_client_status(
    client_id: UUID,
    data: StatusUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.models.user import UserRole
    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")
    return client_service.update_status(db, client_id, data, current_user.id, is_admin=is_admin, branch=current_user.branch)


@router.get("/{client_id}/activities", response_model=List[ActivityOut])
def get_activities(
    client_id: UUID,
    limit: int = Query(50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.models.user import UserRole
    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")
    client = client_service.get_client_or_404(db, client_id, current_user.id, is_admin=is_admin, branch=current_user.branch)
    activities = activity_repo.get_for_client(db, client_id, limit)
    result = []
    for a in activities:
        out = ActivityOut.model_validate(a)
        if a.user:
            out.user_name = a.user.name
            out.branch = a.user.branch or (a.client.branch if a.client else None)
        else:
            out.user_name = "System Administrator"
            out.branch = (a.client.branch if a.client else None) or current_user.branch or "chennai"
        result.append(out)
    return result


@router.post("/{client_id}/activities", response_model=ActivityOut, status_code=http_status.HTTP_201_CREATED)
def add_activity(
    client_id: UUID,
    data: ActivityCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.models.user import UserRole
    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")
    client_service.get_client_or_404(db, client_id, current_user.id, is_admin=is_admin, branch=current_user.branch)
    activity = activity_repo.log(
        db,
        client_id=client_id,
        activity_type=data.type,
        title=data.title,
        description=data.description,
        user_id=current_user.id,
        metadata=data.metadata,
    )
    db.commit()
    db.refresh(activity)
    out = ActivityOut.model_validate(activity)
    out.user_name = current_user.name
    out.branch = current_user.branch or "chennai"
    return out


@router.get("/{client_id}/follow-ups", response_model=List[FollowUpOut])
def get_client_follow_ups(
    client_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.models.user import UserRole
    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")
    client_service.get_client_or_404(db, client_id, current_user.id, is_admin=is_admin, branch=current_user.branch)
    follow_ups = follow_up_repo.get_for_client(db, client_id, current_user.id)
    return [FollowUpOut.model_validate(fu) for fu in follow_ups]


@router.get("/{client_id}/status-history", response_model=List[StatusHistoryOut])
def get_status_history(
    client_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.models.user import UserRole
    is_admin = (current_user.role == UserRole.admin or getattr(current_user.role, "value", str(current_user.role)) == "admin")
    history = client_service.get_status_history(db, client_id, current_user.id, is_admin=is_admin, branch=current_user.branch)
    result = []
    for h in history:
        result.append(StatusHistoryOut(
            id=h.id,
            client_id=h.client_id,
            from_status={"id": str(h.from_status.id), "name": h.from_status.name, "color": h.from_status.color} if h.from_status else None,
            to_status={"id": str(h.to_status.id), "name": h.to_status.name, "color": h.to_status.color},
            changed_by=h.changed_by,
            notes=h.notes,
            created_at=h.created_at,
        ))
    return result
