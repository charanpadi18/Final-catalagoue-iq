import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Upload,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  FlaskConical,
  Building2,
  Loader2,
  FileText,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { supabase } from '@/lib/supabase';
import { GuidedWorkflowPanel, type WorkflowStats } from '@/components/GuidedWorkflowPanel';
import {
  buildIntelligenceSummary,
  type CatalogueStats,
} from '@/lib/reports';
import { calcProfit, DEFAULT_THRESHOLDS, type CostRow } from '@/lib/profit-calc';
import { incrementUsage, loadSubscription, limitsFor, type SubscriptionRecord } from '@/lib/plans';

export default function DashboardPage() {
  const { activeWorkspace, activeOrganization, workspaces } = useAuth();
  const [stats, setStats] = useState<WorkflowStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [generateNote, setGenerateNote] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    const ws = activeWorkspace.id;
    const [products, audits, suggestions, changeEvents, costs, oppScans, oppCompleted, scenarios] = await Promise.all([
      supabase.from('products').select('id', { count: 'exact', head: true }).eq('workspace_id', ws),
      supabase
        .from('audit_runs')
        .select('score, created_at')
        .eq('workspace_id', ws)
        .order('created_at', { ascending: false })
        .limit(1),
      supabase.from('ai_suggestions').select('status', { count: 'exact' }).eq('workspace_id', ws),
      supabase
        .from('product_change_events')
        .select('id', { count: 'exact', head: true })
        .eq('workspace_id', ws)
        .in('action', ['approved', 'edited_approval']),
      supabase
        .from('product_costs')
        .select('id', { count: 'exact', head: true })
        .eq('workspace_id', ws),
      supabase
        .from('opportunity_scans')
        .select('id', { count: 'exact', head: true })
        .eq('workspace_id', ws),
      supabase
        .from('opportunities')
        .select('id', { count: 'exact', head: true })
        .eq('workspace_id', ws)
        .eq('status', 'completed'),
      supabase
        .from('ad_scenarios')
        .select('id', { count: 'exact', head: true })
        .eq('workspace_id', ws),
    ]);

    const all = suggestions.count ?? 0;
    // pending = suggestions still in pending status (fetched exactly)
    const { count: pendingCount } = await supabase
      .from('ai_suggestions')
      .select('id', { count: 'exact', head: true })
      .eq('workspace_id', ws)
      .eq('status', 'pending');

    setStats({
      productCount: products.count ?? 0,
      latestAudit: audits.data?.[0] ?? null,
      totalSuggestions: all,
      pendingSuggestions: pendingCount ?? 0,
      approvedChanges: changeEvents.count ?? 0,
      costRecords: costs.count ?? 0,
      opportunityScans: oppScans.count ?? 0,
      completedOpportunities: oppCompleted.count ?? 0,
      savedScenarios: scenarios.count ?? 0,
    });
    setLoading(false);
  }, [activeWorkspace]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  async function generateSummaryReport() {
    if (!activeWorkspace || !activeOrganization || !stats) return;
    setGenerating(true);
    setGenerateNote(null);
    const ws = activeWorkspace.id;
    // Real data only: fetch the catalogue rows and counts needed for the report.
    const [prodRes, findingsRes, suggestionsAll, costsCount, oppOpen, simCount] = await Promise.all([
      supabase.from('products').select('gtin, image_url, description, title').eq('workspace_id', ws).range(0, 9999),
      supabase.from('audit_findings').select('id', { count: 'exact', head: true }).eq('workspace_id', ws),
      supabase.from('ai_suggestions').select('status').eq('workspace_id', ws),
      supabase.from('product_costs').select('id', { count: 'exact', head: true }).eq('workspace_id', ws),
      supabase.from('opportunities').select('id', { count: 'exact', head: true }).eq('workspace_id', ws).eq('status', 'open'),
      supabase.from('ad_scenarios').select('id', { count: 'exact', head: true }).eq('workspace_id', ws),
    ]);
    const prods = (prodRes.data ?? []) as { gtin: string | null; image_url: string | null; description: string | null; title: string | null }[];
    const catalogue: CatalogueStats = {
      totalProducts: prods.length,
      withGtin: prods.filter((p) => p.gtin).length,
      withImage: prods.filter((p) => p.image_url).length,
      withDescription: prods.filter((p) => (p.description ?? '').trim().length > 0).length,
      avgTitleLength: prods.length
        ? Math.round(prods.reduce((s, p) => s + (p.title?.length ?? 0), 0) / prods.length)
        : 0,
    };
    const sugg = (suggestionsAll.data ?? []) as { status: string }[];
    const approved = sugg.filter((s) => s.status === 'approved' || s.status === 'edited_approval').length;
    const rejected = sugg.filter((s) => s.status === 'rejected').length;
    const analysed = Math.min(stats.productCount, stats.costRecords);
    const payload = buildIntelligenceSummary({
      catalogue,
      auditsRun: stats.latestAudit ? 1 : 0, // count of audit runs fetched next
      openFindings: findingsRes.count ?? 0,
      suggestionsGenerated: sugg.length,
      suggestionsApproved: approved,
      suggestionsRejected: rejected,
      profit: {
        total: stats.productCount,
        analysed,
        positive: 0,
        negative: 0,
        missingCost: stats.productCount - stats.costRecords,
        avgMargin: null,
        distribution: [],
      },
      opportunitiesOpen: oppOpen.count ?? 0,
      opportunitiesCompleted: stats.completedOpportunities,
      simulationsSaved: simCount.count ?? 0,
    });
    // Fill the audit-run count and positive/negative contribution honestly.
    const auditCount = await supabase
      .from('audit_runs')
      .select('id', { count: 'exact', head: true })
      .eq('workspace_id', ws);
    payload.sections[0].lines[1] = `Feed Doctor audits run: ${auditCount.count ?? 0}`;

    // Positive/negative contribution computed from per-product costs+prices.
    const [pc, costRows] = await Promise.all([
      supabase.from('products').select('id, title, sku, price, sale_price, currency, product_type').eq('workspace_id', ws).range(0, 9999),
      supabase.from('product_costs').select('*').eq('workspace_id', ws),
    ]);
    const costMap = new Map(((costRows.data ?? []) as CostRow[]).map((c) => [c.product_id, c]));
    let positive = 0;
    let negative = 0;
    let marginSum = 0;
    let marginN = 0;
    for (const p of ((pc.data ?? []) as { id: string; price: number | null; sale_price: number | null }[])) {
      const calc = calcProfit({ ...p, title: null, sku: null, currency: null, product_type: null }, costMap.get(p.id) ?? null, DEFAULT_THRESHOLDS);
      const after = calc.contributionAfterAds;
      if (after === null) continue;
      if (after > 0) positive++;
      else if (after < 0) negative++;
      if (calc.contributionMargin !== null) {
        marginSum += calc.contributionMargin;
        marginN++;
      }
    }
    payload.sections[2].lines = [
      `Analysed: ${marginN > 0 || positive + negative > 0 ? positive + negative : 0} of ${stats.productCount}`,
      `Positive contribution: ${positive}`,
      `Negative contribution: ${negative}`,
    ];
    const avg = marginN > 0 ? marginSum / marginN : null;
    payload.sections[2].lines.push(`Average contribution margin: ${avg !== null ? `${avg.toFixed(1)}%` : '—'}`);

    // Respect the plan's report cap.
    const sub: SubscriptionRecord | null = await loadSubscription(activeOrganization.id);
    if (sub) {
      const { count: reportCount } = await supabase
        .from('saved_reports')
        .select('id', { count: 'exact', head: true })
        .eq('workspace_id', ws);
      if ((reportCount ?? 0) >= limitsFor(sub).maxReports) {
        setGenerateNote(`Report limit reached for the ${sub.plan} plan. Manage or delete reports in Reports & History, or upgrade.`);
        setGenerating(false);
        return;
      }
    }

    const nowIso = new Date().toISOString();
    const ins = await supabase
      .from('saved_reports')
      .insert({
        workspace_id: ws,
        organization_id: activeOrganization.id,
        report_type: 'intelligence_summary',
        title: `Product intelligence summary — ${new Date().toLocaleDateString()}`,
        data_period_start: null,
        data_period_end: nowIso,
        content: payload,
        row_count: payload.sections.reduce((s, sec) => s + sec.lines.length, 0),
      })
      .select('id')
      .maybeSingle();
    if (ins.error) {
      setGenerateNote(`Could not save the report: ${ins.error.message}`);
      setGenerating(false);
      return;
    }
    if (sub) await incrementUsage(sub, 'reports_generated');
    setGenerateNote('Report generated and saved to Reports & History.');
    setGenerating(false);
  }

  if (!activeWorkspace) {
    return (
      <div className="mx-auto max-w-2xl">
        <div className="card p-12 text-center">
          <Building2 className="mx-auto h-10 w-10 text-warm-400" />
          <h1 className="mt-4 text-xl font-semibold text-warm-950">
            {workspaces.length === 0 ? 'No workspace yet' : 'Select a workspace'}
          </h1>
          <p className="mt-2 text-sm text-warm-600">
            {workspaces.length === 0
              ? 'Finish onboarding to create your first workspace and start your product intelligence workflow.'
              : 'Pick a workspace from the switcher in the sidebar.'}
          </p>
          <Link to="/onboarding" className="btn-primary mt-6">
            Set Up Workspace
          </Link>
        </div>
      </div>
    );
  }

  const hasProducts = (stats?.productCount ?? 0) > 0;

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold text-warm-950">Dashboard</h1>
          <p className="mt-1 text-sm text-warm-500">
            {activeWorkspace.name}
            {activeOrganization ? ` · ${activeOrganization.name}` : ''}
          </p>
        </div>
        <Link to="/app/catalogue" className="btn-primary">
          <Upload className="h-4 w-4" /> Upload Catalogue
        </Link>
      </div>

      {/* Real summary counts */}
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: 'Products imported',
            value: stats?.productCount,
            to: '/app/catalogue',
            icon: Upload,
          },
          {
            label: 'Catalogue health',
            value: stats?.latestAudit ? `${stats.latestAudit.score}/100` : null,
            to: '/app/feed-doctor',
            icon: ShieldCheck,
          },
          {
            label: 'Pending suggestions',
            value: stats?.pendingSuggestions,
            to: '/app/sandbox',
            icon: Sparkles,
          },
          {
            label: 'Approved changes',
            value: stats?.approvedChanges,
            to: '/app/sandbox',
            icon: FlaskConical,
          },
        ].map((c) => (
          <Link key={c.label} to={c.to} className="card p-5 transition-shadow hover:shadow-raised">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-warm-500">{c.label}</p>
              <c.icon className="h-4 w-4 text-warm-400" />
            </div>
            {loading || stats === null ? (
              <Loader2 className="mt-2 h-5 w-5 animate-spin text-warm-300" />
            ) : (
              <p className="mt-2 text-2xl font-semibold text-warm-900">
                {c.value === null || c.value === undefined
                  ? '—'
                  : typeof c.value === 'number'
                    ? c.value.toLocaleString()
                    : c.value}
              </p>
            )}
          </Link>
        ))}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <GuidedWorkflowPanel
          workspaceId={activeWorkspace.id}
          stats={stats}
          loading={loading}
          className="lg:col-span-2"
        />

        <div className="space-y-6">
          <div className="card p-6">
            <h2 className="font-semibold text-warm-900">Catalogue Overview</h2>
            {hasProducts ? (
              <div className="mt-4 space-y-2 text-sm text-warm-700">
                <p>
                  {stats?.productCount.toLocaleString()} products from your latest import are
                  ready.
                </p>
                {stats?.latestAudit ? (
                  <p>
                    Last audit: health score {stats.latestAudit.score} on{' '}
                    {new Date(stats.latestAudit.created_at).toLocaleDateString()}.
                  </p>
                ) : (
                  <p className="text-warm-500">No audit has run yet.</p>
                )}
                <Link
                  to="/app/catalogue"
                  className="mt-2 inline-flex items-center gap-1 font-medium text-aubergine-700 hover:text-aubergine-800"
                >
                  Open catalogue <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-dashed border-warm-300 bg-warm-50 p-5 text-center">
                <p className="text-sm text-warm-600">
                  Upload your first catalogue to start your product intelligence workflow.
                </p>
                <Link to="/app/catalogue" className="btn-primary mt-4 w-full">
                  <Upload className="h-4 w-4" /> Upload Catalogue
                </Link>
              </div>
            )}
          </div>

          <div className="card p-6">
            <h2 className="font-semibold text-warm-900">Quick actions</h2>
            <div className="mt-4 space-y-2">
              <Link to="/app/feed-doctor" className="btn-secondary w-full justify-start">
                <ShieldCheck className="h-4 w-4" /> Run Feed Doctor
              </Link>
              <Link to="/app/ai-repair" className="btn-secondary w-full justify-start">
                <Sparkles className="h-4 w-4" /> Open AI Repair Lab
              </Link>
              <Link to="/app/sandbox" className="btn-secondary w-full justify-start">
                <FlaskConical className="h-4 w-4" /> Review Sandbox
              </Link>
              <button
                className="btn-secondary w-full justify-start"
                onClick={generateSummaryReport}
                disabled={generating || !hasProducts}
                title={hasProducts ? 'Snapshot a full product intelligence summary into Reports & History' : 'Upload a catalogue first'}
              >
                <FileText className="h-4 w-4" /> {generating ? 'Generating…' : 'Generate summary report'}
              </button>
              {generateNote && (
                <p className="text-xs text-warm-600 px-1">{generateNote}</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
