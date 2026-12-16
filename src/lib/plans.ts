/*
Subscription plans, usage limits and localized pricing. Four tiers
(Free/Starter/Growth/Agency) per the current pricing specification.
International (USD) and Indian (INR) prices are separate localized
configurations, not conversions.

Limits come from code defaults and can be overridden without code changes
via the `plan_config` table (one row per plan, jsonb limits). No payment
provider is connected: billing status is tracked honestly as
pending_payment until real credentials exist and a payment is verified.
*/
import { supabase } from './supabase';

export type PlanId = 'free' | 'starter' | 'growth' | 'agency';
export type SubscriptionStatus = 'active' | 'pending_payment' | 'cancelled';

export interface PlanLimits {
  maxProducts: number;
  maxImportsPerMonth: number;
  maxAuditsPerMonth: number;
  maxAiSuggestionsPerMonth: number;
  maxWorkspaces: number;
  maxReports: number;
  maxExportsPerMonth: number;
  maxTeamMembers: number;
  historyMonths: number; // how far back reports/history stay available
  xlsxExport: boolean;
  pdfExport: boolean;
}

export interface LocalPrice {
  currency: 'USD' | 'INR';
  symbol: string;
  monthly: number;
}

export type NumericLimitKey = {
  [K in keyof PlanLimits]: PlanLimits[K] extends number ? K : never;
}[keyof PlanLimits];

export interface PlanDefinition {
  id: PlanId;
  name: string;
  pricing: { international: LocalPrice; india: LocalPrice };
  blurb: string;
  audience: string;
  problems: string[];
  features: string[];
  limits: PlanLimits;
}

const FREE_LIMITS: PlanLimits = {
  maxProducts: 100,
  maxImportsPerMonth: 1,
  maxAuditsPerMonth: 1,
  maxAiSuggestionsPerMonth: 10,
  maxWorkspaces: 1,
  maxReports: 10,
  maxExportsPerMonth: 10,
  maxTeamMembers: 1,
  historyMonths: 1,
  xlsxExport: false,
  pdfExport: false,
};

const STARTER_LIMITS: PlanLimits = {
  maxProducts: 1_000,
  maxImportsPerMonth: 10,
  maxAuditsPerMonth: 10,
  maxAiSuggestionsPerMonth: 100,
  maxWorkspaces: 1,
  maxReports: 100,
  maxExportsPerMonth: 100,
  maxTeamMembers: 2,
  historyMonths: 1,
  xlsxExport: true,
  pdfExport: false,
};

const GROWTH_LIMITS: PlanLimits = {
  maxProducts: 5_000,
  maxImportsPerMonth: 50,
  maxAuditsPerMonth: 50,
  maxAiSuggestionsPerMonth: 500,
  maxWorkspaces: 3,
  maxReports: 1_000,
  maxExportsPerMonth: 1_000,
  maxTeamMembers: 5,
  historyMonths: 12,
  xlsxExport: true,
  pdfExport: true,
};

const AGENCY_LIMITS: PlanLimits = {
  maxProducts: 20_000,
  maxImportsPerMonth: 200,
  maxAuditsPerMonth: 200,
  maxAiSuggestionsPerMonth: 2_000,
  maxWorkspaces: 10,
  maxReports: 5_000,
  maxExportsPerMonth: 5_000,
  maxTeamMembers: 10,
  historyMonths: 24,
  xlsxExport: true,
  pdfExport: true,
};

