"""Add client idempotency_key, unique (branch, phone)/(branch, email) indexes, extended roles, and Supabase RLS policies.

Revision ID: 002_client_uniqueness_idempotency_and_rls
Revises: 001_add_petty_cash_tables
Create Date: 2026-12-18
"""

from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "002_client_uniqueness_idempotency_and_rls"
down_revision: Union[str, None] = "001_add_petty_cash_tables"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    dialect = bind.dialect.name

    if dialect == "postgresql":
        op.execute("ALTER TYPE userrole ADD VALUE IF NOT EXISTS 'manager'")
        op.execute("ALTER TYPE userrole ADD VALUE IF NOT EXISTS 'viewer'")

    if inspector.has_table("clients"):
        cols = {c["name"] for c in inspector.get_columns("clients")}
        if "idempotency_key" not in cols:
            op.add_column("clients", sa.Column("idempotency_key", sa.String(length=128), nullable=True))

        existing_indexes = {idx["name"] for idx in inspector.get_indexes("clients")}
        if "uq_clients_user_idempotency" not in existing_indexes:
            op.create_index(
                "uq_clients_user_idempotency",
                "clients",
                ["created_by", "idempotency_key"],
                unique=True,
                sqlite_where=sa.text("idempotency_key IS NOT NULL AND deleted_at IS NULL"),
                postgresql_where=sa.text("idempotency_key IS NOT NULL AND deleted_at IS NULL"),
            )
        if "uq_clients_branch_phone" not in existing_indexes:
            op.create_index(
                "uq_clients_branch_phone",
                "clients",
                ["branch", "phone"],
                unique=True,
                sqlite_where=sa.text("deleted_at IS NULL"),
                postgresql_where=sa.text("deleted_at IS NULL"),
            )
        if "uq_clients_branch_email_lower" not in existing_indexes:
            if dialect == "postgresql":
                op.execute(
                    "CREATE UNIQUE INDEX IF NOT EXISTS uq_clients_branch_email_lower "
                    "ON clients (branch, lower(email)) WHERE deleted_at IS NULL AND email IS NOT NULL"
                )
            else:
                op.execute(
                    "CREATE UNIQUE INDEX IF NOT EXISTS uq_clients_branch_email_lower "
                    "ON clients (branch, lower(email)) WHERE deleted_at IS NULL AND email IS NOT NULL"
                )

    if dialect == "postgresql":
        op.execute("ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY")
        op.execute("ALTER TABLE public.statuses ENABLE ROW LEVEL SECURITY")

        op.execute("DROP POLICY IF EXISTS statuses_authenticated_read ON public.statuses")
        op.execute(
            """
            CREATE POLICY statuses_authenticated_read ON public.statuses
            FOR SELECT TO authenticated
            USING ((SELECT auth.uid()) IS NOT NULL)
            """
        )

        op.execute("DROP POLICY IF EXISTS clients_select_policy ON public.clients")
        op.execute(
            """
            CREATE POLICY clients_select_policy ON public.clients
            FOR SELECT TO authenticated
            USING (
                deleted_at IS NULL
                AND EXISTS (
                    SELECT 1 FROM public.users u
                    WHERE u.id = (SELECT auth.uid())
                      AND u.is_active = TRUE
                      AND (
                        u.role::text = 'admin'
                        OR (
                          u.role::text IN ('manager', 'viewer')
                          AND (u.branch = 'both' OR u.branch = clients.branch)
                        )
                        OR (
                          u.role::text = 'user'
                          AND (u.branch = 'both' OR u.branch = clients.branch)
                          AND (clients.created_by = u.id OR clients.assigned_to = u.id)
                        )
                      )
                )
            )
            """
        )

        op.execute("DROP POLICY IF EXISTS clients_insert_policy ON public.clients")
        op.execute(
            """
            CREATE POLICY clients_insert_policy ON public.clients
            FOR INSERT TO authenticated
            WITH CHECK (
                EXISTS (
                    SELECT 1 FROM public.users u
                    WHERE u.id = (SELECT auth.uid())
                      AND u.is_active = TRUE
                      AND u.role::text IN ('admin', 'manager', 'user')
                      AND (u.role::text = 'admin' OR u.branch = 'both' OR u.branch = clients.branch)
                      AND (u.role::text IN ('admin', 'manager') OR clients.created_by = u.id)
                )
            )
            """
        )

        op.execute("DROP POLICY IF EXISTS clients_update_policy ON public.clients")
        op.execute(
            """
            CREATE POLICY clients_update_policy ON public.clients
            FOR UPDATE TO authenticated
            USING (
                deleted_at IS NULL
                AND EXISTS (
                    SELECT 1 FROM public.users u
                    WHERE u.id = (SELECT auth.uid())
                      AND u.is_active = TRUE
                      AND (
                        u.role::text = 'admin'
                        OR (u.role::text = 'manager' AND (u.branch = 'both' OR u.branch = clients.branch))
                        OR (u.role::text = 'user' AND (u.branch = 'both' OR u.branch = clients.branch)
                            AND (clients.created_by = u.id OR clients.assigned_to = u.id))
                      )
                )
            )
            """
        )

        op.execute("DROP POLICY IF EXISTS clients_delete_policy ON public.clients")
        op.execute(
            """
            CREATE POLICY clients_delete_policy ON public.clients
            FOR DELETE TO authenticated
            USING (
                EXISTS (
                    SELECT 1 FROM public.users u
                    WHERE u.id = (SELECT auth.uid())
                      AND u.is_active = TRUE
                      AND (
                        u.role::text = 'admin'
                        OR (u.role::text = 'manager' AND (u.branch = 'both' OR u.branch = clients.branch))
                      )
                )
            )
            """
        )


def downgrade() -> None:
    bind = op.get_bind()
    dialect = bind.dialect.name
    if dialect == "postgresql":
        for p in (
            "clients_select_policy",
            "clients_insert_policy",
            "clients_update_policy",
            "clients_delete_policy",
        ):
            op.execute(f"DROP POLICY IF EXISTS {p} ON public.clients")
        op.execute("DROP POLICY IF EXISTS statuses_authenticated_read ON public.statuses")

    op.execute("DROP INDEX IF EXISTS uq_clients_branch_email_lower")
    op.execute("DROP INDEX IF EXISTS uq_clients_branch_phone")
    op.execute("DROP INDEX IF EXISTS uq_clients_user_idempotency")
    inspector = sa.inspect(bind)
    if inspector.has_table("clients"):
        cols = {c["name"] for c in inspector.get_columns("clients")}
        if "idempotency_key" in cols:
            op.drop_column("clients", "idempotency_key")
