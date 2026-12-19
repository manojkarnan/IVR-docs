from typing import Optional, List, Tuple
from uuid import UUID
from sqlalchemy.orm import Session, joinedload, load_only
from sqlalchemy import or_, func, desc, asc, case
from app.models.client import Client, Priority, LeadSource
from app.models.status import Status
from app.schemas.client import ClientCreate, ClientUpdate


class ClientRepository:
    def get_by_id(
        self,
        db: Session,
        client_id: UUID,
        user_id: UUID,
        is_admin: bool = False,
        branch: Optional[str] = None,
    ) -> Optional[Client]:
        query = (
            db.query(Client)
            .options(joinedload(Client.current_status), joinedload(Client.assigned_employee))
            .filter(
                Client.id == client_id,
                Client.deleted_at.is_(None),
            )
        )
        if not is_admin:
            if branch and branch != "both":
                query = query.filter(Client.branch == branch)
            query = query.filter(or_(Client.assigned_to == user_id, Client.created_by == user_id))
        return query.first()

    def get_list(
        self,
        db: Session,
        user_id: UUID,
        search: Optional[str] = None,
        status_id: Optional[UUID] = None,
        priority: Optional[Priority] = None,
        lead_source: Optional[LeadSource] = None,
        is_lead: Optional[bool] = None,
        sort_by: str = "created_at",
        sort_dir: str = "desc",
        page: int = 1,
        page_size: int = 25,
        limit: Optional[int] = None,
        offset: Optional[int] = None,
        is_admin: bool = False,
        branch: Optional[str] = None,
        branch_filter: Optional[str] = None,
    ) -> Tuple[List[Client], int]:
        query = (
            db.query(Client)
            .options(
                load_only(
                    Client.id,
                    Client.name,
                    Client.company_name,
                    Client.phone,
                    Client.email,
                    Client.branch,
                    Client.priority,
                    Client.is_lead,
                    Client.lead_source,
                    Client.application_no,
                    Client.reference_no,
                    Client.current_status_id,
                    Client.created_at,
                    Client.updated_at,
                ),
                joinedload(Client.current_status),
            )
            .filter(Client.deleted_at.is_(None))
        )
        if is_lead is True:
            query = query.filter(Client.is_lead.is_(True))
        elif is_lead is False:
            query = query.filter(or_(Client.is_lead.is_(False), Client.is_lead.is_(None)))

        if not is_admin:
            if branch and branch != "both":
                query = query.filter(Client.branch == branch)
            elif branch_filter and branch_filter != "all":
                query = query.filter(Client.branch == branch_filter)
            query = query.filter(or_(Client.assigned_to == user_id, Client.created_by == user_id))
        else:
            if branch_filter and branch_filter != "all":
                query = query.filter(Client.branch == branch_filter)

        if search:
            pattern = f"%{search}%"
            query = query.filter(
                or_(
                    Client.name.ilike(pattern),
                    Client.company_name.ilike(pattern),
                    Client.phone.ilike(pattern),
                    Client.email.ilike(pattern),
                    Client.application_no.ilike(pattern),
                    Client.reference_no.ilike(pattern),
                )
            )

        if status_id:
            query = query.filter(Client.current_status_id == status_id)

        if priority:
            query = query.filter(Client.priority == priority)

        if lead_source:
            query = query.filter(Client.lead_source == lead_source)

        total = query.count()

        if sort_by == "name":
            sort_expr = func.lower(Client.name)
            order_primary = asc(sort_expr) if sort_dir == "asc" else desc(sort_expr)
        elif sort_by == "status":
            from app.models.status import Status
            query = query.outerjoin(Status, Client.current_status_id == Status.id)
            sort_expr = func.lower(Status.name)
            order_primary = asc(sort_expr).nulls_last() if sort_dir == "asc" else desc(sort_expr).nulls_last()
        elif sort_by == "branch":
            if sort_dir == "asc":
                # Chennai first, then Hosur, then Both
                branch_rank = case(
                    (Client.branch == "chennai", 0),
                    (Client.branch == "hosur", 1),
                    else_=2,
                )
            else:
                # Hosur first, then Chennai, then Both
                branch_rank = case(
                    (Client.branch == "hosur", 0),
                    (Client.branch == "chennai", 1),
                    else_=2,
                )
            order_primary = asc(branch_rank)
        else:
            sort_col = getattr(Client, sort_by, Client.created_at)
            order_primary = asc(sort_col) if sort_dir == "asc" else desc(sort_col)

        effective_limit = limit if limit is not None else page_size
        effective_offset = offset if offset is not None else (page - 1) * effective_limit

        # Deterministic tie-breaker prevents duplicate/missing rows across pages
        items = (
            query.order_by(order_primary, Client.id.asc())
            .offset(effective_offset)
            .limit(effective_limit)
            .all()
        )
        return items, total

    def create(
        self,
        db: Session,
        data: ClientCreate,
        user_id: UUID,
        branch: Optional[str] = None,
        is_admin: bool = False,
    ) -> Client:
        payload = data.model_dump()
        if not payload.get("assigned_to"):
            payload["assigned_to"] = user_id
        if not is_admin:
            if branch == "both":
                payload["branch"] = payload.get("branch") if payload.get("branch") in ("chennai", "hosur") else "chennai"
            else:
                payload["branch"] = branch or "chennai"
        else:
            payload["branch"] = data.branch or branch or "chennai"

        client = Client(**payload, created_by=user_id)
        db.add(client)
        db.commit()
        db.refresh(client)
        return client

    def update(self, db: Session, client: Client, data: ClientUpdate) -> Client:
        update_data = data.model_dump(exclude_unset=True)
        for field, value in update_data.items():
            setattr(client, field, value)
        db.commit()
        db.refresh(client)
        return client

    def soft_delete(self, db: Session, client: Client) -> None:
        from datetime import datetime, timezone
        client.deleted_at = datetime.now(timezone.utc)
        db.commit()


client_repo = ClientRepository()