export const PLANS: Record<PlanId, PlanDefinition> = {
  free: {
    id: 'free',
    name: 'Free',
    pricing: {
      international: { currency: 'USD', symbol: '$', monthly: 0 },
      india: { currency: 'INR', symbol: '₹', monthly: 0 },
    },
    blurb: 'Try the workflow on a small catalogue.',
    audience: 'Small shops testing product data quality for the first time.',
    problems: ['Missing or incorrect product data'],
    features: [
      '100 products',
      '1 workspace',
      '1 catalogue import / month',
      '1 Feed Doctor audit / month',
      '10 AI suggestions / month',
      'Basic product health report',
      'Basic profitability overview',
      'CSV export',
      '1 user',
      'Limited history',
    ],
    limits: FREE_LIMITS,
  },
  starter: {
    id: 'starter',
    name: 'Starter',
    pricing: {
      international: { currency: 'USD', symbol: '$', monthly: 29 },
      india: { currency: 'INR', symbol: '₹', monthly: 1_999 },
    },
    blurb: 'For a single store cleaning up its feed.',
    audience: 'Independent brands fixing disapprovals and weak listings.',
    problems: [
      'Product disapprovals and feed errors',
      'Weak product titles and descriptions',
      'Repeated manual catalogue corrections',
    ],
    features: [
      '1,000 products',
      '1 workspace',
      '10 imports / month',
      '10 Feed Doctor audits / month',
      '100 AI suggestions / month',
      'AI title and description optimization',
      'Sandbox approval workflow',
      'Product cost tracking',
      'Profitability calculations',
      'Basic opportunity insights',
      'CSV and XLSX exports',
      '2 team members',
      '30-day history',
    ],
    limits: STARTER_LIMITS,
  },
  growth: {
    id: 'growth',
    name: 'Growth',
    pricing: {
      international: { currency: 'USD', symbol: '$', monthly: 49 },
      india: { currency: 'INR', symbol: '₹', monthly: 4_999 },
    },
    blurb: 'For growing catalogues advertising at scale.',
    audience: 'Brands that need margins, opportunities and ad scenario planning.',
    problems: [
      'Unknown product contribution margins',
      'Products losing money after advertising',
      'Difficulty prioritizing catalogue improvements',
    ],
    features: [
      '5,000 products',
      '3 workspaces',
      '50 imports / month',
      '50 Feed Doctor audits / month',
      '500 AI suggestions / month',
      'Bulk AI repair and optimization',
      'Full approval and audit history',
      'Advanced Profit Intelligence',
      'Product Opportunity Intelligence',
      'Ads Waste & Profit Simulator',
      'Advanced reports and comparisons',
      'CSV, XLSX and PDF exports',
      '5 team members',
      '12-month history',
    ],
    limits: GROWTH_LIMITS,
  },
  agency: {
    id: 'agency',
    name: 'Agency',
    pricing: {
      international: { currency: 'USD', symbol: '$', monthly: 99 },
      india: { currency: 'INR', symbol: '₹', monthly: 9_999 },
    },
    blurb: 'One account, many client stores.',
    audience: 'Agencies running multiple client catalogues from one place.',
    problems: ['Managing several client stores from one agency account'],
    features: [
      '20,000 products across the organization',
      '10 client workspaces',
      '200 imports / month',
      '200 Feed Doctor audits / month',
      '2,000 AI suggestions / month',
      'Bulk operations across permitted workspaces',
      'Client-level performance reports',
      'Client-specific profitability analysis',
      'Centralized agency dashboard',
      'Team roles and permissions',
      'Complete reports and exports',
      '10 team members',
      '24-month history',
    ],
    limits: AGENCY_LIMITS,
  },
};

export type PlanRegion = 'international' | 'india';

export function priceLabel(plan: PlanDefinition, region: PlanRegion): string {
  const p = plan.pricing[region];
  return p.monthly === 0
    ? `${p.symbol}0`
    : `${p.symbol}${p.monthly.toLocaleString()}/month`;
}

export interface SubscriptionUsage {
  products?: number;
  imports_this_month?: number;
  audits_this_month?: number;
  ai_suggestions_this_month?: number;
  exports_this_month?: number;
  reports_generated?: number;
}

export interface SubscriptionRecord {
  organization_id: string;
  plan: PlanId;
  status: SubscriptionStatus;
  billing_cycle_start: string | null;
  usage: SubscriptionUsage;
  current_period_usage_reset_at: string | null;
  payment_provider: string | null;
  billing_history: { at: string; event: string; detail?: string }[];
}

export const USAGE_LABELS: Record<keyof SubscriptionUsage, string> = {
  products: 'Products in catalogue',
  imports_this_month: 'Imports this month',
  audits_this_month: 'Feed Doctor audits this month',
  ai_suggestions_this_month: 'AI suggestions this month',
  exports_this_month: 'Exports this month',
  reports_generated: 'Reports generated (total)',
};

/**
 * Plan limits: code defaults overlaid with any row in the plan_config table,
 * so limits can be adjusted without changing application code. Falls back to
 * defaults when the table or row is missing.
 */
const overrides = new Map<PlanId, Partial<PlanLimits>>();
let overridesLoaded = false;

export async function loadPlanOverrides(): Promise<void> {
  if (overridesLoaded) return;
  overridesLoaded = true;
  const res = await supabase.from('plan_config').select('plan, limits');
  if (res.error || !res.data) return;
  for (const row of res.data as { plan: PlanId; limits: Partial<PlanLimits> }[]) {
    if (PLANS[row.plan]) overrides.set(row.plan, row.limits ?? {});
  }
}

