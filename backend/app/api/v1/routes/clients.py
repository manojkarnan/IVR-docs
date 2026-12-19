from datetime import datetime
from math import ceil
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Query, Response, status as http_status
from sqlalchemy.orm import Session

from app.core.dependencies import (
    get_db,
    get_user_role,
    require_auth,
    require_role,
)
from app.core.rate_limit import enforce_user_rate_limit
from app.models.client import LeadSource, Priority
from app.models.user import User, UserRole
from app.repositories.activity_repo import activity_repo
from app.repositories.follow_up_repo import follow_up_repo
from app.schemas.activity import ActivityCreate, ActivityOut, StatusHistoryOut
from app.schemas.client import ClientCreate, ClientListOut, ClientOut, ClientUpdate, StatusUpdateRequest
from app.schemas.common import PaginatedResponse
from app.schemas.follow_up import FollowUpOut
from app.services.client_service import client_service

router = APIRouter(prefix="/clients", tags=["Clients"])

_WRITE_ROLES = (UserRole.admin, UserRole.manager, UserRole.user)
_DELETE_ROLES = (UserRole.admin, UserRole.manager)


@router.get("", response_model=PaginatedResponse)
@router.get("/", response_model=PaginatedResponse)
def list_clients(
    search: Optional[str] = Query(None, description="Search by name, company, phone, or email"),
    status_id: Optional[UUID] = Query(None),
    priority: Optional[Priority] = Query(None),
    lead_source: Optional[LeadSource] = Query(None),
    is_lead: Optional[bool] = Query(None, description="Filter leads (true) vs clients (false)"),
    branch: Optional[str] = Query(None, description="Admin branch filter: chennai, hosur, or all"),
    sort_by: str = Query("created_at", pattern="^(created_at|updated_at|name|priority|branch|status)$"),
    sort_dir: str = Query("desc", pattern="^(asc|desc)$"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    current_user: User = Depends(require_auth),
    db: Session = Depends(get_db),
):
    role = get_user_role(current_user)
    is_admin = role == "admin"
    branch_filter = branch if (is_admin or current_user.branch == "both") else None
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
        page=page,
        page_size=page_size,
        is_admin=is_admin,
        branch=current_user.branch,
        branch_filter=branch_filter,
        role=role,
    )
    return PaginatedResponse(
        items=[ClientListOut.model_validate(c) for c in items],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=ceil(total / page_size) if total > 0 else 0,
    )


@router.get("/export")
def export_clients_excel(
    search: Optional[str] = Query(None, description="Search by name, company, phone, or email"),
    status_id: Optional[UUID] = Query(None),
    priority: Optional[Priority] = Query(None),
    lead_source: Optional[LeadSource] = Query(None),
    is_lead: Optional[bool] = Query(None, description="Filter leads (true) vs clients (false)"),
    branch: Optional[str] = Query(None, description="Admin branch filter: chennai, hosur, or all"),
    sort_by: str = Query("created_at", pattern="^(created_at|updated_at|name|priority|branch|status)$"),
    sort_dir: str = Query("desc", pattern="^(asc|desc)$"),
    current_user: User = Depends(require_auth),
    db: Session = Depends(get_db),
):
    """Export filtered Leads or Clients to an Excel (.xlsx) workbook respecting branch & role isolation."""
    from app.services.excel_export import build_xlsx_bytes

    role = get_user_role(current_user)
    is_admin = role == "admin"
    branch_filter = branch if (is_admin or current_user.branch == "both") else None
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
        role=role,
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
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key", max_length=128),
    current_user: User = Depends(require_role(*_WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    enforce_user_rate_limit(str(current_user.id), scope="create_client", limit=20, window_seconds=60)
    role = get_user_role(current_user)
    return client_service.create_client(
        db,
        data,
        current_user.id,
        branch=current_user.branch,
        is_admin=(role == "admin"),
        role=role,
        idempotency_key=idempotency_key,
    )


@router.get("/{client_id}", response_model=ClientOut)
def get_client(
    client_id: UUID,
    current_user: User = Depends(require_auth),
    db: Session = Depends(get_db),
):
    role = get_user_role(current_user)
    return client_service.get_client_or_404(
        db,
        client_id,
        current_user.id,
        is_admin=(role == "admin"),
        branch=current_user.branch,
        role=role,
    )


@router.put("/{client_id}", response_model=ClientOut)
def update_client(
    client_id: UUID,
    data: ClientUpdate,
    current_user: User = Depends(require_role(*_WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    role = get_user_role(current_user)
    return client_service.update_client(
        db,
        client_id,
        data,
        current_user.id,
        is_admin=(role == "admin"),
        branch=current_user.branch,
        role=role,
    )


@router.delete("/{client_id}", status_code=http_status.HTTP_204_NO_CONTENT)
def delete_client(
    client_id: UUID,
    current_user: User = Depends(require_role(*_DELETE_ROLES)),
    db: Session = Depends(get_db),
):
    role = get_user_role(current_user)
    client_service.delete_client(
        db,
        client_id,
        current_user.id,
        is_admin=(role == "admin"),
        branch=current_user.branch,
        role=role,
    )


@router.put("/{client_id}/status", response_model=ClientOut)
def update_client_status(
    client_id: UUID,
    data: StatusUpdateRequest,
    current_user: User = Depends(require_role(*_WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    role = get_user_role(current_user)
    return client_service.update_status(
        db,
        client_id,
        data,
        current_user.id,
        is_admin=(role == "admin"),
        branch=current_user.branch,
        role=role,
    )


@router.get("/{client_id}/activities", response_model=List[ActivityOut])
def get_activities(
    client_id: UUID,
    limit: int = Query(50, ge=1, le=200),
    current_user: User = Depends(require_auth),
    db: Session = Depends(get_db),
):
    role = get_user_role(current_user)
    client_service.get_client_or_404(
        db,
        client_id,
        current_user.id,
        is_admin=(role == "admin"),
        branch=current_user.branch,
        role=role,
    )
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
    current_user: User = Depends(require_role(*_WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    role = get_user_role(current_user)
    client_service.get_client_or_404(
        db,
        client_id,
        current_user.id,
        is_admin=(role == "admin"),
        branch=current_user.branch,
        role=role,
    )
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
    current_user: User = Depends(require_auth),
    db: Session = Depends(get_db),
):
    role = get_user_role(current_user)
    client_service.get_client_or_404(
        db,
        client_id,
        current_user.id,
        is_admin=(role == "admin"),
        branch=current_user.branch,
        role=role,
    )
    follow_ups = follow_up_repo.get_for_client(db, client_id, current_user.id)
    return [FollowUpOut.model_validate(fu) for fu in follow_ups]


@router.get("/{client_id}/status-history", response_model=List[StatusHistoryOut])
def get_status_history(
    client_id: UUID,
    current_user: User = Depends(require_auth),
    db: Session = Depends(get_db),
):
    role = get_user_role(current_user)
    history = client_service.get_status_history(
        db,
        client_id,
        current_user.id,
        is_admin=(role == "admin"),
        branch=current_user.branch,
        role=role,
    )
    result = []
    for h in history:
        result.append(
            StatusHistoryOut(
                id=h.id,
                client_id=h.client_id,
                from_status={"id": str(h.from_status.id), "name": h.from_status.name, "color": h.from_status.color}
                if h.from_status
                else None,
                to_status={"id": str(h.to_status.id), "name": h.to_status.name, "color": h.to_status.color},
                changed_by=h.changed_by,
                notes=h.notes,
                created_at=h.created_at,
            )
        )
    return result
