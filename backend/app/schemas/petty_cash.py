from datetime import date, datetime
from decimal import Decimal
from typing import List, Optional
from uuid import UUID
from pydantic import BaseModel, Field, model_validator


class PettyCashAccountOut(BaseModel):
    id: UUID
    slug: str
    name: str
    sheet_name: str
    sheet_title: Optional[str] = None
    is_member_account: bool
    opening_balance: float
    total_received: float = 0.0
    total_spent: float = 0.0
    closing_balance: float = 0.0
    transaction_count: int = 0
    sort_order: int = 0

    class Config:
        from_attributes = True


class PettyCashAccountOpeningUpdate(BaseModel):
    opening_balance: Decimal = Field(..., description="Opening cash balance (cell B2)")


class PettyCashAccountCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    opening_balance: Decimal = Field(default=Decimal("0.00"))
    is_member_account: bool = True


class PettyCashTransactionBase(BaseModel):
    account_slug: str = Field(..., min_length=1, max_length=64)
    tx_date: date
    particulars: str = Field(..., min_length=1, max_length=500)
    category: Optional[str] = Field(None, max_length=150)
    cash_received: Decimal = Field(default=Decimal("0.00"), ge=0)
    amount_spent: Decimal = Field(default=Decimal("0.00"), ge=0)
    bill_no: Optional[str] = Field(None, max_length=120)
    bill_file_name: Optional[str] = Field(None, max_length=255)
    bill_file_data: Optional[str] = None
    remarks: Optional[str] = None

    @model_validator(mode="after")
    def validate_amounts(self):
        if self.cash_received == 0 and self.amount_spent == 0:
            raise ValueError("Either cash_received or amount_spent must be greater than zero.")
        return self


class PettyCashTransactionCreate(PettyCashTransactionBase):
    pass


class PettyCashTransactionUpdate(BaseModel):
    account_slug: Optional[str] = Field(None, min_length=1, max_length=64)
    tx_date: Optional[date] = None
    particulars: Optional[str] = Field(None, min_length=1, max_length=500)
    category: Optional[str] = Field(None, max_length=150)
    cash_received: Optional[Decimal] = Field(None, ge=0)
    amount_spent: Optional[Decimal] = Field(None, ge=0)
    bill_no: Optional[str] = Field(None, max_length=120)
    bill_file_name: Optional[str] = Field(None, max_length=255)
    bill_file_data: Optional[str] = None
    remarks: Optional[str] = None

    @model_validator(mode="after")
    def validate_amounts(self):
        if self.cash_received is not None and self.amount_spent is not None:
            if self.cash_received == 0 and self.amount_spent == 0:
                raise ValueError("Either cash_received or amount_spent must be greater than zero.")
        return self


class PettyCashTransactionOut(BaseModel):
    id: UUID
    account_id: UUID
    account_slug: str
    account_name: str
    tx_date: date
    particulars: str
    category: Optional[str] = None
    cash_received: float
    amount_spent: float
    running_balance: float
    bill_no: Optional[str] = None
    bill_file_name: Optional[str] = None
    bill_file_data: Optional[str] = None
    remarks: Optional[str] = None
    source_sheet: Optional[str] = None
    source_row: Optional[int] = None
    sort_order: int = 0
    created_by: Optional[UUID] = None
    creator_name: Optional[str] = None
    can_edit: bool = False
    can_delete: bool = False
    created_at: datetime
    updated_at: datetime


class PettyCashKpiSummary(BaseModel):
    opening_balance: float
    total_cash_received: float
    total_expenses: float
    closing_balance: float
    daily_expenses: float
    daily_cash_received: float
    monthly_expenses: float
    monthly_cash_received: float
    reference_date: date
    reference_month: str
    owner_expenses_total: float
    owner_closing_balance: float
    transaction_count: int


class DailySummaryRow(BaseModel):
    tx_date: date
    cash_received: float
    expenses: float
    net: float
    closing_balance: float


class MonthlySummaryRow(BaseModel):
    month: str  # YYYY-MM
    month_label: str
    cash_received: float
    expenses: float
    net: float
    closing_balance: float


class PettyCashLedgerResponse(BaseModel):
    kpis: PettyCashKpiSummary
    accounts: List[PettyCashAccountOut]
    transactions: List[PettyCashTransactionOut]
    categories: List[str]
    instructions: List[str]
    daily_summary: List[DailySummaryRow]
    monthly_summary: List[MonthlySummaryRow]
    owner_daily_summary: List[DailySummaryRow]
    owner_monthly_summary: List[MonthlySummaryRow]
    last_import: Optional[dict] = None


class PettyCashImportResult(BaseModel):
    status: str
    already_imported: bool = False
    file_name: str
    file_hash: str
    sheets_processed: int
    rows_imported: int
    rows_skipped: int
    message: str