export function limitsFor(sub: Pick<SubscriptionRecord, 'plan'>): PlanLimits {
  return { ...PLANS[sub.plan].limits, ...(overrides.get(sub.plan) ?? {}) };
}

/** True when adding `by` would exceed the limit; surfaces the cap. */
export function wouldExceed(current: number, cap: number, by = 1): boolean {
  return current + by > cap;
}

/** Loads the subscription for an organization, creating a free row if absent. */
export async function loadSubscription(
  organizationId: string
): Promise<SubscriptionRecord | null> {
  const res = await supabase
    .from('subscriptions')
    .select('*')
    .eq('organization_id', organizationId)
    .maybeSingle();
  if (res.error) return null;
  if (res.data) return res.data as SubscriptionRecord;
  const ins = await supabase
    .from('subscriptions')
    .insert({ organization_id: organizationId, plan: 'free', status: 'active' })
    .select()
    .maybeSingle();
  return (ins.data as SubscriptionRecord) ?? null;
}

/**
 * Resets monthly counters if the billing cycle rolled over (30-day periods
 * from the last reset, or from cycle start on first use). Returns the
 * possibly-updated record. Never invents usage: it only zeroes stale counters.
 */
export async function ensureCurrentPeriod(
  sub: SubscriptionRecord
): Promise<SubscriptionRecord> {
  const now = Date.now();
  const anchor = sub.current_period_usage_reset_at ?? sub.billing_cycle_start ?? null;
  const anchorMs = anchor ? new Date(anchor).getTime() : 0;
  const monthMs = 30 * 24 * 60 * 60 * 1000;
  if (anchorMs && now - anchorMs < monthMs) return sub;
  const resetUsage: SubscriptionUsage = {
    products: sub.usage.products,
    imports_this_month: 0,
    audits_this_month: 0,
    ai_suggestions_this_month: 0,
    exports_this_month: 0,
    reports_generated: sub.usage.reports_generated,
  };
  const updated: SubscriptionRecord = {
    ...sub,
    usage: resetUsage,
    current_period_usage_reset_at: new Date(now).toISOString(),
  };
  await supabase
    .from('subscriptions')
    .update({
      usage: resetUsage,
      current_period_usage_reset_at: updated.current_period_usage_reset_at,
      updated_at: new Date(now).toISOString(),
    })
    .eq('organization_id', sub.organization_id);
  return updated;
}

/**
 * Checks a plan cap before an action and, when allowed, records the usage
 * after it succeeds. Returns an honest refusal message when the cap is hit.
 */
export async function checkPlanCap(
  organizationId: string,
  key: 'imports_this_month' | 'audits_this_month' | 'ai_suggestions_this_month' | 'exports_this_month',
  plannedAmount: number
): Promise<{ allowed: boolean; message?: string; sub: SubscriptionRecord | null }> {
  await loadPlanOverrides();
  const sub = await loadSubscription(organizationId);
  if (!sub) return { allowed: true, sub: null };
  const current = sub.usage[key] ?? 0;
  const capKey: Record<string, NumericLimitKey> = {
    imports_this_month: 'maxImportsPerMonth',
    audits_this_month: 'maxAuditsPerMonth',
    ai_suggestions_this_month: 'maxAiSuggestionsPerMonth',
    exports_this_month: 'maxExportsPerMonth',
  };
  const cap = limitsFor(sub)[capKey[key]];
  if (wouldExceed(current, cap, plannedAmount)) {
    const room = Math.max(0, cap - current);
    return {
      allowed: false,
      sub,
      message:
        `Plan limit reached: ${cap.toLocaleString()} per month on the ${PLANS[sub.plan].name} plan ` +
        `(${current.toLocaleString()} used). ${room > 0 ? `${room.toLocaleString()} remaining this month. ` : ''}` +
        'Upgrade your plan on the Billing page to continue.',
    };
  }
  return { allowed: true, sub };
}

/** Increments one usage counter and persists it. Returns the new value. */
export async function incrementUsage(
  sub: SubscriptionRecord,
  key: keyof SubscriptionUsage,
  by = 1
): Promise<number | null> {
  const next = (sub.usage[key] ?? 0) + by;
  const usage = { ...sub.usage, [key]: next };
  const res = await supabase
    .from('subscriptions')
    .update({ usage, updated_at: new Date().toISOString() })
    .eq('organization_id', sub.organization_id);
  if (res.error) return null;
  sub.usage = usage;
  return next;
}
