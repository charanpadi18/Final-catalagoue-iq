/*
# Phase 2 Core Engines: Catalogue, Feed Doctor, AI Suggestions, Sandbox

1. Plain-English summary
Adds the four core engines on top of the Phase 1 workspace foundation.
Customers can import catalogues (with the original file preserved), run
Feed Doctor audits (findings stored per product), generate AI repair
suggestions (through a server-side function; nothing generated client
side), and approve/reject/revert those suggestions in the Sandbox with a
complete immutable change history. Only approved changes ever touch the
"current" product values, and the original import data is never altered.

2. New Tables
- `catalogue_imports`: one row per uploaded file (name, size, counts,
  status, and the full original CSV text preserved unchanged).
- `import_errors`: row-level problems found during import, with the raw
  value and a human explanation. Rejected/skipped rows are recorded
  here, never silently dropped.
- `products`: imported products scoped to a workspace. Normalized fields
  (title, price, availability, ...) live in columns; `original_data`
  keeps the untouched source row; `current_data` reflects approved
  changes only.
- `audit_runs`: one row per Feed Doctor run (score, counts, rule
  version).
- `audit_findings`: per-product findings (severity, field, rule,
  explanation, why it matters, suggested correction, automatable flag).
- `ai_suggestions`: proposed changes with original/proposed values,
  reason, evidence, confidence, related finding, benefit and
  missing-info warnings; status pending/approved/rejected/reverted;
  decisions store actor + timestamp; edited values recorded.
- `product_change_events`: immutable audit trail of every applied or
  reverted change (who, what, old, new, when).
- `ai_usage`: per-workspace AI usage tracking rows.

3. New Functions
- `is_ws_member(workspace_id)`: membership check for policies.
- `has_write_role(workspace_id)`: true for org_owner/workspace_admin/
  editor — required to modify products or decide suggestions.

4. Security changes
- RLS enabled on every table; all policies scoped `TO authenticated`
  and checked through the membership helpers. Users can never touch
  another organization's or workspace's rows.
- Reads require membership; writes to products/suggestions/imports
  additionally require the write role (editors and above).
- Grants to `authenticated` only. The two helper functions are
  SECURITY DEFINER with fixed search_path; EXECUTE is granted to
  `authenticated` because RLS policies themselves invoke them during
  query evaluation (revoking would break all reads).
*/

