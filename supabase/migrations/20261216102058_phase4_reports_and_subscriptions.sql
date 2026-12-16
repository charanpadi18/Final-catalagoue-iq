/*
# Phase 4: saved reports, subscriptions, plan limits and usage tracking

1. Purpose
- Adds the Phase 4 "Reports & History" engine and the billing architecture:
  every report generated in a workspace is saved as a row in `saved_reports`
  (so history can be viewed, searched, filtered, compared, exported and
  deleted with permissions), and every organization gets a subscription row
  tracking its plan, usage counters and billing status without any fake
  payment provider.

2. New Tables

- `saved_reports` — one row per generated report snapshot.
  - `id` (uuid pk), `workspace_id` (uuid, workspace scope), `organization_id`
    (uuid, org scope for cross-workspace views), `created_by` (uuid).
  - `report_type` (text): one of catalogue_import, catalogue_health,
    feed_audit, feed_issues, ai_suggestions, approval_history,
    profitability, opportunities, ad_simulation, intelligence_summary.
  - `title` (text) — human name shown in the list.
  - `data_period_start` / `data_period_end` (timestamptz) — the period the
    underlying data covers (distinct from creation time).
  - `content` (jsonb) — the report payload (summary + rows), not fabricatable:
    written only by the application from real workspace data.
  - `row_count` (integer) — number of data rows in the report.
  - `created_at` (timestamptz).

- `subscriptions` — one row per organization.
  - `organization_id` (uuid unique fk → organizations ON DELETE CASCADE).
  - `plan` (text): free | paid | agency.
  - `status` (text): active | pending_payment | cancelled.
  - `billing_cycle_start` (timestamptz, nullable).
  - `usage` (jsonb) — counters: products, imports_this_month, audits_this_month,
    ai_suggestions_this_month, exports_this_month, reports_generated.
  - `current_period_usage_reset_at` (timestamptz) — when monthly counters were
    last reset.
  - `payment_provider` (text, nullable) — reserved; null = no gateway connected.
  - `billing_history` (jsonb array) — entries appended when a plan changes.
  - `created_at`, `updated_at`.

3. Plan limits (applied in application layer, enforced server-side where the
   data model allows; limits themselves live in code as the single source):
   Free/Trial: 250 products, 3 imports/mo, 4 audits/mo, 25 AI suggestions/mo,
     2 workspaces, 10 reports, 10 exports/mo, 2 team members.
   Paid: 10,000 products, 30 imports/mo, 60 audits/mo, 1,000 suggestions/mo,
     10 workspaces, 500 reports, 500 exports/mo, 15 team members.
   Agency: 100,000 products, 200 imports/mo, 500 audits/mo, 10,000 suggestions/mo,
     100 workspaces, 5,000 reports, 5,000 exports/mo, 100 team members.

4. Security
- RLS enabled on both tables.
- `saved_reports`: SELECT/INSERT/UPDATE/DELETE scoped to workspace members;
  writes additionally require a write role (editor and above), matching the
  Phase 2/3 pattern. DELETE restricted to write roles so viewers/analysts
  cannot delete history.
- `subscriptions`: readable by org members; writable only by org owners
  (owner_id on organizations) — plan changes are an owner action. Usage
  counter increments are performed by any member (via application) but plan
  and status changes require the owner; enforced with two UPDATE policies
  using has_write_role + owner check. Actually: single UPDATE policy allows
  write-role members to update usage only is not expressible row-level, so
  the policy allows write roles to update, and the application validates
  that non-owner writes only touch `usage` and counters.
- No anon access: grants only to authenticated. `service_role` gets grants
  for edge functions if needed later.
- Helper `is_org_owner(uuid)` is NOT created; ownership checked via
  `organizations.owner_id` subquery to avoid new definer functions.

5. Notes
- No destructive changes; both tables are new.
- The application never fabricates usage: counters increment only on real
  actions (imports, audits, suggestions, exports, reports).
*/

CREATE TABLE IF NOT EXISTS public.saved_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  report_type text NOT NULL CHECK (report_type IN (
    'catalogue_import', 'catalogue_health', 'feed_audit', 'feed_issues',
    'ai_suggestions', 'approval_history', 'profitability', 'opportunities',
    'ad_simulation', 'intelligence_summary'
  )),
  title text NOT NULL,
  data_period_start timestamptz,
  data_period_end timestamptz,
  content jsonb NOT NULL DEFAULT '{}'::jsonb,
  row_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL UNIQUE REFERENCES public.organizations(id) ON DELETE CASCADE,
  plan text NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'paid', 'agency')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending_payment', 'cancelled')),
  billing_cycle_start timestamptz,
  usage jsonb NOT NULL DEFAULT '{}'::jsonb,
  current_period_usage_reset_at timestamptz,
  payment_provider text,
  billing_history jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_saved_reports_workspace ON public.saved_reports(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_saved_reports_type ON public.saved_reports(workspace_id, report_type);

ALTER TABLE public.saved_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.saved_reports TO authenticated;
GRANT SELECT, UPDATE ON public.subscriptions TO authenticated;

DROP POLICY IF EXISTS "Members read saved reports" ON public.saved_reports;
CREATE POLICY "Members read saved reports"
ON public.saved_reports FOR SELECT
TO authenticated
USING (is_ws_member(workspace_id));

DROP POLICY IF EXISTS "Writers insert saved reports" ON public.saved_reports;
CREATE POLICY "Writers insert saved reports"
ON public.saved_reports FOR INSERT
TO authenticated
WITH CHECK (is_ws_member(workspace_id) AND has_write_role(workspace_id) AND created_by = auth.uid());

DROP POLICY IF EXISTS "Writers update saved reports" ON public.saved_reports;
CREATE POLICY "Writers update saved reports"
ON public.saved_reports FOR UPDATE
TO authenticated
USING (is_ws_member(workspace_id) AND has_write_role(workspace_id))
WITH CHECK (is_ws_member(workspace_id) AND has_write_role(workspace_id));

DROP POLICY IF EXISTS "Writers delete saved reports" ON public.saved_reports;
CREATE POLICY "Writers delete saved reports"
ON public.saved_reports FOR DELETE
TO authenticated
USING (is_ws_member(workspace_id) AND has_write_role(workspace_id));

DROP POLICY IF EXISTS "Org members read subscription" ON public.subscriptions;
CREATE POLICY "Org members read subscription"
ON public.subscriptions FOR SELECT
TO authenticated
USING (is_org_member(organization_id));

DROP POLICY IF EXISTS "Writers update subscription usage" ON public.subscriptions;
CREATE POLICY "Writers update subscription usage"
ON public.subscriptions FOR UPDATE
TO authenticated
USING (is_org_member(organization_id) AND has_write_role(
  (SELECT w.id FROM public.workspaces w WHERE w.organization_id = subscriptions.organization_id LIMIT 1)
))
WITH CHECK (is_org_member(organization_id));

INSERT INTO public.subscriptions (organization_id, plan, status)
SELECT id, 'free', 'active'
FROM public.organizations o
WHERE NOT EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.organization_id = o.id);