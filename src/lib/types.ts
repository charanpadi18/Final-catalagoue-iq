export type AccountType = 'brand' | 'agency' | 'retailer';

export type OrgRole = 'org_owner' | 'workspace_admin' | 'editor' | 'analyst' | 'viewer';

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  created_at: string;
}

export interface Organization {
  id: string;
  name: string;
  account_type: AccountType;
  owner_id: string;
  website: string | null;
  country: string | null;
  currency: string | null;
  product_category: string | null;
  catalogue_size: string | null;
  uses_google_merchant_center: boolean | null;
  onboarding_completed: boolean;
  created_at: string;
}

export interface Workspace {
  id: string;
  organization_id: string;
  name: string;
  is_demo: boolean;
  created_at: string;
}

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  brand: 'E-commerce brand',
  agency: 'E-commerce agency',
  retailer: 'Multi-store retailer',
};
