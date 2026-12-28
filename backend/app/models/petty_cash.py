import uuid
from decimal import Decimal
from sqlalchemy import (
    Column,
    String,
    Text,
    Boolean,
    Integer,
    Date,
    DateTime,
    Numeric,
    ForeignKey,
    Uuid,
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.db.base import Base


class PettyCashAccount(Base):
    """Represents a petty cash ledger (employee register or owner expenses)."""

    __tablename__ = "petty_cash_accounts"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    slug = Column(String(64), unique=True, nullable=False, index=True)
    name = Column(String(100), nullable=False)
    sheet_name = Column(String(100), nullable=False)
    sheet_title = Column(String(255), nullable=True)
    is_member_account = Column(Boolean, default=True, nullable=False)
    opening_balance = Column(Numeric(14, 2), default=Decimal("0.00"), nullable=False)
    sort_order = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    transactions = relationship(
        "PettyCashTransaction",
        back_populates="account",
        cascade="all, delete-orphan",
    )


class PettyCashTransaction(Base):
    """Individual petty cash receipt or expense transaction."""

    __tablename__ = "petty_cash_transactions"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    account_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("petty_cash_accounts.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    tx_date = Column(Date, nullable=False, index=True)
    particulars = Column(String(500), nullable=False)
    category = Column(String(150), nullable=True, index=True)
    cash_received = Column(Numeric(14, 2), default=Decimal("0.00"), nullable=False)
    amount_spent = Column(Numeric(14, 2), default=Decimal("0.00"), nullable=False)
    bill_no = Column(String(120), nullable=True)
    bill_file_name = Column(String(255), nullable=True)
    bill_file_data = Column(Text, nullable=True)
    remarks = Column(Text, nullable=True)

    source_sheet = Column(String(100), nullable=True)
    source_row = Column(Integer, nullable=True)
    row_fingerprint = Column(String(64), unique=True, nullable=True, index=True)
    sort_order = Column(Integer, default=0, nullable=False)

    created_by = Column(Uuid(as_uuid=True), ForeignKey("users.id"), nullable=True)
    updated_by = Column(Uuid(as_uuid=True), ForeignKey("users.id"), nullable=True)
    deleted_at = Column(DateTime(timezone=True), nullable=True, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    account = relationship("PettyCashAccount", back_populates="transactions")
    creator = relationship("User", foreign_keys=[created_by])
    updater = relationship("User", foreign_keys=[updated_by])


class PettyCashImportBatch(Base):
    """Tracks imported Excel workbooks by SHA-256 hash to prevent duplicate imports."""

    __tablename__ = "petty_cash_import_batches"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    file_name = Column(String(255), nullable=False)
    file_hash = Column(String(64), unique=True, nullable=False, index=True)
    sheets_processed = Column(Integer, default=0, nullable=False)
    rows_imported = Column(Integer, default=0, nullable=False)
    rows_skipped = Column(Integer, default=0, nullable=False)
    notes = Column(Text, nullable=True)
    imported_by = Column(Uuid(as_uuid=True), ForeignKey("users.id"), nullable=True)
    imported_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
