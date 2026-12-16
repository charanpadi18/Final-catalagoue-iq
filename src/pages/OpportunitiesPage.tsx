import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Target,
  Play,
  Loader2,
  CircleAlert,
  CircleCheck,
  Download,
  ChevronDown,
  Info,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { supabase } from '@/lib/supabase';
import { downloadCsv, toCsv, type ExportRow } from '@/lib/export';
import {
  detectOpportunities,
  type DetectedOpportunity,
  type Priority,
} from '@/lib/opportunities';
import {
  calcProfit,
  type CostRow,
  type ProductForProfit,
  type ProfitCalc,
  type ProfitClass,
} from '@/lib/profit-calc';

interface OpportunityRow extends DetectedOpportunity {
  id: string;
  status: string;
  created_at: string;
  product_ids: string[];
}

const PRIORITY_STYLES: Record<Priority, string> = {
  critical: 'bg-coral-100 text-coral-800',
  high: 'bg-amber-100 text-amber-800',
  medium: 'bg-aubergine-100 text-aubergine-800',
  low: 'bg-warm-100 text-warm-600',
};

const STATUS_STYLES: Record<string, string> = {
  open: 'bg-warm-100 text-warm-700',
  in_progress: 'bg-amber-100 text-amber-800',
  completed: 'bg-sage-100 text-sage-800',
  dismissed: 'bg-warm-100 text-warm-400',
};

