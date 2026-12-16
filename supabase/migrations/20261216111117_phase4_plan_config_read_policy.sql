/*
# Add read policy for plan_config

1. Purpose
- The plan_config table (plan limit overrides) was created with RLS enabled
  and a SELECT grant but no policy, so reads returned zero rows. This adds
  a read-only policy for signed-in users so the application can load limit
  overrides. Writes remain possible only for the operator (no INSERT/UPDATE/
  DELETE policy exists and none is granted to anon/authenticated), keeping
  limit changes a server-side administrative action.

2. Modified Tables
- `plan_config`: new SELECT policy for authenticated (all rows; the table
  contains only non-sensitive limit configuration).

3. Security
- Read: any authenticated user, all rows (non-sensitive configuration).
- Write: none for anon/authenticated; operators use service_role.
- Idempotent: DROP POLICY IF EXISTS first.
*/

DROP POLICY IF EXISTS "Authenticated can read plan config" ON public.plan_config;

CREATE POLICY "Authenticated can read plan config"
ON public.plan_config
FOR SELECT
TO authenticated
USING (true);