/*
# Phase 3: Business Intelligence Engines (Profit Intelligence, Opportunity Centre, Ads Simulator)

1. Plain-English summary
Adds the three business intelligence engines on top of the Phase 1/2
foundation. Users can record product cost information (COGS, shipping,
fulfilment, payment fees, packaging, discounts, other variable costs and
advertising cost per order) with a full change history; the app then
calculates contribution profit and margins from real workspace data and
classifies products into configurable profitability classes. An
Opportunity Centre scans the workspace's real catalogue, audit findings,
suggestions and cost data to surface prioritized improvement actions
with evidence and status tracking. An Ads Simulator lets users save
what-if advertising scenarios (budget, CPC, conversion rate, discount)
with computed estimates — clearly separate from actual product data.

2. New Tables
- `product_costs`: one row per product per workspace. All cost fields are
  nullable numeric — a missing value means "unknown", never zero. Includes
  currency and a free-text note. Unique per (product_id).
- `product_cost_history`: immutable audit trail of every cost insert or
  change (actor, changed fields, old values, new values, timestamp).
- `opportunity_scans`: one row per Opportunity Centre scan (counts, when,
  who).
- `opportunities`: one row per detected opportunity with title,
  description, evidence (jsonb), priority (critical/high/medium/low),
  confidence, recommended action, estimated effort, related engine, source
  type, affected product count, and status (open/in_progress/completed/
  dismissed). Unique per (scan_id, source_type, dedupe_key) so rescans do
  not duplicate.
- `opportunity_status_events`: status history per opportunity (actor,
  from, to, timestamp).
- `ad_scenarios`: saved simulation scenarios per workspace: name,
  scenario kind (conservative/current/optimistic/custom), product scope
  (jsonb: product ids or classification filters), editable inputs (jsonb:
  budget, cpc, conversion rate, price, costs, discount), computed results
  (jsonb: clicks, orders, revenue, spend, contribution, CPA, ROAS,
  break-even figures), and a note that all values are estimates.

3. Modified Tables
- `workflow_progress`: no schema change; Phase 3 steps use new step keys
  ('costs_imported', 'opportunities_reviewed', 'simulator_used') in the
  existing completed_steps text[] column.

4. Security changes
- RLS enabled on every new table. All policies scoped `TO authenticated`
  and checked through the existing `is_ws_member` / `has_write_role`
  helpers, so users can never read or write another organization's or
  workspace's costs, opportunities or scenarios.
- Reads require workspace membership. Cost and scenario writes require
  the write role (editors and above); opportunity status changes also
  require the write role. Grants to `authenticated` only.

5. Important notes
- No real financial account credentials are involved anywhere.
- Simulation results are stored as user-provided-assumption estimates,
  never as actual performance records; they cannot alter product costs.
- Cost rows are unique per product (one current cost record per product),
  and every change appends to product_cost_history for full traceability.
*/

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.product_costs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  cogs numeric,
  shipping_cost numeric,
  fulfillment_cost numeric,
  payment_fee_pct numeric,
  payment_fee_fixed numeric,
  packaging_cost numeric,
  discount_pct numeric,
  other_variable_cost numeric,
  ad_cost_per_order numeric,
  currency text NOT NULL DEFAULT 'USD',
  note text,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id)
);

CREATE TABLE IF NOT EXISTS public.product_cost_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  changed_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('created','updated')),
  changes jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.opportunity_scans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  run_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  opportunity_count integer NOT NULL DEFAULT 0,
  critical_count integer NOT NULL DEFAULT 0,
  high_count integer NOT NULL DEFAULT 0,
  medium_count integer NOT NULL DEFAULT 0,
  low_count integer NOT NULL DEFAULT 0,
  affected_products integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  scan_id uuid NOT NULL REFERENCES public.opportunity_scans(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL,
  evidence jsonb NOT NULL DEFAULT '[]',
  priority text NOT NULL CHECK (priority IN ('critical','high','medium','low')),
  priority_reason text NOT NULL,
  confidence text NOT NULL CHECK (confidence IN ('high','medium','low')),
  recommended_action text NOT NULL,
  estimated_effort text,
  related_engine text NOT NULL,
  source_type text NOT NULL,
  dedupe_key text NOT NULL,
  product_ids text[] NOT NULL DEFAULT '{}',
  affected_count integer NOT NULL DEFAULT 0,
  financial_estimate jsonb,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','completed','dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (scan_id, dedupe_key)
);