export default function OpportunitiesPage() {
  const { activeWorkspace, activeOrganization } = useAuth();
  const workspaceId = activeWorkspace?.id;

  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [opportunities, setOpportunities] = useState<OpportunityRow[]>([]);
  const [lastScan, setLastScan] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [statusEvents, setStatusEvents] = useState<{ from_status: string; to_status: string; created_at: string }[]>([]);
  const [noCatalogue, setNoCatalogue] = useState(false);

  const load = useCallback(async () => {
    if (!workspaceId) return;
    setLoading(true);
    const [opsRes, scansRes, prodRes] = await Promise.all([
      supabase
        .from('opportunities')
        .select('*')
        .eq('workspace_id', workspaceId)
        .order('priority', { ascending: true })
        .order('affected_count', { ascending: false })
        .limit(200),
      supabase
        .from('opportunity_scans')
        .select('created_at')
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: false })
        .limit(1),
      supabase
        .from('products')
        .select('id', { count: 'exact', head: true })
        .eq('workspace_id', workspaceId),
    ]);
    setOpportunities((opsRes.data ?? []) as unknown as OpportunityRow[]);
    setLastScan((scansRes.data as { created_at: string }[] | null)?.[0]?.created_at ?? null);
    setNoCatalogue((prodRes.count ?? 0) === 0);
    setLoading(false);
  }, [workspaceId]);

  useEffect(() => {
    load();
  }, [load]);

  async function runScan() {
    if (!workspaceId || !activeOrganization) return;
    setScanning(true);
    setScanError(null);

    const [prodRes, findRes, sugRes, costRes] = await Promise.all([
      supabase
        .from('products')
        .select('id, title, sku, product_type, image_url, price, sale_price')
        .eq('workspace_id', workspaceId)
        .range(0, 4999),
      supabase
        .from('audit_findings')
        .select('product_id, rule_id, severity, field, explanation')
        .eq('workspace_id', workspaceId)
        .limit(20000),
      supabase
        .from('ai_suggestions')
        .select('product_id, status, field')
        .eq('workspace_id', workspaceId)
        .limit(20000),
      supabase
        .from('product_costs')
        .select('product_id, cogs, ad_cost_per_order')
        .eq('workspace_id', workspaceId),
    ]);

    const products = (prodRes.data as (ProductForProfit & { image_url: string | null })[]) ?? [];
    if (products.length === 0) {
      setScanError('No products in this workspace yet — import a catalogue first.');
      setScanning(false);
      return;
    }

    // Profit calculations for profit-linked detection
    const fullCostRes = await supabase
      .from('product_costs')
      .select('*')
      .eq('workspace_id', workspaceId);
    const costRows = (fullCostRes.data ?? []) as unknown as CostRow[];
    const costMap = new Map(costRows.map((c) => [c.product_id, c]));
    const profits = new Map<string, ProfitCalc>();
    const classifications = new Map<ProfitClass | string, string>();
    for (const p of products) {
      const calc = calcProfit(p, costMap.get(p.id) ?? null);
      profits.set(p.id, calc);
      classifications.set(p.id, calc.classification);
    }

    const detected = detectOpportunities({
      products,
      findings: (findRes.data ?? []) as never,
      suggestions: (sugRes.data ?? []) as never,
      costs: costRows,
      profits,
      classifications: classifications as Map<string, ProfitClass>,
    });

    // Persist scan
    const counts = {
      critical: detected.filter((d) => d.priority === 'critical').length,
      high: detected.filter((d) => d.priority === 'high').length,
      medium: detected.filter((d) => d.priority === 'medium').length,
      low: detected.filter((d) => d.priority === 'low').length,
    };
    const affected = new Set(detected.flatMap((d) => d.productIds)).size;

    const { data: scan, error: scanErr } = await supabase
      .from('opportunity_scans')
      .insert({
        workspace_id: workspaceId,
        organization_id: activeOrganization.id,
        opportunity_count: detected.length,
        critical_count: counts.critical,
        high_count: counts.high,
        medium_count: counts.medium,
        low_count: counts.low,
        affected_products: affected,
      })
      .select()
      .single();
    if (scanErr || !scan) {
      setScanError('Could not save the scan. Please retry.');
      setScanning(false);
      return;
    }

    // Carry over statuses of previous scans by dedupe key
    const { data: previous } = await supabase
      .from('opportunities')
      .select('dedupe_key, status')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(500);
    const prevStatus = new Map(
      ((previous ?? []) as { dedupe_key: string; status: string }[]).map((p) => [p.dedupe_key, p.status])
    );

    const rows = detected.map((d) => ({
      workspace_id: workspaceId,
      organization_id: activeOrganization.id,
      scan_id: scan.id,
      title: d.title,
      description: d.description,
      evidence: d.evidence,
      priority: d.priority,
      priority_reason: d.priorityReason,
      confidence: d.confidence,
      recommended_action: d.recommendedAction,
      estimated_effort: d.estimatedEffort,
      related_engine: d.relatedEngine,
      source_type: d.sourceType,
      dedupe_key: d.dedupeKey,
      product_ids: d.productIds,
      affected_count: d.affectedCount,
      status: prevStatus.get(d.dedupeKey) ?? 'open',
    }));

    if (rows.length > 0) {
      const { error: insErr } = await supabase.from('opportunities').insert(rows);
      if (insErr) {
        setScanError(`Scan completed but some opportunities could not be saved: ${insErr.message}`);
        setScanning(false);
        return;
      }
    }

    await load();
    setScanning(false);
  }

  async function setStatus(op: OpportunityRow, to: string) {
    await supabase
      .from('opportunities')
      .update({ status: to, updated_at: new Date().toISOString() })
      .eq('id', op.id);
    await supabase.from('opportunity_status_events').insert({
      workspace_id: workspaceId!,
      opportunity_id: op.id,
      from_status: op.status,
      to_status: to,
    });
    load();
  }

  async function showHistory(opId: string) {
    if (expanded === opId) {
      setExpanded(null);
      return;
    }
    setExpanded(opId);
    const { data } = await supabase
      .from('opportunity_status_events')
      .select('from_status, to_status, created_at')
      .eq('opportunity_id', opId)
      .order('created_at', { ascending: false })
      .limit(20);
    setStatusEvents((data ?? []) as never);
  }

  function exportReport() {
    const rows: ExportRow[] = opportunities.map((o) => ({
      Title: o.title,
      Priority: o.priority,
      'Priority reason': o.priorityReason,
      Confidence: o.confidence,
      Status: o.status,
      'Affected products': o.affectedCount,
      'Related engine': o.relatedEngine,
      'Recommended action': o.recommendedAction,
      Effort: o.estimatedEffort ?? '',
      Evidence: (o.evidence as string[]).join(' | '),
      Detected: new Date(o.created_at).toLocaleString(),
    }));
    const headers = rows[0] ? Object.keys(rows[0]) : ['No data'];
    downloadCsv('opportunity-report.csv', toCsv(headers, rows.length ? rows : [{ 'No data': '' }]));
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-warm-400" />
      </div>
    );
  }

  if (noCatalogue) {
    return (
      <div className="mx-auto max-w-2xl">
        <div className="card p-12 text-center">
          <Target className="mx-auto h-10 w-10 text-warm-300" />
          <h1 className="mt-4 text-xl font-semibold text-warm-950">No catalogue yet</h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-warm-600">
            The Opportunity Centre finds improvements in your imported products, audit findings
            and cost data. Import a catalogue first.
          </p>
          <Link to="/app/catalogue" className="btn-primary mt-6">Go to Catalogue</Link>
        </div>
      </div>
    );
  }

  const filtered = opportunities.filter(
    (o) =>
      (!statusFilter || o.status === statusFilter) &&
      (!priorityFilter || o.priority === priorityFilter)
  );
  const counts = {
    total: opportunities.length,
    critical: opportunities.filter((o) => o.priority === 'critical').length,
    high: opportunities.filter((o) => o.priority === 'high').length,
    completed: opportunities.filter((o) => o.status === 'completed').length,
    inProgress: opportunities.filter((o) => o.status === 'in_progress').length,
    affected: new Set(opportunities.flatMap((o) => o.product_ids as string[])).size,
  };

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold text-warm-950">Opportunity Centre</h1>
          <p className="mt-1 text-sm text-warm-500">
            Prioritized improvements from your real catalogue, audit, suggestion and cost data.
            {lastScan && ` Last scan: ${new Date(lastScan).toLocaleString()}.`}
          </p>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={exportReport} disabled={opportunities.length === 0}>
            <Download className="h-4 w-4" /> Report
          </button>
          <button className="btn-primary" onClick={runScan} disabled={scanning}>
            {scanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {scanning ? 'Scanning…' : 'Scan for opportunities'}
          </button>
        </div>
      </div>

      {scanError && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-coral-200 bg-coral-50 px-4 py-3 text-sm text-coral-800">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {scanError}
        </div>
      )}

      {opportunities.length === 0 && !scanError && (
        <div className="card mt-8 p-12 text-center">
          <Target className="mx-auto h-10 w-10 text-warm-300" />
          <h2 className="mt-4 text-lg font-semibold text-warm-950">No opportunities recorded yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-warm-600">
            Run your first scan. The Opportunity Centre combines Feed Doctor findings, AI
            suggestion status, and Profit Intelligence cost data to find what is worth fixing
            first. If you later supply real advertising performance data, performance-based
            opportunities are detected too — catalogue data alone is never used to infer them.
          </p>
        </div>
      )}

      {opportunities.length > 0 && (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {[
              ['Total', counts.total],
              ['Critical', counts.critical],
              ['High', counts.high],
              ['Completed', counts.completed],
              ['In progress', counts.inProgress],
              ['Products affected', counts.affected],
            ].map(([label, value]) => (
              <div key={String(label)} className="card p-4">
                <p className="text-xs font-medium text-warm-500">{label}</p>
                <p className="mt-1 text-xl font-semibold text-warm-900">
                  {Number(value).toLocaleString()}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-6 flex gap-3">
            <select className="input max-w-44" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All statuses</option>
              <option value="open">Open</option>
              <option value="in_progress">In progress</option>
              <option value="completed">Completed</option>
              <option value="dismissed">Dismissed</option>
            </select>
            <select className="input max-w-44" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
              <option value="">All priorities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>

          <div className="mt-4 space-y-4">
            {filtered.map((o) => (
              <div key={o.id} className="card p-5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`badge text-[10px] ${PRIORITY_STYLES[o.priority as Priority]}`}>
                        {o.priority}
                      </span>
                      <span className={`badge text-[10px] ${STATUS_STYLES[o.status]}`}>
                        {o.status.replace('_', ' ')}
                      </span>
                      <span className="badge bg-warm-100 text-[10px] text-warm-600">
                        {o.confidence} confidence
                      </span>
                    </div>
                    <h3 className="mt-2 font-medium text-warm-900">{o.title}</h3>
                    <p className="mt-1 text-sm text-warm-600">{o.description}</p>
                  </div>
                  <span className="shrink-0 text-xs text-warm-500">
                    {o.affectedCount} product{o.affectedCount === 1 ? '' : 's'}
                  </span>
                </div>

                <p className="mt-3 rounded-lg bg-warm-50 px-3 py-2 text-xs text-warm-600">
                  <strong>Why this priority:</strong> {o.priorityReason}
                </p>

                {expanded === o.id && (
                  <div className="mt-3 rounded-xl border border-warm-200 p-3 text-xs">
                    <p className="font-medium text-warm-700">Supporting evidence</p>
                    <ul className="mt-1 list-inside list-disc space-y-0.5 text-warm-600">
                      {(o.evidence as string[]).map((e, i) => (
                        <li key={i}>{e}</li>
                      ))}
                    </ul>
                    <p className="mt-2 font-medium text-warm-700">Status history</p>
                    {statusEvents.length === 0 ? (
                      <p className="mt-1 text-warm-500">No status changes recorded.</p>
                    ) : (
                      <ul className="mt-1 space-y-0.5 text-warm-600">
                        {statusEvents.map((ev, i) => (
                          <li key={i}>
                            {new Date(ev.created_at).toLocaleString()}: {ev.from_status.replace('_', ' ')} →{' '}
                            {ev.to_status.replace('_', ' ')}
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="mt-2 font-medium text-warm-700">
                      Related engine: {o.relatedEngine} · Effort: {o.estimatedEffort ?? 'not assessed'}
                    </p>
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button className="btn-secondary text-xs" onClick={() => setExpanded(expanded === o.id ? null : o.id)}>
                    <ChevronDown className="h-3.5 w-3.5" /> Evidence & history
                  </button>
                  {o.status === 'open' && (
                    <button className="btn-secondary text-xs" onClick={() => setStatus(o, 'in_progress')}>
                      Start
                    </button>
                  )}
                  {(o.status === 'open' || o.status === 'in_progress') && (
                    <button className="btn-primary text-xs" onClick={() => setStatus(o, 'completed')}>
                      Mark completed
                    </button>
                  )}
                  {o.status !== 'dismissed' && (
                    <button className="btn-ghost text-xs" onClick={() => setStatus(o, 'dismissed')}>
                      Dismiss
                    </button>
                  )}
                  {o.status !== 'open' && (
                    <button className="btn-ghost text-xs" onClick={() => setStatus(o, 'open')}>
                      Reopen
                    </button>
                  )}
                  <Link to="/app/feed-doctor" className="btn-ghost text-xs text-aubergine-700">
                    View in Feed Doctor
                  </Link>
                </div>
              </div>
            ))}
            {filtered.length === 0 && (
              <div className="card p-8 text-center text-sm text-warm-600">
                No opportunities match the filters.
              </div>
            )}
          </div>

          <div className="mt-6 flex items-start gap-2 rounded-xl border border-warm-200 bg-white px-4 py-3 text-xs text-warm-600">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              Opportunities come from your actual workspace data. Monetary impact estimates only
              appear where real cost and price inputs exist — none are invented. Advertising
              performance-based opportunities are detected only when you supply real performance
              data.
            </p>
          </div>

          <div className="mt-6 flex items-center gap-2 text-sm text-warm-600">
            <CircleCheck className="h-4 w-4 text-sage-600" />
            Ready for the next step? Open the{' '}
            <Link to="/app/simulator" className="font-medium text-aubergine-700 underline">
              Ads Simulator
            </Link>{' '}
            to test advertising assumptions on selected products.
          </div>
        </>
      )}
    </div>
  );
}
