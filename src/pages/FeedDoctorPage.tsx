import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  CircleAlert,
  CircleCheck,
  Info,
  Loader2,
  Play,
  Download,
  History,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { supabase } from '@/lib/supabase';
import { checkPlanCap, incrementUsage } from '@/lib/plans';
import {
  runAudit,
  mostCommonIssues,
  RULE_VERSION,
  type FindingLike,
  type ProductLike,
  type RuleDef,
} from '@/lib/feed-rules';
import { downloadCsv, toCsv } from '@/lib/export';

interface AuditRun {
  id: string;
  score: number;
  product_count: number;
  error_count: number;
  warning_count: number;
  notice_count: number;
  passed_count: number;
  rule_version: string;
  created_at: string;
}

interface FindingRow {
  id: string;
  product_id: string;
  rule_id: string;
  severity: string;
  field: string;
  explanation: string;
  why_it_matters: string;
  suggested_correction: string;
  automatable: boolean;
  rule_version: string;
  resolved: boolean;
}

export default function FeedDoctorPage() {
  const { activeWorkspace, activeOrganization } = useAuth();
  const workspaceId = activeWorkspace?.id;

  const [running, setRunning] = useState(false);
  const [auditCapError, setAuditCapError] = useState<string | null>(null);
  const [latest, setLatest] = useState<AuditRun | null>(null);
  const [runs, setRuns] = useState<AuditRun[]>([]);
  const [findings, setFindings] = useState<FindingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [severityFilter, setSeverityFilter] = useState('');
  const [compare, setCompare] = useState<AuditRun | null>(null);
  const [issueComparison, setIssueComparison] = useState<{
    newCount: number;
    resolvedCount: number;
    recurringCount: number;
  } | null>(null);
  const [emptyCatalogue, setEmptyCatalogue] = useState(false);

  const loadRuns = useCallback(async () => {
    if (!workspaceId) return;
    setLoading(true);
    const { data } = await supabase
      .from('audit_runs')
      .select('id, score, product_count, error_count, warning_count, notice_count, passed_count, rule_version, created_at')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(20);
    setRuns(data ?? []);
    if (data && data[0]) setLatest(data[0]);
    setLoading(false);
  }, [workspaceId]);

  const loadFindings = useCallback(async (auditId: string) => {
    const { data } = await supabase
      .from('audit_findings')
      .select('id, product_id, rule_id, severity, field, explanation, why_it_matters, suggested_correction, automatable, rule_version')
      .eq('audit_id', auditId);
    // resolved = finding whose product no longer triggers the same rule in the current data
    const withResolved = await Promise.all(
      (data ?? []).map(async (f) => {
        return { ...f, resolved: false };
      })
    );
    setFindings(withResolved);
  }, []);

  useEffect(() => {
    if (latest) loadFindings(latest.id);
  }, [latest, loadFindings]);

  useEffect(() => {
    loadRuns();
  }, [loadRuns]);

  async function runNewAudit() {
    if (!workspaceId || !activeOrganization) return;
    setRunning(true);

    // Plan cap: audits per month
    const cap = await checkPlanCap(activeOrganization.id, 'audits_this_month', 1);
    if (!cap.allowed) {
      setAuditCapError(cap.message ?? 'Plan limit reached.');
      setRunning(false);
      return;
    }

    // Load all products for this workspace
    const { data: products, error } = await supabase
      .from('products')
      .select('id, title, description, brand, gtin, mpn, google_product_category, price, sale_price, currency, availability, condition, image_url, product_url')
      .eq('workspace_id', workspaceId)
      .range(0, 4999);

    if (error || !products || products.length === 0) {
      setEmptyCatalogue(true);
      setRunning(false);
      return;
    }
    setEmptyCatalogue(false);

    const result = runAudit(products as ProductLike[]);

    const { data: run, error: runErr } = await supabase
      .from('audit_runs')
      .insert({
        workspace_id: workspaceId,
        organization_id: activeOrganization.id,
        rule_version: RULE_VERSION,
        product_count: products.length,
        score: result.score,
        error_count: result.errorCount,
        warning_count: result.warningCount,
        notice_count: result.noticeCount,
        passed_count: result.passedCount,
      })
      .select()
      .single();

    if (runErr || !run) {
      setRunning(false);
      return;
    }

    if (result.findings.length > 0) {
      const rows = result.findings.map((f: FindingLike) => ({
        audit_id: run.id,
        workspace_id: workspaceId,
        product_id: f.productId,
        rule_id: f.rule.id,
        rule_version: f.rule.version,
        severity: f.rule.severity,
        field: f.rule.field,
        explanation: f.rule.explanation,
        why_it_matters: f.rule.whyItMatters,
        suggested_correction: f.rule.suggestedCorrection,
        automatable: f.rule.automatable,
      }));
      // insert in chunks of 500
      for (let i = 0; i < rows.length; i += 500) {
        await supabase.from('audit_findings').insert(rows.slice(i, i + 500));
      }
    }

    await loadRuns();
    setLatest(run as AuditRun);
    await loadFindings(run.id);
    if (cap.sub) await incrementUsage(cap.sub, 'audits_this_month');
    setRunning(false);
  }

  // Issue-level comparison: classify every (product, rule) pair across the
  // currently viewed audit vs the selected baseline audit.
  async function selectCompare(run: AuditRun) {
    if (compare?.id === run.id || latest?.id === run.id) {
      setCompare(null);
      setIssueComparison(null);
      return;
    }
    setCompare(run);
    setIssueComparison(null);
    if (!latest) return;
    const [current, baseline] = await Promise.all([
      supabase.from('audit_findings').select('product_id, rule_id').eq('audit_id', latest.id).limit(20000),
      supabase.from('audit_findings').select('product_id, rule_id').eq('audit_id', run.id).limit(20000),
    ]);
    const currentKeys = new Set((current.data ?? []).map((f) => `${f.product_id}|${f.rule_id}`));
    const baselineKeys = new Set((baseline.data ?? []).map((f) => `${f.product_id}|${f.rule_id}`));
    let newCount = 0;
    let recurringCount = 0;
    for (const k of currentKeys) {
      if (baselineKeys.has(k)) recurringCount++;
      else newCount++;
    }
    let resolvedCount = 0;
    for (const k of baselineKeys) {
      if (!currentKeys.has(k)) resolvedCount++;
    }
    setIssueComparison({ newCount, resolvedCount, recurringCount });
  }

  function exportAuditReport(run: AuditRun) {
    const rows = findings.map((f) => ({
      'Product ID': f.product_id,
      'Field': f.field,
      'Rule': f.rule_id,
      'Severity': f.severity,
      'Explanation': f.explanation,
      'Why it matters': f.why_it_matters,
      'Suggested correction': f.suggested_correction,
      'Automatable': f.automatable ? 'yes' : 'no',
      'Rule version': f.rule_version,
    }));
    const headers = rows[0] ? Object.keys(rows[0]) : ['No findings'];
    downloadCsv(`audit-report-${run.id.slice(0, 8)}.csv`, toCsv(headers, rows.length ? rows : [{ 'No findings': '' }]));
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-warm-400" />
      </div>
    );
  }

  if (emptyCatalogue || (!latest && runs.length === 0)) {
    const needsCatalogue = runs.length === 0 && !emptyCatalogue;
    return (
      <div className="mx-auto max-w-2xl">
        <div className="card p-12 text-center">
          <ShieldCheck className="mx-auto h-10 w-10 text-warm-300" />
          <h1 className="mt-4 text-xl font-semibold text-warm-950">
            {emptyCatalogue ? 'No catalogue to audit yet' : 'No audits yet'}
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-warm-600">
            {emptyCatalogue
              ? 'Import a product catalogue first — the Feed Doctor audits real product data.'
              : 'Run your first audit to see catalogue health, errors and warnings explained.'}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link to="/app/catalogue" className="btn-secondary">Go to Catalogue</Link>
            {!emptyCatalogue && (
              <button className="btn-primary" onClick={runNewAudit} disabled={running}>
                {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                Run Audit
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const common = latest ? mostCommonIssues(
    findings.map((f) => ({
      rule: {
        id: f.rule_id,
        version: f.rule_version,
        field: f.field,
        severity: f.severity as 'error' | 'warning' | 'notice',
        explanation: f.explanation,
        whyItMatters: f.why_it_matters,
        suggestedCorrection: f.suggested_correction,
        automatable: f.automatable,
        source: '',
        applies: () => true,
        check: () => false,
      } as RuleDef,
      productId: f.product_id,
    })),
    5
  ) : [];

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold text-warm-950">Feed Doctor</h1>
          <p className="mt-1 text-sm text-warm-500">
            Deterministic rule checks against Google Merchant Center requirements — rule version {RULE_VERSION}.
          </p>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => latest && exportAuditReport(latest)} disabled={!latest}>
            <Download className="h-4 w-4" /> Audit report
          </button>
          <button className="btn-primary" onClick={runNewAudit} disabled={running}>
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            Run Audit
          </button>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-warm-200 bg-white px-4 py-3 text-xs text-warm-600">
        This audit is an internal quality score calculated by our rule engine. It is <strong>not</strong> Google's
        official score, and passing it does not guarantee Google Merchant Center approval.
        Rules reference public Google documentation; where a threshold is our interpretation, the rule source says so.
      </div>

      {auditCapError && (
        <div className="mt-4 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm">
          <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <p className="text-amber-900">{auditCapError}</p>
        </div>
      )}

      {latest && (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-5">
            <div className="card p-5">
              <p className="text-xs font-medium text-warm-500">Catalogue health</p>
              <p className="mt-1 text-3xl font-semibold text-warm-900">{latest.score}</p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-warm-200">
                <div
                  className={`h-full rounded-full ${latest.score >= 80 ? 'bg-sage-500' : latest.score >= 50 ? 'bg-amber-500' : 'bg-coral-500'}`}
                  style={{ width: `${latest.score}%` }}
                />
              </div>
              <p className="mt-2 text-[11px] text-warm-500">
                Passing checks + half credit for warnings, over all applicable checks.
              </p>
            </div>
            {[
              ['Errors', latest.error_count, 'text-coral-600'],
              ['Warnings', latest.warning_count, 'text-amber-600'],
              ['Notices', latest.notice_count, 'text-aubergine-600'],
              ['Passed checks', latest.passed_count, 'text-sage-600'],
            ].map(([label, value, cls]) => (
              <div key={String(label)} className="card p-5">
                <p className="text-xs font-medium text-warm-500">{label}</p>
                <p className={`mt-1 text-3xl font-semibold ${cls}`}>{Number(value).toLocaleString()}</p>
                <p className="mt-2 text-[11px] text-warm-500">{latest.product_count.toLocaleString()} products audited</p>
              </div>
            ))}
          </div>

          {common.length > 0 && (
            <div className="card mt-6 p-6">
              <h2 className="font-semibold text-warm-900">Most common issues</h2>
              <div className="mt-4 space-y-3">
                {common.map((c) => (
                  <div key={c.rule.id} className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-warm-900">{c.rule.explanation}</p>
                      <p className="text-xs text-warm-500">Field: {c.rule.field} · rule {c.rule.id}</p>
                    </div>
                    <span className="badge shrink-0 bg-warm-100 text-warm-700">{c.count} products</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Findings */}
          <div className="card mt-6 overflow-hidden">
            <div className="flex items-center justify-between border-b border-warm-200 px-4 py-3">
              <h2 className="font-semibold text-warm-900">Findings</h2>
              <select
                className="input max-w-40"
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
              >
                <option value="">All severities</option>
                <option value="error">Errors</option>
                <option value="warning">Warnings</option>
                <option value="notice">Notices</option>
              </select>
            </div>
            <div className="max-h-96 divide-y divide-warm-200 overflow-y-auto">
              {findings.filter((f) => !severityFilter || f.severity === severityFilter).slice(0, 100).map((f) => (
                <div key={f.id} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {f.severity === 'error' && <CircleAlert className="h-4 w-4 shrink-0 text-coral-600" />}
                        {f.severity === 'warning' && <CircleAlert className="h-4 w-4 shrink-0 text-amber-600" />}
                        {f.severity === 'notice' && <Info className="h-4 w-4 shrink-0 text-aubergine-600" />}
                        <span className="text-sm font-medium text-warm-900">{f.explanation}</span>
                      </div>
                      <p className="mt-1 text-xs text-warm-500">
                        Field: {f.field} · why it matters: {f.why_it_matters}
                      </p>
                      <p className="mt-0.5 text-xs text-sage-700">Fix: {f.suggested_correction}</p>
                    </div>
                    {f.automatable && (
                      <span className="badge shrink-0 bg-sage-100 text-sage-800">AI-fixable</span>
                    )}
                  </div>
                </div>
              ))}
              {findings.length === 0 && (
                <div className="p-8 text-center text-sm text-warm-600">
                  <CircleCheck className="mx-auto h-8 w-8 text-sage-600" />
                  <p className="mt-2">No findings — all applicable checks passed for this run.</p>
                </div>
              )}
            </div>
          </div>

          <Link
            to="/app/ai-repair"
            className="btn-primary mt-6"
          >
            Open AI Repair Lab <ArrowRight className="h-4 w-4" />
          </Link>
        </>
      )}

      {/* Audit history + compare */}
      {runs.length > 0 && (
        <div className="mt-10">
          <h2 className="flex items-center gap-2 font-semibold text-warm-900">
            <History className="h-4 w-4" /> Audit history
          </h2>
          <div className="card mt-3 divide-y divide-warm-200">
            {runs.map((run) => (
              <div key={run.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-warm-900">
                    {new Date(run.created_at).toLocaleString()} · score {run.score}
                  </p>
                  <p className="text-xs text-warm-500">
                    {run.product_count.toLocaleString()} products · {run.error_count} errors · {run.warning_count} warnings · {run.notice_count} notices
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    className="btn-ghost"
                    onClick={() => { setLatest(run); loadFindings(run.id); }}
                  >
                    View
                  </button>
                  {compare && compare.id !== run.id && (
                    <span className="text-xs text-warm-500">
                      vs selected: {run.score - compare.score >= 0 ? '+' : ''}{run.score - compare.score} health
                    </span>
                  )}
                  <button
                    className={`btn-secondary ${compare?.id === run.id ? 'ring-1 ring-aubergine-400' : ''}`}
                    onClick={() => selectCompare(run)}
                  >
                    {compare?.id === run.id ? 'Comparing' : 'Compare'}
                  </button>
                </div>
              </div>
            ))}
          </div>
          {compare && (
            <>
              <p className="mt-2 text-xs text-warm-500">
                Comparing against audit from {new Date(compare.created_at).toLocaleString()} (score {compare.score}).
                Select "Compare" on the same run again to clear.
              </p>
              {issueComparison && (
                <div className="card mt-4 p-6">
                  <h3 className="font-semibold text-warm-900">Issue-level comparison</h3>
                  <p className="mt-1 text-xs text-warm-500">
                    Each issue is one product triggering one rule, tracked between the two audits.
                  </p>
                  <div className="mt-4 grid gap-4 sm:grid-cols-3">
                    <div className="rounded-xl border border-coral-200 bg-coral-50 p-4">
                      <p className="text-xs font-medium text-coral-800">Newly discovered</p>
                      <p className="mt-1 text-2xl font-semibold text-coral-900">{issueComparison.newCount.toLocaleString()}</p>
                      <p className="mt-1 text-[11px] text-coral-700">Present now, absent in the earlier audit.</p>
                    </div>
                    <div className="rounded-xl border border-sage-200 bg-sage-50 p-4">
                      <p className="text-xs font-medium text-sage-800">Resolved</p>
                      <p className="mt-1 text-2xl font-semibold text-sage-900">{issueComparison.resolvedCount.toLocaleString()}</p>
                      <p className="mt-1 text-[11px] text-sage-700">Present earlier, gone in the current audit.</p>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                      <p className="text-xs font-medium text-amber-800">Recurring</p>
                      <p className="mt-1 text-2xl font-semibold text-amber-900">{issueComparison.recurringCount.toLocaleString()}</p>
                      <p className="mt-1 text-[11px] text-amber-700">Unchanged between both audits.</p>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
