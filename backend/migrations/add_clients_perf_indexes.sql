-- Performance indexes for the clients table (PostgreSQL / Supabase)
-- Run in the Supabase SQL Editor (or psql).
-- Safe and idempotent (IF NOT EXISTS).
-- Note: For very large tables in production, run each statement individually
-- with CREATE INDEX CONCURRENTLY IF NOT EXISTS (outside a transaction block)
-- to avoid blocking writes.

-- Primary list filter/sort index (active rows only)
CREATE INDEX IF NOT EXISTS idx_clients_active_lead_branch_created
  ON clients (is_lead, branch, created_at DESC, id ASC)
  WHERE deleted_at IS NULL;

-- Filter by priority + lead + branch + sort by created_at
CREATE INDEX IF NOT EXISTS idx_clients_active_lead_branch_priority_created
  ON clients (is_lead, branch, priority, created_at DESC, id ASC)
  WHERE deleted_at IS NULL;

-- Filter by status on active clients
CREATE INDEX IF NOT EXISTS idx_clients_active_status
  ON clients (current_status_id)
  WHERE deleted_at IS NULL;

-- Filter by priority on active clients
CREATE INDEX IF NOT EXISTS idx_clients_active_priority
  ON clients (priority)
  WHERE deleted_at IS NULL;

-- Sort by updated_at or created_at on active clients
CREATE INDEX IF NOT EXISTS idx_clients_active_updated_at
  ON clients (updated_at DESC, id ASC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_clients_active_created_at
  ON clients (created_at DESC, id ASC)
  WHERE deleted_at IS NULL;

-- Case-insensitive sort by name on active clients
CREATE INDEX IF NOT EXISTS idx_clients_active_lower_name
  ON clients (lower(name), id ASC)
  WHERE deleted_at IS NULL;

-- Ownership / assignment lookups (non-admin scoping)
CREATE INDEX IF NOT EXISTS idx_clients_active_assigned_to
  ON clients (assigned_to)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_clients_active_created_by
  ON clients (created_by)
  WHERE deleted_at IS NULL;

-- Composite indexes aligned with backend startup checks
CREATE INDEX IF NOT EXISTS idx_clients_deleted_lead_branch_created
  ON clients (deleted_at, is_lead, branch, created_at);

CREATE INDEX IF NOT EXISTS idx_clients_deleted_lead_branch_priority_created
  ON clients (deleted_at, is_lead, branch, priority, created_at);

CREATE INDEX IF NOT EXISTS idx_clients_status_deleted
  ON clients (current_status_id, deleted_at);

CREATE INDEX IF NOT EXISTS idx_clients_priority_deleted
  ON clients (priority, deleted_at);

CREATE INDEX IF NOT EXISTS idx_clients_created_at
  ON clients (created_at);

CREATE INDEX IF NOT EXISTS idx_clients_updated_at
  ON clients (updated_at);

-- Joins / lookups used on /clients/[id]
CREATE INDEX IF NOT EXISTS idx_activities_client_created
  ON activities (client_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_status_history_client_created
  ON status_history (client_id, created_at DESC);

-- Refresh planner statistics after adding indexes
ANALYZE clients;
ANALYZE activities;
ANALYZE status_history;
