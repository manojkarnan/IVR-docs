import threading
import time
from typing import Dict, List, Optional, Tuple
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import asc, case, desc, func, inspect, or_, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, load_only

from app.models.client import Client, LeadSource, Priority
from app.models.status import Status
from app.models.user import User
from app.schemas.client import ClientCreate, ClientUpdate

_IDEMPOTENCY_LOCK = threading.Lock()
_IDEMPOTENCY_CACHE: Dict[Tuple[str, str], Tuple[UUID, float]] = {}
_IDEMPOTENCY_TTL_SECONDS = 3600
_COL_CHECK_LOCK = threading.Lock()
_COL_CHECK_CACHE: Dict[str, bool] = {}


def _has_idempotency_column(db: Session) -> bool:
    """Check once per database URL whether clients.idempotency_key exists (single lightweight query)."""
    bind = db.get_bind()
    cache_key = str(getattr(bind, "url", id(bind)))
    with _COL_CHECK_LOCK:
        cached = _COL_CHECK_CACHE.get(cache_key)
    if cached is not None:
        return cached
    try:
        dialect = getattr(getattr(bind, "dialect", None), "name", "")
        if dialect == "postgresql":
            row = db.execute(
                text(
                    "SELECT 1 FROM information_schema.columns "
                    "WHERE table_schema = 'public' "
                    "AND table_name = 'clients' "
                    "AND column_name = 'idempotency_key' "
                    "LIMIT 1"
                )
            ).fetchone()
            exists = row is not None
        else:
            cols = {c["name"] for c in inspect(bind).get_columns("clients")}
            exists = "idempotency_key" in cols
    except Exception:
        exists = False
    with _COL_CHECK_LOCK:
        _COL_CHECK_CACHE[cache_key] = exists
    return exists


def _remember_idempotency_key(user_id: UUID, key: str, client_id: UUID) -> None:
    now = time.monotonic()
    with _IDEMPOTENCY_LOCK:
        # Evict expired entries lazily
        expired = [k for k, (_, ts) in _IDEMPOTENCY_CACHE.items() if now - ts > _IDEMPOTENCY_TTL_SECONDS]
        for k in expired:
            _IDEMPOTENCY_CACHE.pop(k, None)
        _IDEMPOTENCY_CACHE[(str(user_id), key)] = (client_id, now)


def _lookup_cached_idempotency(user_id: UUID, key: str) -> Optional[UUID]:
    now = time.monotonic()
    with _IDEMPOTENCY_LOCK:
        entry = _IDEMPOTENCY_CACHE.get((str(user_id), key))
        if not entry:
            return None
        client_id, ts = entry
        if now - ts > _IDEMPOTENCY_TTL_SECONDS:
            _IDEMPOTENCY_CACHE.pop((str(user_id), key), None)
            return None
        return client_id


