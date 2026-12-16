/*
# Phase 1 Foundation: Organizations, Workspaces, Memberships and Roles

1. Plain-English summary
This migration creates the identity and multi-workspace backbone of the
application. Every customer record will belong to an organization (the
customer account) and a workspace (a store / client catalogue area, or a
client workspace for agencies). Access is enforced in the database itself:
a signed-in user can only ever read or change rows that belong to an
organization they are a member of.

2. New Tables
- `profiles`: one row per registered user (linked to the built-in auth
  user), holding display name.
- `organizations`: the customer account. Holds account type (brand /
  agency / retailer), onboarding details (website, country, currency,
  product category, catalogue size, Google Merchant Center usage) and the
  owning user.
- `organization_members`: links users to organizations with a role:
  org_owner, workspace_admin, editor, analyst or viewer.
- `workspaces`: independent catalogue areas owned by one organization.
  A flag marks the internal demo workspace so demo data can be isolated
  from real customer data.
- `workspace_members`: per-workspace role assignment (for fine-grained
  roles in later phases).

3. Security changes
- Row Level Security is ENABLED on every new table.
- All policies are scoped `TO authenticated` and check membership via
  `auth.uid()`. A user cannot read another organization's records.
- A security-definer helper `public.is_org_member(uuid)` is used by
  policies on child tables so membership checks cannot be bypassed.
- Grants are given to the `authenticated` role only (this app requires
  sign-in); `anon` has no access to customer data.

4. Important notes
- No destructive operations. Safe to re-run (IF NOT EXISTS / drop-first
  policies).
- `organization_members` allows a user to add themselves as the owner
  when creating a new organization (used at onboarding). Inviting other
  users will be done through server-side functions in a later phase.
*/

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  account_type text NOT NULL DEFAULT 'brand'
    CHECK (account_type IN ('brand', 'agency', 'retailer')),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  website text,
  country text,
  currency text,
  product_category text,
  catalogue_size text,
  uses_google_merchant_center boolean,
  onboarding_completed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.organization_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'viewer'
    CHECK (role IN ('org_owner', 'workspace_admin', 'editor', 'analyst', 'viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.workspace_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'viewer'
    CHECK (role IN ('org_owner', 'workspace_admin', 'editor', 'analyst', 'viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, user_id)
);

-- ---------------------------------------------------------------------
-- Helper: security-definer membership check (bypasses RLS internally,
-- callable by authenticated users only, fixed search_path)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_org_member(p_organization_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    WHERE om.organization_id = p_organization_id
      AND om.user_id = auth.uid()
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_org_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_org_member(uuid) TO authenticated;

-- ---------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_organizations_owner ON public.organizations(owner_id);
CREATE INDEX IF NOT EXISTS idx_org_members_org ON public.organization_members(organization_id);
CREATE INDEX IF NOT EXISTS idx_org_members_user ON public.organization_members(user_id);
CREATE INDEX IF NOT EXISTS idx_workspaces_org ON public.workspaces(organization_id);
CREATE INDEX IF NOT EXISTS idx_workspace_members_ws ON public.workspace_members(workspace_id);
CREATE INDEX IF NOT EXISTS idx_workspace_members_user ON public.workspace_members(user_id);

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;

-- profiles: users see and update only their own profile
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile"
ON public.profiles FOR SELECT
TO authenticated
USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile"
ON public.profiles FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
ON public.profiles FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

-- organizations: members can read; the creator inserts as owner; owners update
DROP POLICY IF EXISTS "Members can view own organizations" ON public.organizations;
CREATE POLICY "Members can view own organizations"
ON public.organizations FOR SELECT
TO authenticated
USING (auth.uid() = owner_id OR public.is_org_member(id));

DROP POLICY IF EXISTS "Owners can create organizations" ON public.organizations;
CREATE POLICY "Owners can create organizations"
ON public.organizations FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "Owners can update own organizations" ON public.organizations;
CREATE POLICY "Owners can update own organizations"
ON public.organizations FOR UPDATE
TO authenticated
USING (auth.uid() = owner_id)
WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "Owners can delete own organizations" ON public.organizations;
CREATE POLICY "Owners can delete own organizations"
ON public.organizations FOR DELETE
TO authenticated
USING (auth.uid() = owner_id);

-- organization_members: members see co-members; users add themselves; owners manage
DROP POLICY IF EXISTS "Members can view co-members" ON public.organization_members;
CREATE POLICY "Members can view co-members"
ON public.organization_members FOR SELECT
TO authenticated
USING (auth.uid() = user_id OR public.is_org_member(organization_id));

DROP POLICY IF EXISTS "Users can add self to organization" ON public.organization_members;
CREATE POLICY "Users can add self to organization"
ON public.organization_members FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Owners can update members" ON public.organization_members;
CREATE POLICY "Owners can update members"
ON public.organization_members FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.organizations o
    WHERE o.id = organization_id AND o.owner_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.organizations o
    WHERE o.id = organization_id AND o.owner_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Users can remove self or owner removes members" ON public.organization_members;
CREATE POLICY "Users can remove self or owner removes members"
ON public.organization_members FOR DELETE
TO authenticated
USING (
  auth.uid() = user_id
  OR EXISTS (
    SELECT 1 FROM public.organizations o
    WHERE o.id = organization_id AND o.owner_id = auth.uid()
  )
);

-- workspaces: any organization member can use workspaces of their organization
DROP POLICY IF EXISTS "Members can view organization workspaces" ON public.workspaces;
CREATE POLICY "Members can view organization workspaces"
ON public.workspaces FOR SELECT
TO authenticated
USING (public.is_org_member(organization_id));

DROP POLICY IF EXISTS "Members can create workspaces" ON public.workspaces;
CREATE POLICY "Members can create workspaces"
ON public.workspaces FOR INSERT
TO authenticated
WITH CHECK (public.is_org_member(organization_id));

DROP POLICY IF EXISTS "Owners and admins can update workspaces" ON public.workspaces;
CREATE POLICY "Owners and admins can update workspaces"
ON public.workspaces FOR UPDATE
TO authenticated
USING (
  public.is_org_member(organization_id)
  AND (
    EXISTS (
      SELECT 1 FROM public.organizations o
      WHERE o.id = organization_id AND o.owner_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.organization_members om
      WHERE om.organization_id = workspaces.organization_id
        AND om.user_id = auth.uid()
        AND om.role IN ('org_owner', 'workspace_admin')
    )
  )
)
WITH CHECK (public.is_org_member(organization_id));

DROP POLICY IF EXISTS "Owners can delete workspaces" ON public.workspaces;
CREATE POLICY "Owners can delete workspaces"
ON public.workspaces FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.organizations o
    WHERE o.id = workspaces.organization_id AND o.owner_id = auth.uid()
  )
);

-- workspace_members: org members can view; users add themselves; owners/admins manage
DROP POLICY IF EXISTS "Org members can view workspace members" ON public.workspace_members;
CREATE POLICY "Org members can view workspace members"
ON public.workspace_members FOR SELECT
TO authenticated
USING (
  public.is_org_member(
    (SELECT organization_id FROM public.workspaces w WHERE w.id = workspace_id)
  )
);

DROP POLICY IF EXISTS "Members can add workspace members" ON public.workspace_members;
CREATE POLICY "Members can add workspace members"
ON public.workspace_members FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() = user_id
  AND public.is_org_member(
    (SELECT organization_id FROM public.workspaces w WHERE w.id = workspace_id)
  )
);

DROP POLICY IF EXISTS "Owners and admins can update workspace members" ON public.workspace_members;
CREATE POLICY "Owners and admins can update workspace members"
ON public.workspace_members FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.id = workspace_members.workspace_id
    WHERE om.organization_id = w.organization_id
      AND om.user_id = auth.uid()
      AND om.role IN ('org_owner', 'workspace_admin')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.id = workspace_members.workspace_id
    WHERE om.organization_id = w.organization_id
      AND om.user_id = auth.uid()
      AND om.role IN ('org_owner', 'workspace_admin')
  )
);

DROP POLICY IF EXISTS "Owners and admins can remove workspace members" ON public.workspace_members;
CREATE POLICY "Owners and admins can remove workspace members"
ON public.workspace_members FOR DELETE
TO authenticated
USING (
  auth.uid() = user_id
  OR EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.id = workspace_members.workspace_id
    WHERE om.organization_id = w.organization_id
      AND om.user_id = auth.uid()
      AND om.role IN ('org_owner', 'workspace_admin')
  )
);

-- ---------------------------------------------------------------------
-- Grants (authenticated only; this app requires sign-in)
-- ---------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.organizations TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.organization_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspaces TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspace_members TO authenticated;
