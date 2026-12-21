table (Phase 3 – Universal Import Centre)
-- This migration is intentionally additive and does NOT destroy existing data.
-- It is provided as a schema skeleton; do NOT run it against production until
-- a separate staging validation step has been completed.

-- 1. Create the table
CREATE TABLE IF NOT EXISTS public.import_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  filename text NOT NULL,
  file_type text NOT NULL CHECK (file_type IN ('csv', 'xlsx', 'xls', 'pdf')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed', 'partial')),
  total_rows integer NOT NULL DEFAULT 0,
  imported_rows integer NOT NULL DEFAULT 0,
  updated_rows integer NOT NULL DEFAULT 0,
  skipped_rows integer NOT NULL DEFAULT 0,
  failed_rows integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Enable RLS (the app only ever inserts/reads via authenticated users)
ALTER TABLE public.import_history ENABLE ROW LEVEL SECURITY;

-- 3. Policies – authenticated users can read their own organization’s imports
CREATE POLICY "Users can view own organization's imports"
ON public.import_history FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.organization_members om
    WHERE om.organization_id = import_history.organization_id
      AND om.user_id = auth.uid()
  )
);

-- 4. Only authenticated users may insert (the app creates rows on behalf of a signed‑in user)
CREATE POLICY "Users can insert import history"
ON public.import_history FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = (SELECT owner_id FROM public.organizations WHERE id = organization_id));

-- 5. Updates are restricted to the organization owner (or an admin with write role)
CREATE POLICY "Owners can update import history"
ON public.import_history FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.organizations o
    WHERE o.id = import_history.organization_id AND o.owner_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.organizations o
    WHERE o.id = import_history.organization_id AND o.owner_id = auth.uid()
  )
);

-- 6. A helpful view that only shows completed imports (for the UI)
CREATE OR REPLACE VIEW public.import_history_active AS
SELECT id, organization_id, workspace_id, filename, file_type, status,
       total_rows, imported_rows, updated_rows, skipped_rows, failed_rows, created_at
FROM public.import_history
WHERE status = 'completed';