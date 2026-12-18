-- Migration 002: Role Matrix enum extensions, Client uniqueness & idempotency indexes, and Supabase RLS policies.
-- Apply only after approval against live Supabase database (wfubvvplrisaamuctses).

ALTER TYPE userrole ADD VALUE IF NOT EXISTS 'manager';
ALTER TYPE userrole ADD VALUE IF NOT EXISTS 'viewer';

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(128);

CREATE UNIQUE INDEX IF NOT EXISTS uq_clients_user_idempotency
  ON public.clients (created_by, idempotency_key)
  WHERE idempotency_key IS NOT NULL AND deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_clients_branch_phone
  ON public.clients (branch, phone)
  WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_clients_branch_email_lower
  ON public.clients (branch, lower(email))
  WHERE deleted_at IS NULL AND email IS NOT NULL;

ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.statuses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS statuses_authenticated_read ON public.statuses;
CREATE POLICY statuses_authenticated_read ON public.statuses
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL);

DROP POLICY IF EXISTS clients_select_policy ON public.clients;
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
          OR (u.role::text IN ('manager', 'viewer') AND (u.branch = 'both' OR u.branch = clients.branch))
          OR (u.role::text = 'user' AND (u.branch = 'both' OR u.branch = clients.branch)
              AND (clients.created_by = u.id OR clients.assigned_to = u.id))
        )
    )
  );

DROP POLICY IF EXISTS clients_insert_policy ON public.clients;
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
  );

DROP POLICY IF EXISTS clients_update_policy ON public.clients;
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
  );

DROP POLICY IF EXISTS clients_delete_policy ON public.clients;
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
  );
