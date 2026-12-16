import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CreditCard, Loader2, CircleAlert, CircleCheck, Info } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { supabase } from '@/lib/supabase';
import {
  PLANS,
  USAGE_LABELS,
  limitsFor,
  loadSubscription,
  ensureCurrentPeriod,
  priceLabel,
  type NumericLimitKey,
  type PlanId,
  type PlanRegion,
  type SubscriptionRecord,
  type SubscriptionUsage,
} from '@/lib/plans';

const STATUS_BADGE: Record<SubscriptionRecord['status'], string> = {
  active: 'bg-sage-100 text-sage-800',
  pending_payment: 'bg-amber-100 text-amber-800',
  cancelled: 'bg-coral-100 text-coral-800',
};

const STATUS_LABEL: Record<SubscriptionRecord['status'], string> = {
  active: 'Active (no payment required yet)',
  pending_payment: 'Awaiting payment setup',
  cancelled: 'Cancelled',
};

export default function BillingPage() {
  const { activeOrganization } = useAuth();
  const [sub, setSub] = useState<SubscriptionRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [changing, setChanging] = useState<PlanId | null>(null);
  const [region, setRegion] = useState<PlanRegion>('international');

  const load = useCallback(async () => {
    if (!activeOrganization) return;
    setLoading(true);
    setError(null);
    const s = await loadSubscription(activeOrganization.id);
    if (!s) setError('Could not load your subscription. Please retry shortly.');
    else setSub(await ensureCurrentPeriod(s));
    setLoading(false);
  }, [activeOrganization]);

  useEffect(() => {
    load();
  }, [load]);

  async function changePlan(plan: PlanId) {
    if (!sub) return;
    setChanging(plan);
    setError(null);
    // No payment gateway is connected: a plan switch to a paid tier sets
    // status to pending_payment so the UI never shows paid as verified.
    const status: SubscriptionRecord['status'] = plan === 'free' ? 'active' : 'pending_payment';
    const history = [
      ...(sub.billing_history ?? []),
      { at: new Date().toISOString(), event: `Plan change requested: ${PLANS[plan].name}`, detail: 'No payment provider connected yet.' },
    ];
    const res = await supabase
      .from('subscriptions')
      .update({ plan, status, billing_history: history, updated_at: new Date().toISOString() })
      .eq('organization_id', sub.organization_id);
    if (res.error) setError(res.error.message);
    setChanging(null);
    load();
  }

  async function cancelPlan() {
    if (!sub) return;
    setChanging('free');
    setError(null);
    const history = [
      ...(sub.billing_history ?? []),
      { at: new Date().toISOString(), event: 'Subscription cancellation requested', detail: 'Plan reverted to Free; no charges exist.' },
    ];
    const res = await supabase
      .from('subscriptions')
      .update({ plan: 'free', status: 'cancelled', billing_history: history, updated_at: new Date().toISOString() })
      .eq('organization_id', sub.organization_id);
    if (res.error) setError(res.error.message);
    setChanging(null);
    load();
  }

  if (loading || !activeOrganization) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-warm-400" />
      </div>
    );
  }

  const limits = sub ? limitsFor(sub) : null;

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-2xl font-semibold text-warm-950">Subscription & Billing</h1>
      <p className="mt-1 text-sm text-warm-500">
        Plan and usage for <strong>{activeOrganization.name}</strong>. Plans are owned at the
        organization level, so every workspace shares the same limits.
      </p>

      {!sub?.payment_provider && (
        <div className="mt-4 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <p className="text-amber-900">
            <strong>Payment configuration pending.</strong> No payment provider is connected yet, so
            no charges can be made and paid plans stay in “awaiting payment setup”. The plan
            architecture, limits and usage tracking below are fully working; connecting a payment
            provider is the remaining step.
          </p>
        </div>
      )}

      {error && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-coral-200 bg-coral-50 px-4 py-3 text-sm text-coral-800">
          <CircleAlert className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      {sub && limits && (
        <>
          <div className="card mt-6 p-6">
            <div className="flex flex-wrap items-center gap-3">
              <CreditCard className="h-5 w-5 text-aubergine-600" />
              <h2 className="font-semibold text-warm-900">{PLANS[sub.plan].name}</h2>
              <span className={`badge ${STATUS_BADGE[sub.status]}`}>{STATUS_LABEL[sub.status]}</span>
              <span className="ml-auto text-sm text-warm-500">{priceLabel(PLANS[sub.plan], region)}</span>
            </div>

            <h3 className="mt-5 text-sm font-medium text-warm-900">Usage</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(Object.keys(USAGE_LABELS) as (keyof SubscriptionUsage)[]).map((k) => {
                const used = sub.usage[k] ?? 0;
                const capKey = {
                  products: 'maxProducts',
                  imports_this_month: 'maxImportsPerMonth',
                  audits_this_month: 'maxAuditsPerMonth',
                  ai_suggestions_this_month: 'maxAiSuggestionsPerMonth',
                  exports_this_month: 'maxExportsPerMonth',
                  reports_generated: 'maxReports',
                }[k as string] as NumericLimitKey | undefined;
                const cap = capKey ? limits[capKey] : null;
                const pct = cap ? Math.min(100, Math.round((used / cap) * 100)) : 0;
                const warn = cap !== null && pct >= 80;
                return (
                  <div key={k} className="rounded-xl border border-warm-200 p-4">
                    <p className="text-xs text-warm-500">{USAGE_LABELS[k]}</p>
                    <p className="mt-1 text-lg font-semibold text-warm-900">
                      {used.toLocaleString()}
                      {cap !== null && <span className="text-sm font-normal text-warm-500"> / {cap.toLocaleString()}</span>}
                    </p>
                    {cap !== null && (
                      <div className="mt-2 h-1.5 w-full rounded-full bg-warm-100">
                        <div
                          className={`h-1.5 rounded-full ${warn ? 'bg-amber-500' : 'bg-aubergine-500'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    )}
                    {warn && cap !== null && (
                      <p className="mt-1 text-[11px] text-amber-700">
                        {pct >= 100 ? 'Limit reached — upgrade to continue.' : 'Approaching your plan limit.'}
                      </p>
                    )}
                  </div>
                );
              })}
              <div className="rounded-xl border border-warm-200 p-4">
                <p className="text-xs text-warm-500">Team members</p>
                <p className="mt-1 text-lg font-semibold text-warm-900">
                  — <span className="text-sm font-normal text-warm-500">/ {limits.maxTeamMembers}</span>
                </p>
                <p className="mt-2 text-[11px] text-warm-500">Counts once team management is in use.</p>
              </div>
              <div className="rounded-xl border border-warm-200 p-4">
                <p className="text-xs text-warm-500">Workspaces</p>
                <p className="mt-1 text-lg font-semibold text-warm-900">
                  — <span className="text-sm font-normal text-warm-500">/ {limits.maxWorkspaces}</span>
                </p>
                <p className="mt-2 text-[11px] text-warm-500">Counts all workspaces of the organization.</p>
              </div>
            </div>
          </div>

          <div className="mt-8 flex items-center justify-end gap-2 text-sm">
            <span className="text-warm-500">Prices:</span>
            {(['international', 'india'] as PlanRegion[]).map((r) => (
              <button
                key={r}
                onClick={() => setRegion(r)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  region === r
                    ? 'bg-aubergine-600 text-white'
                    : 'border border-warm-200 bg-white text-warm-600 hover:bg-warm-100'
                }`}
              >
                {r === 'international' ? 'International (USD)' : 'India (INR)'}
              </button>
            ))}
          </div>
          <div className="mt-2 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {(Object.keys(PLANS) as PlanId[]).map((p) => {
              const current = sub.plan === p;
              return (
                <div key={p} className={`card p-6 ${current ? 'ring-2 ring-aubergine-500' : ''}`}>
                  <h3 className="font-semibold text-warm-900">{PLANS[p].name}</h3>
                  <p className="mt-1 text-sm text-warm-500">{PLANS[p].blurb}</p>
                  <p className="mt-3 text-lg font-semibold text-warm-900">{priceLabel(PLANS[p], region)}</p>
                  <ul className="mt-3 space-y-1 text-xs text-warm-600">
                    <li>Up to {PLANS[p].limits.maxProducts.toLocaleString()} products</li>
                    <li>{PLANS[p].limits.maxWorkspaces} workspaces</li>
                    <li>{PLANS[p].limits.maxAiSuggestionsPerMonth.toLocaleString()} AI suggestions / mo</li>
                    <li>{PLANS[p].limits.maxTeamMembers} team members</li>
                  </ul>
                  {current ? (
                    <p className="mt-4 flex items-center gap-1 text-xs font-medium text-sage-700">
                      <CircleCheck className="h-3.5 w-3.5" /> Current plan
                    </p>
                  ) : sub.status === 'cancelled' ? (
                    <button className="btn-secondary mt-4 w-full text-sm" onClick={() => changePlan(p)} disabled={changing !== null}>
                      {changing === p ? 'Saving…' : 'Re-activate'}
                    </button>
                  ) : (
                    <button className="btn-primary mt-4 w-full text-sm" onClick={() => changePlan(p)} disabled={changing !== null}>
                      {changing === p ? 'Saving…' : 'Switch to this plan'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {sub.plan !== 'free' && sub.status !== 'cancelled' && (
            <div className="card mt-6 p-6">
              <h2 className="font-semibold text-warm-900">Cancellation</h2>
              <p className="mt-2 text-sm text-warm-600">
                Since no payment provider is connected, cancelling simply reverts the organization
                to the Free plan. No charges exist or will be made.
              </p>
              <button
                className="btn-secondary mt-4 text-sm text-coral-700"
                onClick={cancelPlan}
                disabled={changing !== null}
              >
                {changing === 'free' ? 'Cancelling…' : 'Cancel subscription'}
              </button>
            </div>
          )}

          {sub.billing_history?.length > 0 && (
            <div className="card mt-6 p-6">
              <h2 className="font-semibold text-warm-900">Billing history</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {sub.billing_history
                  .slice()
                  .reverse()
                  .slice(0, 20)
                  .map((h, i) => (
                    <li key={i} className="text-warm-700">
                      {new Date(h.at).toLocaleString()} · {h.event}
                      {h.detail && <span className="text-warm-500"> — {h.detail}</span>}
                    </li>
                  ))}
              </ul>
              <p className="mt-3 text-xs text-warm-500">
                No invoices exist because no payment provider is connected. Once one is, real
                charge records will appear here.
              </p>
            </div>
          )}

          <p className="mt-6 text-xs text-warm-500">
            Need higher limits for a large agency rollout?{' '}
            <Link to="/pricing" className="font-medium text-aubergine-700 underline">See pricing details</Link>.
          </p>
        </>
      )}
    </div>
  );
}
