from fastapi import APIRouter, Depends, Query
from app.models.status import Status
from app.core.dependencies import get_db
from sqlalchemy.orm import Session
from app.schemas.status import StatusOut
from typing import List, Optional

router = APIRouter(prefix="/statuses", tags=["Statuses"])


@router.get("", response_model=List[StatusOut])
@router.get("/", response_model=List[StatusOut])
def list_statuses(
    category: Optional[str] = Query(None, description="Optional category filter: 'client' or 'lead'"),
    db: Session = Depends(get_db),
):
    """Get statuses ordered by display order, optionally filtered by category."""
    query = db.query(Status)
    if category:
        query = query.filter(Status.category == category)
    return query.order_by(Status.order_index).all()