CREATE OR REPLACE FUNCTION public.is_ws_member(p_workspace_id uuid)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspaces w
    JOIN public.organization_members om ON om.organization_id = w.organization_id
    WHERE w.id = p_workspace_id AND om.user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.has_write_role(p_workspace_id uuid)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspaces w
    JOIN public.organization_members om ON om.organization_id = w.organization_id
    WHERE w.id = p_workspace_id AND om.user_id = auth.uid()
      AND om.role IN ('org_owner','workspace_admin','editor')
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_ws_member(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.has_write_role(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_ws_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_write_role(uuid) TO authenticated;

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.catalogue_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  file_size integer NOT NULL DEFAULT 0,
  row_count integer NOT NULL DEFAULT 0,
  imported_count integer NOT NULL DEFAULT 0,
  rejected_count integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed','failed')),
  original_csv text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.import_errors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_id uuid NOT NULL REFERENCES public.catalogue_imports(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  row_number integer NOT NULL,
  column_name text,
  raw_value text,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  import_id uuid NOT NULL REFERENCES public.catalogue_imports(id) ON DELETE CASCADE,
  external_id text,
  sku text,
  item_group_id text,
  title text,
  description text,
  brand text,
  gtin text,
  mpn text,
  google_product_category text,
  product_type text,
  price numeric,
  sale_price numeric,
  currency text,
  availability text,
  condition text,
  image_url text,
  product_url text,
  extra jsonb NOT NULL DEFAULT '{}',
  original_data jsonb NOT NULL DEFAULT '{}',
  current_data jsonb NOT NULL DEFAULT '{}',
  is_duplicate boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  run_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  rule_version text NOT NULL,
  product_count integer NOT NULL DEFAULT 0,
  score integer NOT NULL DEFAULT 0,
  error_count integer NOT NULL DEFAULT 0,
  warning_count integer NOT NULL DEFAULT 0,
  notice_count integer NOT NULL DEFAULT 0,
  passed_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_findings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id uuid NOT NULL REFERENCES public.audit_runs(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  rule_id text NOT NULL,
  rule_version text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('error','warning','notice')),
  field text NOT NULL,
  explanation text NOT NULL,
  why_it_matters text NOT NULL,
  suggested_correction text NOT NULL,
  automatable boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ai_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  finding_id uuid REFERENCES public.audit_findings(id) ON DELETE SET NULL,
  field text NOT NULL,
  original_value text,
  proposed_value text NOT NULL,
  edited_value text,
  reason text NOT NULL,
  evidence jsonb NOT NULL DEFAULT '{}',
  confidence text NOT NULL DEFAULT 'medium' CHECK (confidence IN ('high','medium','low')),
  benefit text,
  missing_info text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','reverted')),
  decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.product_change_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  suggestion_id uuid REFERENCES public.ai_suggestions(id) ON DELETE SET NULL,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('approved','edited_approval','reverted')),
  field text NOT NULL,
  old_value text,
  new_value text,
  actor uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ai_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'suggestion',
  product_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_imports_ws ON public.catalogue_imports(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_import_errors_import ON public.import_errors(import_id);
CREATE INDEX IF NOT EXISTS idx_products_ws ON public.products(workspace_id);
CREATE INDEX IF NOT EXISTS idx_products_sku ON public.products(workspace_id, sku);
CREATE INDEX IF NOT EXISTS idx_audits_ws ON public.audit_runs(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_findings_audit ON public.audit_findings(audit_id);
CREATE INDEX IF NOT EXISTS idx_suggestions_ws_status ON public.ai_suggestions(workspace_id, status);
CREATE INDEX IF NOT EXISTS idx_suggestions_product ON public.ai_suggestions(product_id);
CREATE INDEX IF NOT EXISTS idx_change_events_ws ON public.product_change_events(workspace_id, created_at DESC);

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
ALTER TABLE public.catalogue_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_errors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_findings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_change_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;

-- catalogue_imports: members read; writers insert
DROP POLICY IF EXISTS "Members read imports" ON public.catalogue_imports;
CREATE POLICY "Members read imports" ON public.catalogue_imports
FOR SELECT TO authenticated USING (is_ws_member(workspace_id));

DROP POLICY IF EXISTS "Writers insert imports" ON public.catalogue_imports;
CREATE POLICY "Writers insert imports" ON public.catalogue_imports
FOR INSERT TO authenticated
WITH CHECK (is_ws_member(workspace_id) AND has_write_role(workspace_id) AND uploaded_by = auth.uid());

DROP POLICY IF EXISTS "Owners delete imports" ON public.catalogue_imports;
CREATE POLICY "Owners delete imports" ON public.catalogue_imports
FOR DELETE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.organizations o
    WHERE o.id = organization_id AND o.owner_id = auth.uid()
  )
);

-- import_errors: members read; writers insert
DROP POLICY IF EXISTS "Members read import errors" ON public.import_errors;
CREATE POLICY "Members read import errors" ON public.import_errors
FOR SELECT TO authenticated USING (is_ws_member(workspace_id));

DROP POLICY IF EXISTS "Writers insert import errors" ON public.import_errors;
CREATE POLICY "Writers insert import errors" ON public.import_errors
FOR INSERT TO authenticated
WITH CHECK (is_ws_member(workspace_id) AND has_write_role(workspace_id));

-- products: members read; writers insert/update/delete
DROP POLICY IF EXISTS "Members read products" ON public.products;
CREATE POLICY "Members read products" ON public.products
FOR SELECT TO authenticated USING (is_ws_member(workspace_id));

DROP POLICY IF EXISTS "Writers insert products" ON public.products;
CREATE POLICY "Writers insert products" ON public.products
FOR INSERT TO authenticated
WITH CHECK (is_ws_member(workspace_id) AND has_write_role(workspace_id));

DROP POLICY IF EXISTS "Writers update products" ON public.products;
CREATE POLICY "Writers update products" ON public.products
FOR UPDATE TO authenticated
USING (is_ws_member(workspace_id) AND has_write_role(workspace_id))
WITH CHECK (is_ws_member(workspace_id) AND has_write_role(workspace_id));

DROP POLICY IF EXISTS "Admins delete products" ON public.products;
CREATE POLICY "Admins delete products" ON public.products
FOR DELETE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.id = products.workspace_id
    WHERE om.organization_id = w.organization_id
      AND om.user_id = auth.uid()
      AND om.role IN ('org_owner','workspace_admin')
  )
);

