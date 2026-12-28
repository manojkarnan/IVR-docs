"""Petty Cash service: Excel parser/importer, ledger calculations, CRUD, and Excel export."""

import datetime as dt
import hashlib
import io
import re
import zipfile
import xml.etree.ElementTree as ET
from collections import defaultdict
from decimal import Decimal, InvalidOperation
from typing import Dict, List, Optional, Tuple
from uuid import UUID
from xml.sax.saxutils import escape

from fastapi import HTTPException, status as http_status
from sqlalchemy.orm import Session

from app.models.petty_cash import (
    PettyCashAccount,
    PettyCashImportBatch,
    PettyCashTransaction,
)
from app.models.user import User, UserRole
from app.schemas.petty_cash import (
    DailySummaryRow,
    MonthlySummaryRow,
    PettyCashAccountCreate,
    PettyCashAccountOut,
    PettyCashImportResult,
    PettyCashKpiSummary,
    PettyCashLedgerResponse,
    PettyCashTransactionCreate,
    PettyCashTransactionOut,
    PettyCashTransactionUpdate,
)

EXCEL_NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
INVALID_XML_CHARS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")

PETTY_CASH_INSTRUCTIONS: List[str] = [
    "1. Every day, enter each cash received or expense in the correct person's register: Prakash, Dinesh, Booshanam, Sunil, or Owner Expenses.",
    "2. Use one row for each transaction. Enter the actual date and a clear expense/receipt description.",
    "3. If cash is given to the member, enter it only in Cash Received. If money is spent, enter it only in Amount Spent.",
    "4. Opening balance (cell B2) is entered once per register; the running balance calculates automatically.",
    "5. Do not manually override the Balance column — it is calculated automatically as Opening Balance + Cumulative Received - Cumulative Spent.",
    "6. The Daily & Monthly Summary updates automatically from the four member registers (Prakash, Dinesh, Booshanam, and Sunil).",
    "7. Owner Expenses tracks direct owner transfers and expenses separately so member cash-in-hand balances stay accurate.",
    "8. Keep bill/receipt numbers and remarks for audit checking.",
]

ACCOUNT_DEFINITIONS = [
    {"slug": "prakash", "name": "Prakash", "sheet_name": "Prakash", "is_member": True, "sort_order": 1},
    {"slug": "dinesh", "name": "Dinesh", "sheet_name": "Dinesh", "is_member": True, "sort_order": 2},
    {"slug": "booshanam", "name": "Booshanam", "sheet_name": "Booshanam", "is_member": True, "sort_order": 3},
    {"slug": "sunil", "name": "Sunil", "sheet_name": "Sunil", "is_member": True, "sort_order": 4},
    {"slug": "owner_expenses", "name": "Owner Expenses", "sheet_name": "Owner expenses ", "is_member": False, "sort_order": 5},
]

SHEET_LOOKUP = {
    "prakash": ACCOUNT_DEFINITIONS[0],
    "dinesh": ACCOUNT_DEFINITIONS[1],
    "booshanam": ACCOUNT_DEFINITIONS[2],
    "sunil": ACCOUNT_DEFINITIONS[3],
    "owner expenses": ACCOUNT_DEFINITIONS[4],
    "owner_expenses": ACCOUNT_DEFINITIONS[4],
}


def _is_admin(user: User) -> bool:
    return (
        user.role == UserRole.admin
        or getattr(user.role, "value", str(user.role)) == "admin"
    )


def _col_to_idx(ref: str) -> int:
    match = re.match(r"([A-Z]+)", ref)
    if not match:
        return 0
    idx = 0
    for ch in match.group(1):
        idx = idx * 26 + (ord(ch) - 64)
    return idx - 1


def _parse_excel_date(raw: Optional[str]) -> Optional[dt.date]:
    if raw is None:
        return None
    text = str(raw).strip()
    if not text:
        return None
    # Excel serial number
    try:
        num = float(text)
        if 20000 < num < 80000:
            return dt.date(1899, 12, 30) + dt.timedelta(days=int(round(num)))
    except ValueError:
        pass
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%Y/%m/%d"):
        try:
            return dt.datetime.strptime(text[:10], fmt).date()
        except ValueError:
            continue
    return None


def _parse_decimal(raw: Optional[str]) -> Decimal:
    if raw is None:
        return Decimal("0.00")
    text = str(raw).strip().replace(",", "")
    if not text:
        return Decimal("0.00")
    try:
        return Decimal(text).quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError):
        return Decimal("0.00")


def ensure_default_accounts(db: Session, force_seed: bool = False) -> Dict[str, PettyCashAccount]:
    """Return existing accounts, seeding the 5 standard accounts only on an uninitialized DB or explicit import."""
    existing = {a.slug: a for a in db.query(PettyCashAccount).all()}
    if not force_seed and (existing or db.query(PettyCashImportBatch).count() > 0):
        return existing
    created_any = False
    for meta in ACCOUNT_DEFINITIONS:
        if meta["slug"] not in existing:
            acc = PettyCashAccount(
                slug=meta["slug"],
                name=meta["name"],
                sheet_name=meta["sheet_name"],
                is_member_account=meta["is_member"],
                opening_balance=Decimal("0.00"),
                sort_order=meta["sort_order"],
            )
            db.add(acc)
            existing[meta["slug"]] = acc
            created_any = True
    if created_any:
        db.commit()
        for slug, acc in list(existing.items()):
            db.refresh(acc)
    return existing


