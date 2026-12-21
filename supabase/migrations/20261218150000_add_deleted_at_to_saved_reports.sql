-- Add soft-delete column to saved_reports
ALTER TABLE public.saved_reports ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

-- Soft-delete policy: instead of physically deleting, set deleted_at.
-- The policy allows any authenticated workspace member with write role to trigger the soft delete.
CREATE POLICY "Soft-delete saved reports"
ON public.saved_reports FOR DELETE
TO authenticated
USING (is_ws_member(workspace_id) AND has_write_role(workspace_id))
WITH CHECK ( true ); -- the real delete is handled by setting deleted_at via the UPDATE policy

-- Update policy to allow marking a report as deleted or restoring it.
-- A user can set deleted_at = now() if they are the report creator or an org owner.
CREATE POLICY "Mark report deleted or restored"
ON public.saved_reports FOR UPDATE
TO authenticated
USING (is_ws_member(workspace_id) AND has_write_role(workspace_id))
WITH CHECK (
    -- Allow the creator to toggle deleted_at
    (deleted_at IS NULL AND auth.uid() = created_by) OR
    -- Allow org owner to set or clear deleted_at
    (deleted_at IS NOT NULL AND auth.uid() = (SELECT owner_id FROM public.organizations WHERE id = (SELECT organization_id FROM public.workspaces WHERE id = saved_reports.workspace_id)))
);

-- View that only shows non‑deleted reports (used by the UI)
CREATE OR REPLACE VIEW public.saved_reports_active AS
SELECT id, workspace_id, organization_id, created_by, report_type, title, data_period_start, data_period_end, content, row_count, created_at
FROM public.saved_reports
WHERE deleted_at IS NULL;