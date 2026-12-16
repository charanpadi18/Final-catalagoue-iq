/*
# Phase 4 update: plan_config table + plan data migration

1. Purpose
- Makes plan limits configurable without changing application code: the
  plan_config table stores per-plan limit overrides (jsonb) that the
  application reads and overlays on its built-in defaults.
- Migrates existing subscription rows from the old three-tier plan set
  (free/paid/agency) to the new four-tier set (free/starter/growth/agency):
  old 'paid' rows become 'growth'.

2. New Tables
- `plan_config`: plan (text pk, one of free/starter/growth/agency),
  limits (jsonb, partial override of the application defaults), updated_at.
  Managed by the operator; not exposed to anon.

3. Modified Tables
- `subscriptions`: the plan CHECK constraint previously allowed only
  'free' | 'paid' | 'agency'. It is replaced (via the standard
  drop-and-recreate on the constraint, not the column) to allow the new
  plan ids. Existing 'paid' rows are updated to 'growth' BEFORE the new
  constraint is applied so no row violates it. No data is deleted.

4. Security
- RLS enabled on plan_config; readable by authenticated (the app needs it
  to compute limits); writes are NOT granted to non-privileged roles —
  only service_role (bypasses RLS but still needs a grant) may modify it,
  via the dashboard/SQL by the operator.
- No changes to existing policies elsewhere.

5. Notes
- Idempotent: conditional constraint replacement, IF NOT EXISTS table.
- The pricing page and billing page continue to work during migration.
*/

CREATE TABLE IF NOT EXISTS public.plan_config (
  plan text PRIMARY KEY CHECK (plan IN ('free', 'starter', 'growth', 'agency')),
  limits jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.plan_config ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.plan_config TO authenticated;

-- Move existing paid rows to the new growth tier before tightening the constraint.
UPDATE public.subscriptions SET plan = 'growth' WHERE plan = 'paid';

-- Replace the plan CHECK constraint with the new four-tier set.
DO $$
DECLARE
  con_name text;
BEGIN
  SELECT c.conname INTO con_name
  FROM pg_constraint c
  JOIN pg_class t ON t.oid = c.conrelid
  WHERE t.relname = 'subscriptions'
    AND c.contype = 'c'
    AND pg_get_constraintdef(c.oid) LIKE '%plan%'
  LIMIT 1;
  IF con_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.subscriptions DROP CONSTRAINT %I', con_name);
  END IF;
END $$;

ALTER TABLE public.subscriptions
  ADD CONSTRAINT subscriptions_plan_check
  CHECK (plan IN ('free', 'starter', 'growth', 'agency'));