def _extract_xlsx_sheets(file_bytes: bytes) -> List[Tuple[str, List[Tuple[int, Dict[int, str]]]]]:
    """Read all worksheets and cell values from an .xlsx archive using stdlib."""
    with zipfile.ZipFile(io.BytesIO(file_bytes)) as zf:
        sst: List[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            sst_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in sst_root.findall("m:si", EXCEL_NS):
                sst.append(
                    "".join(
                        t.text or ""
                        for t in si.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t")
                    )
                )

        wb_root = ET.fromstring(zf.read("xl/workbook.xml"))
        rels_root = ET.fromstring(zf.read("xl/_rels/workbook.xml.rels"))
        rel_map = {el.attrib["Id"]: el.attrib["Target"] for el in rels_root}

        parsed_sheets: List[Tuple[str, List[Tuple[int, Dict[int, str]]]]] = []
        for sh in wb_root.findall(".//m:sheet", EXCEL_NS):
            name = sh.attrib["name"]
            rid = sh.attrib["{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"]
            target = rel_map[rid]
            if not target.startswith("xl/"):
                target = "xl/" + target.lstrip("/")
            if target not in zf.namelist():
                continue
            sroot = ET.fromstring(zf.read(target))
            rows: List[Tuple[int, Dict[int, str]]] = []
            for row_el in sroot.findall(".//m:sheetData/m:row", EXCEL_NS):
                rnum = int(row_el.attrib["r"])
                vals: Dict[int, str] = {}
                for c_el in row_el.findall("m:c", EXCEL_NS):
                    ci = _col_to_idx(c_el.attrib["r"])
                    ctype = c_el.attrib.get("t", "")
                    v_el = c_el.find("m:v", EXCEL_NS)
                    is_el = c_el.find("m:is", EXCEL_NS)
                    val: Optional[str] = None
                    if ctype == "s" and v_el is not None and v_el.text is not None:
                        val = sst[int(v_el.text)]
                    elif ctype == "inlineStr" and is_el is not None:
                        val = "".join(
                            t.text or ""
                            for t in is_el.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t")
                        )
                    elif v_el is not None and v_el.text is not None:
                        val = v_el.text
                    if val is not None:
                        vals[ci] = val
                if vals:
                    rows.append((rnum, vals))
            parsed_sheets.append((name, rows))
        return parsed_sheets


def import_workbook_bytes(
    db: Session,
    file_bytes: bytes,
    file_name: str,
    imported_by: Optional[UUID] = None,
) -> PettyCashImportResult:
    """Import transactions from an Excel petty cash workbook while preventing duplicates."""
    file_hash = hashlib.sha256(file_bytes).hexdigest()
    existing_batch = (
        db.query(PettyCashImportBatch)
        .filter(PettyCashImportBatch.file_hash == file_hash)
        .first()
    )
    if existing_batch:
        return PettyCashImportResult(
            status="skipped",
            already_imported=True,
            file_name=file_name,
            file_hash=file_hash,
            sheets_processed=existing_batch.sheets_processed,
            rows_imported=0,
            rows_skipped=existing_batch.rows_imported,
            message=f"Workbook '{file_name}' was already imported on {existing_batch.imported_at.strftime('%Y-%m-%d %H:%M')}. Duplicate import blocked.",
        )

    accounts_by_slug = ensure_default_accounts(db, force_seed=True)
    sheets = _extract_xlsx_sheets(file_bytes)

    existing_fingerprints = {
        fp[0]
        for fp in db.query(PettyCashTransaction.row_fingerprint)
        .filter(PettyCashTransaction.row_fingerprint.isnot(None))
        .all()
    }

    sheets_processed = 0
    rows_imported = 0
    rows_skipped = 0

    for raw_sheet_name, rows in sheets:
        key = raw_sheet_name.strip().lower()
        meta = SHEET_LOOKUP.get(key)
        if not meta:
            continue
        sheets_processed += 1
        acc = accounts_by_slug[meta["slug"]]

        # Row 1 title, Row 2 B2 opening balance
        for rnum, vals in rows:
            if rnum == 1 and vals.get(0):
                acc.sheet_title = str(vals[0]).strip()
            elif rnum == 2 and 1 in vals:
                acc.opening_balance = _parse_decimal(vals.get(1))

        for rnum, vals in rows:
            if rnum < 5:
                continue
            # Match Excel's COUNTA(A:E, G:H) == 0 check (ignore formula-only Balance col 5)
            non_bal = {k: v for k, v in vals.items() if k != 5 and str(v).strip() != ""}
            if not non_bal:
                continue

            tx_date = _parse_excel_date(vals.get(0))
            if tx_date is None:
                rows_skipped += 1
                continue

            particulars = str(vals.get(1) or "").strip() or "Unspecified"
            category = str(vals.get(2)).strip() if vals.get(2) is not None and str(vals.get(2)).strip() else None
            cash_received = _parse_decimal(vals.get(3))
            amount_spent = _parse_decimal(vals.get(4))
            bill_no = str(vals.get(6)).strip() if vals.get(6) is not None and str(vals.get(6)).strip() else None
            remarks = str(vals.get(7)).strip() if vals.get(7) is not None and str(vals.get(7)).strip() else None

            fp_raw = (
                f"{acc.slug}|{rnum}|{tx_date.isoformat()}|{particulars}|"
                f"{category or ''}|{cash_received:.2f}|{amount_spent:.2f}|"
                f"{bill_no or ''}|{remarks or ''}"
            )
            fingerprint = hashlib.sha256(fp_raw.encode("utf-8")).hexdigest()
            if fingerprint in existing_fingerprints:
                rows_skipped += 1
                continue

            tx = PettyCashTransaction(
                account_id=acc.id,
                tx_date=tx_date,
                particulars=particulars,
                category=category,
                cash_received=cash_received,
                amount_spent=amount_spent,
                bill_no=bill_no,
                remarks=remarks,
                source_sheet=raw_sheet_name,
                source_row=rnum,
                row_fingerprint=fingerprint,
                sort_order=rnum,
                created_by=imported_by,
                updated_by=imported_by,
            )
            db.add(tx)
            existing_fingerprints.add(fingerprint)
            rows_imported += 1

    batch = PettyCashImportBatch(
        file_name=file_name,
        file_hash=file_hash,
        sheets_processed=sheets_processed,
        rows_imported=rows_imported,
        rows_skipped=rows_skipped,
        imported_by=imported_by,
    )
    db.add(batch)
    db.commit()

    return PettyCashImportResult(
        status="imported",
        already_imported=False,
        file_name=file_name,
        file_hash=file_hash,
        sheets_processed=sheets_processed,
        rows_imported=rows_imported,
        rows_skipped=rows_skipped,
        message=f"Successfully imported {rows_imported} transaction(s) across {sheets_processed} sheet(s).",
    )


def _compute_daily_and_monthly(
    txs: List[PettyCashTransaction],
    opening_balance: Decimal,
) -> Tuple[List[DailySummaryRow], List[MonthlySummaryRow]]:
    daily_map: Dict[dt.date, Tuple[Decimal, Decimal]] = defaultdict(lambda: (Decimal("0.00"), Decimal("0.00")))
    monthly_map: Dict[str, Tuple[Decimal, Decimal]] = defaultdict(lambda: (Decimal("0.00"), Decimal("0.00")))

    for tx in txs:
        rec = Decimal(tx.cash_received or 0)
        exp = Decimal(tx.amount_spent or 0)
        d_rec, d_exp = daily_map[tx.tx_date]
        daily_map[tx.tx_date] = (d_rec + rec, d_exp + exp)

        ym = tx.tx_date.strftime("%Y-%m")
        m_rec, m_exp = monthly_map[ym]
        monthly_map[ym] = (m_rec + rec, m_exp + exp)

    daily_rows: List[DailySummaryRow] = []
    cum_bal = opening_balance
    for d in sorted(daily_map.keys()):
        rec, exp = daily_map[d]
        net = rec - exp
        cum_bal += net
        daily_rows.append(
            DailySummaryRow(
                tx_date=d,
                cash_received=float(rec),
                expenses=float(exp),
                net=float(net),
                closing_balance=float(cum_bal),
            )
        )

    monthly_rows: List[MonthlySummaryRow] = []
    m_cum_bal = opening_balance
    for ym in sorted(monthly_map.keys()):
        rec, exp = monthly_map[ym]
        net = rec - exp
        m_cum_bal += net
        dt_obj = dt.datetime.strptime(ym, "%Y-%m")
        monthly_rows.append(
            MonthlySummaryRow(
                month=ym,
                month_label=dt_obj.strftime("%b %Y"),
                cash_received=float(rec),
                expenses=float(exp),
                net=float(net),
                closing_balance=float(m_cum_bal),
            )
        )

    return daily_rows, monthly_rows


def get_ledger_data(
    db: Session,
    current_user: Optional[User],
    account_slug: Optional[str] = None,
    tx_date: Optional[dt.date] = None,
    month: Optional[str] = None,
    category: Optional[str] = None,
    search: Optional[str] = None,
) -> PettyCashLedgerResponse:
    """Compute account summaries, running balances, filtered transactions, and daily/monthly summaries."""
    accounts_by_slug = ensure_default_accounts(db)
    accounts = sorted(accounts_by_slug.values(), key=lambda a: a.sort_order)
    account_map = {a.id: a for a in accounts}

    all_txs = (
        db.query(PettyCashTransaction)
        .filter(PettyCashTransaction.deleted_at.is_(None))
        .order_by(
            PettyCashTransaction.tx_date.asc(),
            PettyCashTransaction.sort_order.asc(),
            PettyCashTransaction.created_at.asc(),
            PettyCashTransaction.id.asc(),
        )
        .all()
    )

    is_admin = _is_admin(current_user) if current_user else False
    creator_ids = {tx.created_by for tx in all_txs if tx.created_by}
    creator_names: Dict[UUID, str] = {}
    if creator_ids:
        for u in db.query(User).filter(User.id.in_(creator_ids)).all():
            creator_names[u.id] = u.name

    # Compute running balances per account over ALL active transactions (matching Excel row-by-row formula)
    running_by_tx_id: Dict[UUID, float] = {}
    account_totals: Dict[UUID, Dict[str, object]] = {
        a.id: {
            "opening": Decimal(a.opening_balance or 0),
            "rec": Decimal("0.00"),
            "exp": Decimal("0.00"),
            "bal": Decimal(a.opening_balance or 0),
            "count": 0,
        }
        for a in accounts
    }

    categories_set = set()
    member_txs: List[PettyCashTransaction] = []
    owner_txs: List[PettyCashTransaction] = []

    for tx in all_txs:
        acc = account_map[tx.account_id]
        rec = Decimal(tx.cash_received or 0)
        exp = Decimal(tx.amount_spent or 0)
        totals = account_totals[tx.account_id]
        totals["rec"] = Decimal(totals["rec"]) + rec
        totals["exp"] = Decimal(totals["exp"]) + exp
        totals["bal"] = Decimal(totals["bal"]) + rec - exp
        totals["count"] = int(totals["count"]) + 1
        running_by_tx_id[tx.id] = float(totals["bal"])

        if tx.category:
            categories_set.add(tx.category)
        if acc.is_member_account:
            member_txs.append(tx)
        else:
            owner_txs.append(tx)

    account_outs: List[PettyCashAccountOut] = []
    for a in accounts:
        t = account_totals[a.id]
        account_outs.append(
            PettyCashAccountOut(
                id=a.id,
                slug=a.slug,
                name=a.name,
                sheet_name=a.sheet_name,
                sheet_title=a.sheet_title,
                is_member_account=a.is_member_account,
                opening_balance=float(t["opening"]),
                total_received=float(t["rec"]),
                total_spent=float(t["exp"]),
                closing_balance=float(t["bal"]),
                transaction_count=int(t["count"]),
                sort_order=a.sort_order,
            )
        )

    # Filter transactions for display
    filtered_txs: List[PettyCashTransaction] = []
    search_lower = (search or "").strip().lower()
    cat_filter = (category or "").strip()

    for tx in all_txs:
        acc = account_map[tx.account_id]
        if account_slug and account_slug != "summary" and account_slug != "all":
            if acc.slug != account_slug:
                continue
        elif account_slug == "summary":
            if not acc.is_member_account:
                continue

        if tx_date and tx.tx_date != tx_date:
            continue
        if month and tx.tx_date.strftime("%Y-%m") != month:
            continue
        if cat_filter and (tx.category or "") != cat_filter:
            continue
        if search_lower:
            haystack = " ".join(
                [
                    tx.particulars or "",
                    tx.category or "",
                    tx.bill_no or "",
                    tx.remarks or "",
                    acc.name or "",
                ]
            ).lower()
            if search_lower not in haystack:
                continue
        filtered_txs.append(tx)

    tx_outs: List[PettyCashTransactionOut] = []
    for tx in filtered_txs:
        acc = account_map[tx.account_id]
        can_modify = True if current_user is None else (is_admin or tx.created_by == current_user.id)
        tx_outs.append(
            PettyCashTransactionOut(
                id=tx.id,
                account_id=tx.account_id,
                account_slug=acc.slug,
                account_name=acc.name,
                tx_date=tx.tx_date,
                particulars=tx.particulars,
                category=tx.category,
                cash_received=float(tx.cash_received or 0),
                amount_spent=float(tx.amount_spent or 0),
                running_balance=running_by_tx_id.get(tx.id, 0.0),
                bill_no=tx.bill_no,
                bill_file_name=tx.bill_file_name,
                bill_file_data=tx.bill_file_data,
                remarks=tx.remarks,
                source_sheet=tx.source_sheet,
                source_row=tx.source_row,
                sort_order=tx.sort_order,
                created_by=tx.created_by,
                creator_name=creator_names.get(tx.created_by) if tx.created_by else None,
                can_edit=can_modify,
                can_delete=can_modify,
                created_at=tx.created_at,
                updated_at=tx.updated_at,
            )
        )

    # Daily & Monthly summary (4-member sheets, matching Excel Summary sheet)
    member_opening = sum(
        (Decimal(a.opening_balance or 0) for a in accounts if a.is_member_account),
        Decimal("0.00"),
    )
    daily_summary, monthly_summary = _compute_daily_and_monthly(member_txs, member_opening)

    owner_acc = accounts_by_slug.get("owner_expenses")
    owner_opening = Decimal(owner_acc.opening_balance or 0) if owner_acc else Decimal("0.00")
    owner_daily, owner_monthly = _compute_daily_and_monthly(owner_txs, owner_opening)

    # KPI scope: selected account (if employee tab) or 4-member combined (if summary/all)
    if account_slug and account_slug not in ("summary", "all") and account_slug in accounts_by_slug:
        scoped_acc = accounts_by_slug[account_slug]
        scoped_txs = [tx for tx in all_txs if tx.account_id == scoped_acc.id]
        scoped_opening = Decimal(scoped_acc.opening_balance or 0)
    else:
        scoped_txs = member_txs
        scoped_opening = member_opening

    # Apply category/search to scoped KPIs if filtered? Keep full account KPIs, plus daily/monthly reference
    today = dt.date.today()
    if tx_date:
        ref_date = tx_date
    else:
        past_or_today = [t.tx_date for t in scoped_txs if t.tx_date <= today]
        if past_or_today:
            ref_date = max(past_or_today)
        else:
            ref_date = max((t.tx_date for t in scoped_txs), default=today)
    ref_month = month or ref_date.strftime("%Y-%m")

    total_rec = sum((Decimal(t.cash_received or 0) for t in scoped_txs), Decimal("0.00"))
    total_exp = sum((Decimal(t.amount_spent or 0) for t in scoped_txs), Decimal("0.00"))
    closing_bal = scoped_opening + total_rec - total_exp

    daily_rec = sum(
        (Decimal(t.cash_received or 0) for t in scoped_txs if t.tx_date == ref_date),
        Decimal("0.00"),
    )
    daily_exp = sum(
        (Decimal(t.amount_spent or 0) for t in scoped_txs if t.tx_date == ref_date),
        Decimal("0.00"),
    )
    monthly_rec = sum(
        (Decimal(t.cash_received or 0) for t in scoped_txs if t.tx_date.strftime("%Y-%m") == ref_month),
        Decimal("0.00"),
    )
    monthly_exp = sum(
        (Decimal(t.amount_spent or 0) for t in scoped_txs if t.tx_date.strftime("%Y-%m") == ref_month),
        Decimal("0.00"),
    )

    owner_total_exp = sum((Decimal(t.amount_spent or 0) for t in owner_txs), Decimal("0.00"))
    owner_total_rec = sum((Decimal(t.cash_received or 0) for t in owner_txs), Decimal("0.00"))
    owner_closing = owner_opening + owner_total_rec - owner_total_exp

    last_batch = (
        db.query(PettyCashImportBatch)
        .order_by(PettyCashImportBatch.imported_at.desc())
        .first()
    )
    last_import = (
        {
            "file_name": last_batch.file_name,
            "rows_imported": last_batch.rows_imported,
            "imported_at": last_batch.imported_at.isoformat() if last_batch.imported_at else None,
        }
        if last_batch
        else None
    )

    return PettyCashLedgerResponse(
        kpis=PettyCashKpiSummary(
            opening_balance=float(scoped_opening),
            total_cash_received=float(total_rec),
            total_expenses=float(total_exp),
            closing_balance=float(closing_bal),
            daily_expenses=float(daily_exp),
            daily_cash_received=float(daily_rec),
            monthly_expenses=float(monthly_exp),
            monthly_cash_received=float(monthly_rec),
            reference_date=ref_date,
            reference_month=ref_month,
            owner_expenses_total=float(owner_total_exp),
            owner_closing_balance=float(owner_closing),
            transaction_count=len(filtered_txs),
        ),
        accounts=account_outs,
        transactions=tx_outs,
        categories=sorted(categories_set, key=lambda s: s.lower()),
        instructions=PETTY_CASH_INSTRUCTIONS,
        daily_summary=daily_summary,
        monthly_summary=monthly_summary,
        owner_daily_summary=owner_daily,
        owner_monthly_summary=owner_monthly,
        last_import=last_import,
    )


def _get_tx_or_404(db: Session, tx_id: UUID) -> PettyCashTransaction:
    tx = (
        db.query(PettyCashTransaction)
        .filter(PettyCashTransaction.id == tx_id, PettyCashTransaction.deleted_at.is_(None))
        .first()
    )
    if not tx:
        raise HTTPException(
            status_code=http_status.HTTP_404_NOT_FOUND,
            detail="Petty cash transaction not found.",
        )
    return tx


def create_transaction(
    db: Session,
    data: PettyCashTransactionCreate,
    current_user: Optional[User],
) -> PettyCashTransactionOut:
    accounts_by_slug = ensure_default_accounts(db)
    acc = accounts_by_slug.get(data.account_slug)
    if not acc:
        raise HTTPException(
            status_code=http_status.HTTP_400_BAD_REQUEST,
            detail=f"Unknown petty cash account '{data.account_slug}'.",
        )

    max_sort = (
        db.query(PettyCashTransaction.sort_order)
        .filter(PettyCashTransaction.account_id == acc.id)
        .order_by(PettyCashTransaction.sort_order.desc())
        .first()
    )
    next_sort = (max_sort[0] if max_sort and max_sort[0] is not None else 0) + 1

    tx = PettyCashTransaction(
        account_id=acc.id,
        tx_date=data.tx_date,
        particulars=data.particulars.strip(),
        category=data.category.strip() if data.category and data.category.strip() else None,
        cash_received=data.cash_received.quantize(Decimal("0.01")),
        amount_spent=data.amount_spent.quantize(Decimal("0.01")),
        bill_no=data.bill_no.strip() if data.bill_no and data.bill_no.strip() else None,
        remarks=data.remarks.strip() if data.remarks and data.remarks.strip() else None,
        sort_order=next_sort,
        created_by=current_user.id if current_user else None,
        updated_by=current_user.id if current_user else None,
    )
    db.add(tx)
    db.commit()
    db.refresh(tx)

    ledger = get_ledger_data(db, current_user, account_slug=acc.slug)
    for item in ledger.transactions:
        if item.id == tx.id:
            return item
    raise HTTPException(status_code=500, detail="Failed to retrieve created transaction.")


def update_transaction(
    db: Session,
    tx_id: UUID,
    data: PettyCashTransactionUpdate,
    current_user: Optional[User],
) -> PettyCashTransactionOut:
    tx = _get_tx_or_404(db, tx_id)
    if current_user is not None and not _is_admin(current_user) and tx.created_by != current_user.id:
        raise HTTPException(
            status_code=http_status.HTTP_403_FORBIDDEN,
            detail="You only have permission to edit transactions you created.",
        )

    accounts_by_slug = ensure_default_accounts(db)
    dump = data.model_dump(exclude_unset=True)

    if "account_slug" in dump and dump["account_slug"]:
        target_acc = accounts_by_slug.get(dump["account_slug"])
        if not target_acc:
            raise HTTPException(
                status_code=http_status.HTTP_400_BAD_REQUEST,
                detail=f"Unknown petty cash account '{dump['account_slug']}'.",
            )
        tx.account_id = target_acc.id

    if "tx_date" in dump and dump["tx_date"] is not None:
        tx.tx_date = dump["tx_date"]
    if "particulars" in dump and dump["particulars"] is not None:
        tx.particulars = dump["particulars"].strip()
    if "category" in dump:
        tx.category = dump["category"].strip() if dump["category"] and dump["category"].strip() else None
    if "cash_received" in dump and dump["cash_received"] is not None:
        tx.cash_received = Decimal(dump["cash_received"]).quantize(Decimal("0.01"))
    if "amount_spent" in dump and dump["amount_spent"] is not None:
        tx.amount_spent = Decimal(dump["amount_spent"]).quantize(Decimal("0.01"))
    if "bill_no" in dump:
        tx.bill_no = dump["bill_no"].strip() if dump["bill_no"] and dump["bill_no"].strip() else None
    if "bill_file_name" in dump:
        tx.bill_file_name = dump["bill_file_name"].strip() if dump["bill_file_name"] and dump["bill_file_name"].strip() else None
    if "bill_file_data" in dump:
        tx.bill_file_data = dump["bill_file_data"].strip() if dump["bill_file_data"] and dump["bill_file_data"].strip() else None
    if "remarks" in dump:
        tx.remarks = dump["remarks"].strip() if dump["remarks"] and dump["remarks"].strip() else None

    if Decimal(tx.cash_received or 0) == 0 and Decimal(tx.amount_spent or 0) == 0:
        raise HTTPException(
            status_code=http_status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Either cash_received or amount_spent must be greater than zero.",
        )

    tx.updated_by = current_user.id if current_user else None
    db.commit()
    db.refresh(tx)

    acc = db.query(PettyCashAccount).filter(PettyCashAccount.id == tx.account_id).first()
    ledger = get_ledger_data(db, current_user, account_slug=acc.slug if acc else None)
    for item in ledger.transactions:
        if item.id == tx.id:
            return item
    raise HTTPException(status_code=500, detail="Failed to retrieve updated transaction.")


def delete_transaction(db: Session, tx_id: UUID, current_user: Optional[User]) -> None:
    tx = _get_tx_or_404(db, tx_id)
    if current_user is not None and not _is_admin(current_user) and tx.created_by != current_user.id:
        raise HTTPException(
            status_code=http_status.HTTP_403_FORBIDDEN,
            detail="You only have permission to delete transactions you created.",
        )
    tx.deleted_at = dt.datetime.now(dt.timezone.utc)
    tx.updated_by = current_user.id if current_user else None
    db.commit()


def create_account(
    db: Session,
    data: PettyCashAccountCreate,
) -> PettyCashAccountOut:
    """Create a new petty cash register/member tab."""
    name = data.name.strip()
    if not name:
        raise HTTPException(
            status_code=http_status.HTTP_400_BAD_REQUEST,
            detail="Register name is required.",
        )
    base_slug = re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_") or "register"
    existing_slugs = {a.slug for a in db.query(PettyCashAccount.slug).all()}
    slug = base_slug
    counter = 2
    while slug in existing_slugs or slug in ("summary", "all"):
        slug = f"{base_slug}_{counter}"
        counter += 1

    max_sort = db.query(PettyCashAccount.sort_order).order_by(PettyCashAccount.sort_order.desc()).first()
    next_sort = (max_sort[0] if max_sort and max_sort[0] is not None else 5) + 1

    acc = PettyCashAccount(
        slug=slug,
        name=name,
        sheet_name=name[:31],
        sheet_title=f"{name.upper()} – DAILY PETTY CASH REGISTER",
        is_member_account=data.is_member_account,
        opening_balance=Decimal(data.opening_balance or 0).quantize(Decimal("0.01")),
        sort_order=next_sort,
    )
    db.add(acc)
    db.commit()
    db.refresh(acc)
    return PettyCashAccountOut(
        id=acc.id,
        slug=acc.slug,
        name=acc.name,
        sheet_name=acc.sheet_name,
        sheet_title=acc.sheet_title,
        is_member_account=acc.is_member_account,
        opening_balance=float(acc.opening_balance),
        total_received=0.0,
        total_spent=0.0,
        closing_balance=float(acc.opening_balance),
        transaction_count=0,
        sort_order=acc.sort_order,
    )


def delete_account(
    db: Session,
    account_slug: str,
    current_user: Optional[User],
) -> None:
    """Delete a petty cash register tab and its cascaded transactions."""
    if current_user is not None and not _is_admin(current_user):
        raise HTTPException(
            status_code=http_status.HTTP_403_FORBIDDEN,
            detail="Only Admin can delete register tabs.",
        )
    acc = db.query(PettyCashAccount).filter(PettyCashAccount.slug == account_slug).first()
    if not acc:
        raise HTTPException(
            status_code=http_status.HTTP_404_NOT_FOUND,
            detail=f"Account '{account_slug}' not found.",
        )
    db.delete(acc)
    db.commit()


def update_opening_balance(
    db: Session,
    account_slug: str,
    opening_balance: Decimal,
) -> PettyCashAccountOut:
    accounts_by_slug = ensure_default_accounts(db)
    acc = accounts_by_slug.get(account_slug)
    if not acc:
        raise HTTPException(
            status_code=http_status.HTTP_404_NOT_FOUND,
            detail=f"Account '{account_slug}' not found.",
        )
    acc.opening_balance = Decimal(opening_balance).quantize(Decimal("0.01"))
    db.commit()
    db.refresh(acc)
    txs = (
        db.query(PettyCashTransaction)
        .filter(
            PettyCashTransaction.account_id == acc.id,
            PettyCashTransaction.deleted_at.is_(None),
        )
        .all()
    )
    rec = sum((Decimal(t.cash_received or 0) for t in txs), Decimal("0.00"))
    exp = sum((Decimal(t.amount_spent or 0) for t in txs), Decimal("0.00"))
    return PettyCashAccountOut(
        id=acc.id,
        slug=acc.slug,
        name=acc.name,
        sheet_name=acc.sheet_name,
        sheet_title=acc.sheet_title,
        is_member_account=acc.is_member_account,
        opening_balance=float(acc.opening_balance),
        total_received=float(rec),
        total_spent=float(exp),
        closing_balance=float(Decimal(acc.opening_balance) + rec - exp),
        transaction_count=len(txs),
        sort_order=acc.sort_order,
    )


def _xml_clean(val: object) -> str:
    if val is None:
        return ""
    return escape(INVALID_XML_CHARS.sub("", str(val)))


def _col_letter(idx_1: int) -> str:
    res = ""
    n = idx_1
    while n > 0:
        n, rem = divmod(n - 1, 26)
        res = chr(65 + rem) + res
    return res


def _build_worksheet_xml(rows: List[List[object]], col_widths: List[int], header_rows: set) -> str:
    cols_xml = "".join(
        f'<col min="{i + 1}" max="{i + 1}" width="{w}" customWidth="1"/>'
        for i, w in enumerate(col_widths)
    )
    row_xmls = []
    for r_idx, row in enumerate(rows, start=1):
        s_attr = ' s="1"' if r_idx in header_rows else ""
        cells = []
        for c_idx, val in enumerate(row, start=1):
            ref = f"{_col_letter(c_idx)}{r_idx}"
            if isinstance(val, (int, float)) and not isinstance(val, bool) and r_idx not in header_rows:
                cells.append(f'<c r="{ref}"{s_attr}><v>{val}</v></c>')
            else:
                cells.append(
                    f'<c r="{ref}" t="inlineStr"{s_attr}><is><t>{_xml_clean(val)}</t></is></c>'
                )
        row_xmls.append(f'<row r="{r_idx}">{"".join(cells)}</row>')
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f"<cols>{cols_xml}</cols>"
        f"<sheetData>{''.join(row_xmls)}</sheetData>"
        "</worksheet>"
    )


