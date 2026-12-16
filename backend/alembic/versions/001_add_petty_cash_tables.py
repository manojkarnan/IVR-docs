"""Add petty cash accounts, transactions, and import batches tables.

Revision ID: 001_add_petty_cash_tables
Revises:
Create Date: 2026-12-08
"""

from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "001_add_petty_cash_tables"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if not inspector.has_table("petty_cash_accounts"):
        op.create_table(
            "petty_cash_accounts",
            sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
            sa.Column("slug", sa.String(length=64), nullable=False),
            sa.Column("name", sa.String(length=100), nullable=False),
            sa.Column("sheet_name", sa.String(length=100), nullable=False),
            sa.Column("sheet_title", sa.String(length=255), nullable=True),
            sa.Column("is_member_account", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("opening_balance", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0.00")),
            sa.Column("sort_order", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_petty_cash_accounts_slug", "petty_cash_accounts", ["slug"], unique=True)

    if not inspector.has_table("petty_cash_transactions"):
        op.create_table(
            "petty_cash_transactions",
            sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
            sa.Column(
                "account_id",
                sa.Uuid(as_uuid=True),
                sa.ForeignKey("petty_cash_accounts.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("tx_date", sa.Date(), nullable=False),
            sa.Column("particulars", sa.String(length=500), nullable=False),
            sa.Column("category", sa.String(length=150), nullable=True),
            sa.Column("cash_received", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0.00")),
            sa.Column("amount_spent", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0.00")),
            sa.Column("bill_no", sa.String(length=120), nullable=True),
            sa.Column("remarks", sa.Text(), nullable=True),
            sa.Column("source_sheet", sa.String(length=100), nullable=True),
            sa.Column("source_row", sa.Integer(), nullable=True),
            sa.Column("row_fingerprint", sa.String(length=64), nullable=True),
            sa.Column("sort_order", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("created_by", sa.Uuid(as_uuid=True), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("updated_by", sa.Uuid(as_uuid=True), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_petty_cash_transactions_account_id", "petty_cash_transactions", ["account_id"])
        op.create_index("ix_petty_cash_transactions_tx_date", "petty_cash_transactions", ["tx_date"])
        op.create_index("ix_petty_cash_transactions_category", "petty_cash_transactions", ["category"])
        op.create_index("ix_petty_cash_transactions_deleted_at", "petty_cash_transactions", ["deleted_at"])
        op.create_index("ix_petty_cash_transactions_row_fingerprint", "petty_cash_transactions", ["row_fingerprint"], unique=True)

    if not inspector.has_table("petty_cash_import_batches"):
        op.create_table(
            "petty_cash_import_batches",
            sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
            sa.Column("file_name", sa.String(length=255), nullable=False),
            sa.Column("file_hash", sa.String(length=64), nullable=False),
            sa.Column("sheets_processed", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("rows_imported", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("rows_skipped", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("imported_by", sa.Uuid(as_uuid=True), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("imported_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_petty_cash_import_batches_file_hash", "petty_cash_import_batches", ["file_hash"], unique=True)


def downgrade() -> None:
    op.drop_table("petty_cash_import_batches")
    op.drop_table("petty_cash_transactions")
    op.drop_table("petty_cash_accounts")