CREATE TABLE IF NOT EXISTS public.opportunity_status_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  opportunity_id uuid NOT NULL REFERENCES public.opportunities(id) ON DELETE CASCADE,
  actor uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  from_status text NOT NULL,
  to_status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ad_scenarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  scenario_kind text NOT NULL DEFAULT 'custom' CHECK (scenario_kind IN ('conservative','current','optimistic','custom')),
  product_scope jsonb NOT NULL DEFAULT '{}',
  inputs jsonb NOT NULL DEFAULT '{}',
  results jsonb NOT NULL DEFAULT '{}',
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_product_costs_ws ON public.product_costs(workspace_id);
CREATE INDEX IF NOT EXISTS idx_product_costs_product ON public.product_costs(product_id);
CREATE INDEX IF NOT EXISTS idx_cost_history_ws ON public.product_cost_history(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cost_history_product ON public.product_cost_history(product_id);
CREATE INDEX IF NOT EXISTS idx_opportunity_scans_ws ON public.opportunity_scans(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_opportunities_ws ON public.opportunities(workspace_id, scan_id);
CREATE INDEX IF NOT EXISTS idx_opportunities_status ON public.opportunities(workspace_id, status);
CREATE INDEX IF NOT EXISTS idx_opportunity_status_events ON public.opportunity_status_events(opportunity_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ad_scenarios_ws ON public.ad_scenarios(workspace_id, created_at DESC);

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
ALTER TABLE public.product_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_cost_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.opportunity_scans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.opportunity_status_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_scenarios ENABLE ROW LEVEL SECURITY;

-- product_costs
DROP POLICY IF EXISTS "Members read product costs" ON public.product_costs;
CREATE POLICY "Members read product costs" ON public.product_costs
FOR SELECT TO authenticated USING (is_ws_member(workspace_id));

DROP POLICY IF EXISTS "Writers insert product costs" ON public.product_costs;
CREATE POLICY "Writers insert product costs" ON public.product_costs
FOR INSERT TO authenticated
WITH CHECK (is_ws_member(workspace_id) AND has_write_role(workspace_id));

DROP POLICY IF EXISTS "Writers update product costs" ON public.product_costs;
CREATE POLICY "Writers update product costs" ON public.product_costs
FOR UPDATE TO authenticated
USING (is_ws_member(workspace_id) AND has_write_role(workspace_id))
WITH CHECK (is_ws_member(workspace_id) AND has_write_role(workspace_id));

DROP POLICY IF EXISTS "Writers delete product costs" ON public.product_costs;
CREATE POLICY "Writers delete product costs" ON public.product_costs
FOR DELETE TO authenticated
USING (is_ws_member(workspace_id) AND has_write_role(workspace_id));

-- product_cost_history: members read; writers insert
DROP POLICY IF EXISTS "Members read cost history" ON public.product_cost_history;
CREATE POLICY "Members read cost history" ON public.product_cost_history
FOR SELECT TO authenticated USING (is_ws_member(workspace_id));

DROP POLICY IF EXISTS "Writers insert cost history" ON public.product_cost_history;
CREATE POLICY "Writers insert cost history" ON public.product_cost_history
FOR INSERT TO authenticated
WITH CHECK (is_ws_member(workspace_id) AND has_write_role(workspace_id));

-- opportunity_scans
DROP POLICY IF EXISTS "Members read opportunity scans" ON public.opportunity_scans;
CREATE POLICY "Members read opportunity scans" ON public.opportunity_scans
FOR SELECT TO authenticated USING (is_ws_member(workspace_id));

DROP POLICY IF EXISTS "Writers insert opportunity scans" ON public.opportunity_scans;
CREATE POLICY "Writers insert opportunity scans" ON public.opportunity_scans
FOR INSERT TO authenticated
WITH CHECK (is_ws_member(workspace_id) AND has_write_role(workspace_id));

-- opportunities
DROP POLICY IF EXISTS "Members read opportunities" ON public.opportunities;
CREATE POLICY "Members read opportunities" ON public.opportunities
FOR SELECT TO authenticated USING (is_ws_member(workspace_id));

DROP POLICY IF EXISTS "Writers insert opportunities" ON public.opportunities;
CREATE POLICY "Writers insert opportunities" ON public.opportunities
FOR INSERT TO authenticated
WITH CHECK (is_ws_member(workspace_id) AND has_write_role(workspace_id));

DROP POLICY IF EXISTS "Writers update opportunities" ON public.opportunities;
CREATE POLICY "Writers update opportunities" ON public.opportunities
FOR UPDATE TO authenticated
USING (is_ws_member(workspace_id) AND has_write_role(workspace_id))
WITH CHECK (is_ws_member(workspace_id) AND has_write_role(workspace_id));

-- opportunity_status_events: members read; writers insert
DROP POLICY IF EXISTS "Members read opportunity status events" ON public.opportunity_status_events;
CREATE POLICY "Members read opportunity status events" ON public.opportunity_status_events
FOR SELECT TO authenticated USING (is_ws_member(workspace_id));

DROP POLICY IF EXISTS "Writers insert opportunity status events" ON public.opportunity_status_events;
CREATE POLICY "Writers insert opportunity status events" ON public.opportunity_status_events
FOR INSERT TO authenticated
WITH CHECK (is_ws_member(workspace_id) AND has_write_role(workspace_id));

-- ad_scenarios
DROP POLICY IF EXISTS "Members read ad scenarios" ON public.ad_scenarios;
CREATE POLICY "Members read ad scenarios" ON public.ad_scenarios
FOR SELECT TO authenticated USING (is_ws_member(workspace_id));

DROP POLICY IF EXISTS "Writers insert ad scenarios" ON public.ad_scenarios;
CREATE POLICY "Writers insert ad scenarios" ON public.ad_scenarios
FOR INSERT TO authenticated
WITH CHECK (is_ws_member(workspace_id) AND has_write_role(workspace_id));

DROP POLICY IF EXISTS "Writers update ad scenarios" ON public.ad_scenarios;
CREATE POLICY "Writers update ad scenarios" ON public.ad_scenarios
FOR UPDATE TO authenticated
USING (is_ws_member(workspace_id) AND has_write_role(workspace_id))
WITH CHECK (is_ws_member(workspace_id) AND has_write_role(workspace_id));

DROP POLICY IF EXISTS "Writers delete ad scenarios" ON public.ad_scenarios;
CREATE POLICY "Writers delete ad scenarios" ON public.ad_scenarios
FOR DELETE TO authenticated
USING (is_ws_member(workspace_id) AND has_write_role(workspace_id));

-- ---------------------------------------------------------------------
-- Grants (authenticated only)
-- ---------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_costs TO authenticated;
GRANT SELECT, INSERT ON public.product_cost_history TO authenticated;
GRANT SELECT, INSERT ON public.opportunity_scans TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.opportunities TO authenticated;
GRANT SELECT, INSERT ON public.opportunity_status_events TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ad_scenarios TO authenticated;