def build_petty_cash_xlsx(
    db: Session,
    current_user: Optional[User],
    account_slug: Optional[str] = None,
    tx_date: Optional[dt.date] = None,
    month: Optional[str] = None,
    category: Optional[str] = None,
    search: Optional[str] = None,
) -> bytes:
    """Export petty cash ledgers and Daily/Monthly Summary into a multi-sheet .xlsx workbook."""
    full_ledger = get_ledger_data(
        db,
        current_user,
        account_slug=None,
        tx_date=tx_date,
        month=month,
        category=category,
        search=search,
    )

    sheets: List[Tuple[str, List[List[object]], List[int], set]] = []

    # Sheet 1: Instructions
    inst_rows: List[List[object]] = [["IVR ENERGY – DAILY PETTY CASH TRACKER"], []]
    for line in PETTY_CASH_INSTRUCTIONS:
        inst_rows.append([line])
    sheets.append(("Instructions", inst_rows, [90], {1}))

    # Register sheets (filter to selected account if a specific account was requested)
    target_accounts = [
        a for a in full_ledger.accounts
        if not account_slug or account_slug in ("summary", "all") or a.slug == account_slug
    ]
    txs_by_slug: Dict[str, List[PettyCashTransactionOut]] = defaultdict(list)
    for tx in full_ledger.transactions:
        txs_by_slug[tx.account_slug].append(tx)

    headers = [
        "Date",
        "Particulars / Details",
        "Category",
        "Cash Received (₹)",
        "Amount Spent (₹)",
        "Balance (₹)",
        "Bill / Receipt No.",
        "Remarks",
    ]
    used_sheet_names = {"instructions", "summary"}
    for acc in target_accounts:
        acc_rows: List[List[object]] = [
            [f"{acc.name.upper()} – DAILY PETTY CASH REGISTER"],
            ["Opening Balance (₹)", acc.opening_balance],
            [],
            headers,
        ]
        for tx in txs_by_slug.get(acc.slug, []):
            row_bal = round(float(tx.cash_received or 0) - float(tx.amount_spent or 0), 2)
            acc_rows.append(
                [
                    tx.tx_date.isoformat(),
                    tx.particulars,
                    tx.category or "",
                    tx.cash_received if tx.cash_received else "",
                    tx.amount_spent if tx.amount_spent else "",
                    row_bal,
                    tx.bill_no or "",
                    tx.remarks or "",
                ]
            )
        base_name = re.sub(r"[:\\/?*\[\]]", "-", acc.name).strip().strip("'")[:31] or "Register"
        safe_tab_name = base_name
        suffix_idx = 2
        while safe_tab_name.lower() in used_sheet_names:
            suffix = f" ({suffix_idx})"
            safe_tab_name = f"{base_name[:31 - len(suffix)]}{suffix}"
            suffix_idx += 1
        used_sheet_names.add(safe_tab_name.lower())
        sheets.append((safe_tab_name, acc_rows, [14, 34, 20, 18, 18, 16, 18, 28], {1, 4}))

    # Summary sheet
    sum_rows: List[List[object]] = [
        ["IVR ENERGY – OWNER PETTY CASH SUMMARY (4 MEMBER REGISTERS)"],
        ["Daily & Monthly Totals (Prakash, Dinesh, Booshanam, Sunil)"],
        [],
        ["DAILY SUMMARY", "", "", "", "", "", "MONTHLY SUMMARY", "", "", ""],
        ["Date", "Cash Received (₹)", "Expenses (₹)", "Net (₹)", "Closing Balance (₹)", "", "Month", "Cash Received (₹)", "Expenses (₹)", "Closing Balance (₹)"],
    ]
    max_len = max(len(full_ledger.daily_summary), len(full_ledger.monthly_summary), 1)
    for idx in range(max_len):
        d_row = full_ledger.daily_summary[idx] if idx < len(full_ledger.daily_summary) else None
        m_row = full_ledger.monthly_summary[idx] if idx < len(full_ledger.monthly_summary) else None
        row: List[object] = [
            d_row.tx_date.isoformat() if d_row else "",
            d_row.cash_received if d_row else "",
            d_row.expenses if d_row else "",
            d_row.net if d_row else "",
            d_row.closing_balance if d_row else "",
            "",
            m_row.month_label if m_row else "",
            m_row.cash_received if m_row else "",
            m_row.expenses if m_row else "",
            m_row.closing_balance if m_row else "",
        ]
        sum_rows.append(row)
    sheets.append(("Summary", sum_rows, [14, 18, 16, 14, 18, 4, 14, 18, 16, 18], {1, 4, 5}))

    styles_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        '<fonts count="2">'
        '<font><sz val="11"/><name val="Calibri"/></font>'
        '<font><b/><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/></font>'
        "</fonts>"
        '<fills count="3">'
        '<fill><patternFill patternType="none"/></fill>'
        '<fill><patternFill patternType="gray125"/></fill>'
        '<fill><patternFill patternType="solid"><fgColor rgb="FFEAF0F9"/></patternFill></fill>'
        "</fills>"
        '<borders count="2">'
        "<border><left/><right/><top/><bottom/><diagonal/></border>"
        '<border><bottom style="thin"><color rgb="FFCBD5E1"/></bottom></border>'
        "</borders>"
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
        '<cellXfs count="2">'
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>'
        "</cellXfs>"
        "</styleSheet>"
    )

    sheet_overrides = "".join(
        f'<Override PartName="/xl/worksheets/sheet{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        for i in range(1, len(sheets) + 1)
    )
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        f"{sheet_overrides}"
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        "</Types>"
    )
    root_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        "</Relationships>"
    )
    sheet_tags = "".join(
        f'<sheet name="{_xml_clean(title)}" sheetId="{i}" r:id="rId{i}"/>'
        for i, (title, _, _, _) in enumerate(sheets, start=1)
    )
    workbook_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        f"<sheets>{sheet_tags}</sheets>"
        "</workbook>"
    )
    wb_rels_tags = "".join(
        f'<Relationship Id="rId{i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i}.xml"/>'
        for i in range(1, len(sheets) + 1)
    ) + f'<Relationship Id="rId{len(sheets) + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
    wb_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        f"{wb_rels_tags}"
        "</Relationships>"
    )

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", root_rels)
        zf.writestr("xl/workbook.xml", workbook_xml)
        zf.writestr("xl/_rels/workbook.xml.rels", wb_rels)
        zf.writestr("xl/styles.xml", styles_xml)
        for i, (_, rows, widths, hdrs) in enumerate(sheets, start=1):
            zf.writestr(f"xl/worksheets/sheet{i}.xml", _build_worksheet_xml(rows, widths, hdrs))
    return buf.getvalue()
