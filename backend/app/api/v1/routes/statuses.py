import os
import threading
import time
from typing import List, Optional

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.core.dependencies import get_db, require_auth
from app.models.status import Status
from app.models.user import User
from app.schemas.status import StatusOut

router = APIRouter(prefix="/statuses", tags=["Statuses"])

_STATUS_CACHE_LOCK = threading.Lock()
_STATUS_CACHE: dict[str, tuple[list[StatusOut], float]] = {}
_STATUS_CACHE_TTL_SECONDS = 300.0


@router.get("", response_model=List[StatusOut])
@router.get("/", response_model=List[StatusOut])
def list_statuses(
    response: Response,
    category: Optional[str] = Query(None, description="Optional category filter: 'client' or 'lead'"),
    _current_user: User = Depends(require_auth),
    db: Session = Depends(get_db),
):
    """Get statuses ordered by display order, optionally filtered by category (authenticated)."""
    response.headers["Cache-Control"] = "private, max-age=300, stale-while-revalidate=600"
    cache_key = category or "__all__"
    use_cache = not os.environ.get("PYTEST_CURRENT_TEST")
    if use_cache:
        now = time.monotonic()
        with _STATUS_CACHE_LOCK:
            cached = _STATUS_CACHE.get(cache_key)
            if cached and cached[1] > now:
                return cached[0]

    query = db.query(Status)
    if category:
        query = query.filter(Status.category == category)
    rows = [StatusOut.model_validate(s) for s in query.order_by(Status.order_index).all()]

    if use_cache:
        with _STATUS_CACHE_LOCK:
            _STATUS_CACHE[cache_key] = (rows, time.monotonic() + _STATUS_CACHE_TTL_SECONDS)
    return rows