class ClientRepository:
    @staticmethod
    def _effective_role(is_admin: bool, role: Optional[str]) -> str:
        if role:
            return role.lower()
        return "admin" if is_admin else "user"

    @staticmethod
    def _apply_scope_filters(query, user_id: UUID, effective_role: str, branch: Optional[str]):
        if effective_role == "admin":
            return query
        if branch and branch != "both":
            query = query.filter(Client.branch == branch)
        if effective_role in ("manager", "viewer"):
            return query
        # Agent ('user' role) can only access records they own/were assigned
        return query.filter(or_(Client.assigned_to == user_id, Client.created_by == user_id))

    def get_by_id(
        self,
        db: Session,
        client_id: UUID,
        user_id: UUID,
        is_admin: bool = False,
        branch: Optional[str] = None,
        role: Optional[str] = None,
    ) -> Optional[Client]:
        query = (
            db.query(Client)
            .options(joinedload(Client.current_status), joinedload(Client.assigned_employee))
            .filter(
                Client.id == client_id,
                Client.deleted_at.is_(None),
            )
        )
        effective_role = self._effective_role(is_admin, role)
        query = self._apply_scope_filters(query, user_id, effective_role, branch)
        return query.first()

    def get_by_idempotency_key(
        self,
        db: Session,
        user_id: UUID,
        idempotency_key: str,
    ) -> Optional[Client]:
        if _has_idempotency_column(db):
            row = db.execute(
                text(
                    "SELECT id FROM clients "
                    "WHERE created_by = :user_id AND idempotency_key = :ikey AND deleted_at IS NULL "
                    "LIMIT 1"
                ),
                {"user_id": str(user_id), "ikey": idempotency_key},
            ).fetchone()
            if row:
                return (
                    db.query(Client)
                    .options(joinedload(Client.current_status), joinedload(Client.assigned_employee))
                    .filter(Client.id == row[0])
                    .first()
                )

        cached_id = _lookup_cached_idempotency(user_id, idempotency_key)
        if cached_id:
            return (
                db.query(Client)
                .options(joinedload(Client.current_status), joinedload(Client.assigned_employee))
                .filter(Client.id == cached_id, Client.deleted_at.is_(None))
                .first()
            )
        return None

    def find_duplicate_active(
        self,
        db: Session,
        target_branch: str,
        phone: Optional[str],
        email: Optional[str],
    ) -> Optional[str]:
        """Return conflict field ('phone' or 'email') in a single round-trip if an active client matches."""
        conditions = []
        national_10 = phone[-10:] if (phone and len(phone) >= 10) else phone
        if phone:
            conditions.append(Client.phone == phone)
            if national_10 and national_10 != phone:
                conditions.append(Client.phone == national_10)
        clean_email = email.strip().lower() if email else None
        if clean_email:
            conditions.append(func.lower(Client.email) == clean_email)

        if not conditions:
            return None

        row = (
            db.query(Client.phone, Client.email)
            .filter(
                Client.deleted_at.is_(None),
                Client.branch == target_branch,
                or_(*conditions),
            )
            .first()
        )
        if not row:
            return None
        row_phone, row_email = row
        if phone and row_phone in (phone, national_10):
            return "phone"
        if clean_email and row_email and row_email.strip().lower() == clean_email:
            return "email"
        return "phone"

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
        page_size: int = 20,
        is_admin: bool = False,
        branch: Optional[str] = None,
        branch_filter: Optional[str] = None,
        role: Optional[str] = None,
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
                    Client.assigned_to,
                    Client.created_at,
                    Client.updated_at,
                ),
                joinedload(Client.current_status).load_only(
                    Status.id,
                    Status.name,
                    Status.slug,
                    Status.color,
                    Status.order_index,
                    Status.is_system,
                ),
            )
            .filter(Client.deleted_at.is_(None))
        )
        if is_lead is True:
            query = query.filter(Client.is_lead.is_(True))
        elif is_lead is False:
            query = query.filter(or_(Client.is_lead.is_(False), Client.is_lead.is_(None)))

        effective_role = self._effective_role(is_admin, role)
        query = self._apply_scope_filters(query, user_id, effective_role, branch)

        if (effective_role == "admin" or branch == "both") and branch_filter and branch_filter != "all":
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

        if sort_by == "name":
            sort_expr = func.lower(Client.name)
            order_primary = asc(sort_expr) if sort_dir == "asc" else desc(sort_expr)
        elif sort_by == "status":
            query = query.outerjoin(Status, Client.current_status_id == Status.id)
            sort_expr = func.lower(Status.name)
            order_primary = asc(sort_expr).nulls_last() if sort_dir == "asc" else desc(sort_expr).nulls_last()
        elif sort_by == "branch":
            if sort_dir == "asc":
                branch_rank = case(
                    (Client.branch == "chennai", 0),
                    (Client.branch == "hosur", 1),
                    else_=2,
                )
            else:
                branch_rank = case(
                    (Client.branch == "hosur", 0),
                    (Client.branch == "chennai", 1),
                    else_=2,
                )
            order_primary = asc(branch_rank)
        else:
            sort_col = getattr(Client, sort_by, Client.created_at)
            order_primary = asc(sort_col) if sort_dir == "asc" else desc(sort_col)

        rows = (
            query.add_columns(func.count(Client.id).over().label("_total_count"))
            .order_by(order_primary, Client.id.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
            .all()
        )
        if rows:
            items = [row[0] for row in rows]
            total = int(rows[0][1] or len(items))
        else:
            items = []
            total = query.count() if page > 1 else 0
        return items, total

    @staticmethod
    def resolve_target_branch(
        requested_branch: Optional[str],
        user_branch: Optional[str],
        effective_role: str,
    ) -> str:
        if effective_role == "admin":
            return requested_branch if requested_branch in ("chennai", "hosur") else (
                user_branch if user_branch in ("chennai", "hosur") else "chennai"
            )
        if user_branch == "both":
            return requested_branch if requested_branch in ("chennai", "hosur") else "chennai"
        assigned_branch = user_branch if user_branch in ("chennai", "hosur") else "chennai"
        if requested_branch and requested_branch != assigned_branch:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Cannot create client outside your assigned branch",
            )
        return assigned_branch

    def create(
        self,
        db: Session,
        data: ClientCreate,
        user_id: UUID,
        branch: Optional[str] = None,
        is_admin: bool = False,
        role: Optional[str] = None,
        idempotency_key: Optional[str] = None,
        commit: bool = True,
    ) -> Client:
        effective_role = self._effective_role(is_admin, role)
        target_branch = self.resolve_target_branch(data.branch, branch, effective_role)

        dup_field = self.find_duplicate_active(db, target_branch, data.phone, data.email)
        if dup_field == "phone":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Client already exists with this phone number",
            )
        if dup_field == "email":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Client already exists with this email address",
            )

        payload = data.model_dump()
        payload["branch"] = target_branch
        payload["assigned_to"] = user_id

        client = Client(**payload, created_by=user_id)
        db.add(client)
        try:
            db.flush()
            if idempotency_key and _has_idempotency_column(db):
                db.execute(
                    text("UPDATE clients SET idempotency_key = :ikey WHERE id = :cid"),
                    {"ikey": idempotency_key, "cid": str(client.id)},
                )
            if commit:
                db.commit()
                db.refresh(client)
        except IntegrityError:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Client already exists with this phone number or email address",
            )
        if idempotency_key:
            _remember_idempotency_key(user_id, idempotency_key, client.id)
        return client

    def update(self, db: Session, client: Client, data: ClientUpdate) -> Client:
        update_data = data.model_dump(exclude_unset=True)
        for field, value in update_data.items():
            setattr(client, field, value)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Client already exists with this phone number or email address",
            )
        db.refresh(client)
        return client

    def soft_delete(self, db: Session, client: Client) -> None:
        from datetime import datetime, timezone

        client.deleted_at = datetime.now(timezone.utc)
        db.commit()


client_repo = ClientRepository()