-- audit_runs
DROP POLICY IF EXISTS "Members read audits" ON public.audit_runs;
CREATE POLICY "Members read audits" ON public.audit_runs
FOR SELECT TO authenticated USING (is_ws_member(workspace_id));

DROP POLICY IF EXISTS "Writers insert audits" ON public.audit_runs;
CREATE POLICY "Writers insert audits" ON public.audit_runs
FOR INSERT TO authenticated
WITH CHECK (is_ws_member(workspace_id) AND has_write_role(workspace_id) AND run_by = auth.uid());

-- audit_findings
DROP POLICY IF EXISTS "Members read findings" ON public.audit_findings;
CREATE POLICY "Members read findings" ON public.audit_findings
FOR SELECT TO authenticated USING (is_ws_member(workspace_id));

DROP POLICY IF EXISTS "Writers insert findings" ON public.audit_findings
;
CREATE POLICY "Writers insert findings" ON public.audit_findings
FOR INSERT TO authenticated
WITH CHECK (is_ws_member(workspace_id) AND has_write_role(workspace_id));

-- ai_suggestions: members read; writers insert; write roles decide
DROP POLICY IF EXISTS "Members read suggestions" ON public.ai_suggestions;
CREATE POLICY "Members read suggestions" ON public.ai_suggestions
FOR SELECT TO authenticated USING (is_ws_member(workspace_id));

DROP POLICY IF EXISTS "Writers insert suggestions" ON public.ai_suggestions;
CREATE POLICY "Writers insert suggestions" ON public.ai_suggestions
FOR INSERT TO authenticated
WITH CHECK (is_ws_member(workspace_id) AND has_write_role(workspace_id));

DROP POLICY IF EXISTS "Writers decide suggestions" ON public.ai_suggestions;
CREATE POLICY "Writers decide suggestions" ON public.ai_suggestions
FOR UPDATE TO authenticated
USING (is_ws_member(workspace_id) AND has_write_role(workspace_id))
WITH CHECK (is_ws_member(workspace_id) AND has_write_role(workspace_id));

-- product_change_events: members read; writers insert (immutable: no update)
DROP POLICY IF EXISTS "Members read change events" ON public.product_change_events;
CREATE POLICY "Members read change events" ON public.product_change_events
FOR SELECT TO authenticated USING (is_ws_member(workspace_id));

DROP POLICY IF EXISTS "Writers insert change events" ON public.product_change_events;
CREATE POLICY "Writers insert change events" ON public.product_change_events
FOR INSERT TO authenticated
WITH CHECK (is_ws_member(workspace_id) AND has_write_role(workspace_id) AND actor = auth.uid());

-- ai_usage
DROP POLICY IF EXISTS "Members read ai usage" ON public.ai_usage;
CREATE POLICY "Members read ai usage" ON public.ai_usage
FOR SELECT TO authenticated USING (is_ws_member(workspace_id));

DROP POLICY IF EXISTS "Writers insert ai usage" ON public.ai_usage;
CREATE POLICY "Writers insert ai usage" ON public.ai_usage
FOR INSERT TO authenticated
WITH CHECK (is_ws_member(workspace_id) AND has_write_role(workspace_id));

-- ---------------------------------------------------------------------
-- Grants (authenticated only)
-- ---------------------------------------------------------------------
GRANT SELECT, INSERT, DELETE ON public.catalogue_imports TO authenticated;
GRANT SELECT, INSERT ON public.import_errors TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT SELECT, INSERT ON public.audit_runs TO authenticated;
GRANT SELECT, INSERT ON public.audit_findings TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.ai_suggestions TO authenticated;
GRANT SELECT, INSERT ON public.product_change_events TO authenticated;
GRANT SELECT, INSERT ON public.ai_usage TO authenticated;
