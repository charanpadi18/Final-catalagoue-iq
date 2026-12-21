- Ensure the usage column stays a JSON object and only workspace members with write role can modify it.
DROP POLICY IF EXISTS "Writers update subscription usage" ON public.subscriptions;
CREATE POLICY "Writers update subscription usage"
ON public.subscriptions FOR UPDATE
TO authenticated
USING (is_org_member(organization_id) AND has_write_role(
    (SELECT w.id FROM public.workspaces w WHERE w.organization_id = subscriptions.organization_id LIMIT 1)
))
WITH CHECK ( is_org_member(organization_id) AND (SELECT jsonb_typeof(NEW.usage) = 'object') );

-- Org owners are the only ones who may change the plan or status of the organization's subscription.
DROP POLICY IF EXISTS "Org owners can update plan/status" ON public.subscriptions;
CREATE POLICY "Org owners can update plan/status"
ON public.subscriptions FOR UPDATE
TO authenticated
USING ( auth.uid() = (SELECT owner_id FROM public.organizations WHERE id = subscriptions.organization_id) )
WITH CHECK ( auth.uid() = (SELECT owner_id FROM public.organizations WHERE id = 