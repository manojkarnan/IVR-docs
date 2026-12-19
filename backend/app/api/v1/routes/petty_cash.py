"""Petty Cash API routes for IVR Energy daily & monthly registers."""

from datetime import date, datetime
from typing import Optional
from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    File,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
    status as http_status,
)
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.db.session import SessionLocal

from app.core.dependencies import (
    get_current_active_admin,
    get_current_user,
    get_db,
    get_optional_current_user,
)
from app.models.user import User
from app.schemas.petty_cash import (
    PettyCashAccountCreate,
    PettyCashAccountOpeningUpdate,
    PettyCashAccountOut,
    PettyCashImportResult,
    PettyCashLedgerResponse,
    PettyCashTransactionCreate,
    PettyCashTransactionOut,
    PettyCashTransactionUpdate,
)
from app.services import petty_cash_service, section_access_service

router = APIRouter(prefix="/petty-cash", tags=["Petty Cash"])


def require_petty_cash_access(
    request: Request,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> Optional[User]:
    """Allow access only via non-revoked Petty Cash PIN cookie or authenticated CRM user."""
    cookie_name = section_access_service.SECTION_COOKIE_NAMES["petty_cash"]
    section_token = request.cookies.get(cookie_name)
    if section_access_service.verify_section_token(db, section_token, "petty_cash"):
        return current_user
    if current_user is not None:
        return current_user
    raise HTTPException(
        status_code=http_status.HTTP_401_UNAUTHORIZED,
        detail="Petty Cash access requires 6-digit PIN verification or authorized login.",
    )


@router.get("", response_model=PettyCashLedgerResponse)
@router.get("/", response_model=PettyCashLedgerResponse)
def get_petty_cash_ledger(
    account_slug: Optional[str] = Query(None, description="Account slug (prakash, dinesh, booshanam, sunil, owner_expenses, summary, all)"),
    tx_date: Optional[date] = Query(None, description="Filter by exact transaction date (YYYY-MM-DD)"),
    month: Optional[str] = Query(None, pattern=r"^\d{4}-\d{2}$", description="Filter by month (YYYY-MM)"),
    category: Optional[str] = Query(None, description="Filter by exact category"),
    search: Optional[str] = Query(None, max_length=150, description="Search particulars, category, bill no., or remarks"),
    current_user: Optional[User] = Depends(require_petty_cash_access),
    db: Session = Depends(get_db),
):
    """Fetch petty cash accounts, KPIs, transactions with running balances, and summaries."""
    return petty_cash_service.get_ledger_data(
        db,
        current_user,
        account_slug=account_slug,
        tx_date=tx_date,
        month=month,
        category=category,
        search=search,
    )


@router.post("/transactions", response_model=PettyCashTransactionOut, status_code=http_status.HTTP_201_CREATED)
def create_petty_cash_transaction(
    data: PettyCashTransactionCreate,
    current_user: Optional[User] = Depends(require_petty_cash_access),
    db: Session = Depends(get_db),
):
    """Create a new petty cash receipt or expense entry."""
    return petty_cash_service.create_transaction(db, data, current_user)


@router.put("/transactions/{tx_id}", response_model=PettyCashTransactionOut)
def update_petty_cash_transaction(
    tx_id: UUID,
    data: PettyCashTransactionUpdate,
    current_user: Optional[User] = Depends(require_petty_cash_access),
    db: Session = Depends(get_db),
):
    """Update a petty cash transaction."""
    return petty_cash_service.update_transaction(db, tx_id, data, current_user)


@router.delete("/transactions/{tx_id}", status_code=http_status.HTTP_204_NO_CONTENT)
def delete_petty_cash_transaction(
    tx_id: UUID,
    current_user: Optional[User] = Depends(require_petty_cash_access),
    db: Session = Depends(get_db),
):
    """Soft-delete a petty cash transaction."""
    petty_cash_service.delete_transaction(db, tx_id, current_user)


@router.post("/accounts", response_model=PettyCashAccountOut, status_code=http_status.HTTP_201_CREATED)
def create_petty_cash_account(
    data: PettyCashAccountCreate,
    _access: Optional[User] = Depends(require_petty_cash_access),
    db: Session = Depends(get_db),
):
    """Create a new petty cash register/member tab."""
    return petty_cash_service.create_account(db, data)


@router.delete("/accounts/{account_slug}", status_code=http_status.HTTP_204_NO_CONTENT)
def delete_petty_cash_account(
    account_slug: str,
    current_user: Optional[User] = Depends(require_petty_cash_access),
    db: Session = Depends(get_db),
):
    """Delete a custom petty cash register/member tab."""
    petty_cash_service.delete_account(db, account_slug, current_user)


@router.put("/accounts/{account_slug}/opening-balance", response_model=PettyCashAccountOut)
def update_account_opening_balance(
    account_slug: str,
    data: PettyCashAccountOpeningUpdate,
    admin: User = Depends(get_current_active_admin),
    db: Session = Depends(get_db),
):
    """Update an account's opening balance (admin only)."""
    return petty_cash_service.update_opening_balance(db, account_slug, data.opening_balance)


@router.post("/import", response_model=PettyCashImportResult)
async def import_petty_cash_excel(
    file: UploadFile = File(...),
    admin: User = Depends(get_current_active_admin),
):
    """Import transactions from an Excel (.xlsx) petty cash workbook (admin only, duplicate-safe)."""
    filename = file.filename or "petty_cash.xlsx"
    if not filename.lower().endswith(".xlsx"):
        raise HTTPException(
            status_code=http_status.HTTP_400_BAD_REQUEST,
            detail="Only .xlsx Excel workbooks are supported.",
        )
    content = await file.read()
    if not content:
        raise HTTPException(
            status_code=http_status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )

    def _run_import():
        with SessionLocal() as thread_db:
            return petty_cash_service.import_workbook_bytes(
                thread_db,
                content,
                filename,
                imported_by=admin.id,
            )

    try:
        return await run_in_threadpool(_run_import)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=http_status.HTTP_400_BAD_REQUEST,
            detail=f"Failed to parse Excel workbook: {exc}",
        )


@router.get("/export")
def export_petty_cash_excel(
    account_slug: Optional[str] = Query(None),
    tx_date: Optional[date] = Query(None),
    month: Optional[str] = Query(None, pattern=r"^\d{4}-\d{2}$"),
    category: Optional[str] = Query(None),
    search: Optional[str] = Query(None, max_length=150),
    current_user: Optional[User] = Depends(require_petty_cash_access),
    db: Session = Depends(get_db),
):
    """Export petty cash registers and summaries as an .xlsx workbook."""
    xlsx_bytes = petty_cash_service.build_petty_cash_xlsx(
        db,
        current_user,
        account_slug=account_slug,
        tx_date=tx_date,
        month=month,
        category=category,
        search=search,
    )
    suffix = account_slug if account_slug and account_slug != "all" else "all"
    filename = f"IVR_Energy_Petty_Cash_{suffix}_{datetime.now().strftime('%Y-%m-%d')}.xlsx"
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
