import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FileText,
  Download,
  Trash2,
  Loader2,
  Search,
  CircleAlert,
  ChevronDown,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { supabase } from '@/lib/supabase';
import { downloadCsv, toCsv, type ExportRow } from '@/lib/export';
import {
  REPORT_KIND_LABELS,
  type ReportKind,
  type ReportPayload,
} from '@/lib/reports';
import { PLANS, limitsFor, loadSubscription, type SubscriptionRecord } from '@/lib/plans';

interface ReportRow {
  id: string;
  workspace_id: string;
  report_type: ReportKind;
  title: string;
  data_period_start: string | null;
  data_period_end: string | null;
  content: ReportPayload;
  row_count: number;
  created_at: string;
}

const VALUE_KIND_BADGE: Record<string, string> = {
  actual: 'bg-sage-100 text-sage-800',
  calculated: 'bg-warm-100 text-warm-700',
  simulated: 'bg-amber-100 text-amber-800',
};

export default function ReportsPage() {
  const { activeWorkspace, activeOrganization } = useAuth();
  const workspaceId = activeWorkspace?.id;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const [sub, setSub] = useState<SubscriptionRecord | null>(null);

  const load = useCallback(async () => {
    if (!workspaceId || !activeOrganization) return;
    setLoading(true);
    setError(null);
    const [res, subRes] = await Promise.all([
      supabase
        .from('saved_reports')
        .select('id, workspace_id, report_type, title, data_period_start, data_period_end, content, row_count, created_at')
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: false })
        .range(0, 499),
      loadSubscription(activeOrganization.id),
    ]);
    if (res.error) setError(res.error.message);
    setReports((res.data as ReportRow[]) ?? []);
    setSub(subRes);
    setLoading(false);
  }, [workspaceId, activeOrganization]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    let rows = reports;
    if (typeFilter) rows = rows.filter((r) => r.report_type === typeFilter);
    if (dateFrom) rows = rows.filter((r) => r.created_at >= dateFrom);
    if (dateTo) rows = rows.filter((r) => r.created_at <= `${dateTo}T23:59:59`);
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      rows = rows.filter(
        (r) =>
          r.title.toLowerCase().includes(q) ||
          REPORT_KIND_LABELS[r.report_type].toLowerCase().includes(q)
      );
    }
    return rows;
  }, [reports, search, typeFilter, dateFrom, dateTo]);

  const atReportCap =
    sub !== null && reports.length >= limitsFor(sub).maxReports;

  async function exportReport(r: ReportRow) {
    const rows: ExportRow[] = [];
    for (const s of r.content.sections ?? []) {
      for (const line of s.lines) {
        rows.push({
          Section: s.heading,
          'Value kind': s.valueKind,
          Detail: line,
        });
      }
    }
    downloadCsv(
      `report-${r.report_type}-${r.created_at.slice(0, 10)}.csv`,
      toCsv(['Section', 'Value kind', 'Detail'], rows.length ? rows : [{ Section: 'No data' }])
    );
  }

  async function deleteReport(id: string) {
    setDeleting(id);
    const res = await supabase.from('saved_reports').delete().eq('id', id);
    if (res.error) setError(res.error.message);
    setDeleting(null);
    setReports((rs) => rs.filter((r) => r.id !== id));
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-warm-400" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold text-warm-950">Reports & History</h1>
          <p className="mt-1 text-sm text-warm-500">
            Saved reports for the <strong>{activeWorkspace?.name}</strong> workspace. Reports
            snapshot real workspace data at generation time.
          </p>
        </div>
        {sub && (
          <span className="badge self-start bg-warm-100 text-warm-700">
            {PLANS[sub.plan].name} · {reports.length}/{limitsFor(sub).maxReports} reports
          </span>
        )}
      </div>

      {atReportCap && (
        <div className="mt-4 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm">
          <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <p className="text-amber-900">
            You have reached the report limit of your current plan. Older reports can be deleted,
            or you can upgrade on the{' '}
            <Link to="/app/billing" className="font-medium underline">billing page</Link>.
          </p>
        </div>
      )}

      {error && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-coral-200 bg-coral-50 px-4 py-3 text-sm text-coral-800">
          <CircleAlert className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      {/* Filters */}
      <div className="card mt-6 flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="relative sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-warm-400" />
          <input
            className="input pl-9"
            placeholder="Search reports…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select className="input sm:w-56" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          <option value="">All report types</option>
          {Object.entries(REPORT_KIND_LABELS).map(([k, label]) => (
            <option key={k} value={k}>{label}</option>
          ))}
        </select>
        <label className="text-xs text-warm-600">
          From
          <input type="date" className="input mt-0.5" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        </label>
        <label className="text-xs text-warm-600">
          To
          <input type="date" className="input mt-0.5" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </label>
      </div>

      {/* Report list */}
      <div className="mt-6 space-y-3">
        {filtered.map((r) => (
          <div key={r.id} className="card p-5">
            <div className="flex flex-wrap items-center gap-3">
              <FileText className="h-5 w-5 shrink-0 text-aubergine-600" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-warm-900">{r.title}</p>
                <p className="mt-0.5 text-xs text-warm-500">
                  {REPORT_KIND_LABELS[r.report_type]} · generated{' '}
                  {new Date(r.created_at).toLocaleString()} · {r.row_count} data row
                  {r.row_count === 1 ? '' : 's'}
                  {r.data_period_start && (
                    <> · period {new Date(r.data_period_start).toLocaleDateString()} – {new Date(r.data_period_end ? r.data_period_end : r.created_at).toLocaleDateString()}</>
                  )}
                </p>
              </div>
              <button className="btn-ghost text-xs" onClick={() => setOpenId(openId === r.id ? null : r.id)}>
                <ChevronDown className={`h-4 w-4 transition-transform ${openId === r.id ? 'rotate-180' : ''}`} />
                Details
              </button>
              <button className="btn-secondary text-xs" onClick={() => exportReport(r)}>
                <Download className="h-3.5 w-3.5" /> CSV
              </button>
              <button
                className="btn-ghost text-xs text-coral-700"
                onClick={() => deleteReport(r.id)}
                disabled={deleting === r.id}
                title="Delete report (editors and above)"
              >
                {deleting === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              </button>
            </div>

            {openId === r.id && (
              <div className="mt-4 space-y-4 border-t border-warm-200 pt-4">
                {(r.content.sections ?? []).map((s, i) => (
                  <div key={i}>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-medium text-warm-900">{s.heading}</h3>
                      <span className={`badge text-[10px] ${VALUE_KIND_BADGE[s.valueKind] ?? 'bg-warm-100 text-warm-700'}`}>
                        {s.valueKind}
                      </span>
                    </div>
                    <ul className="mt-1 space-y-0.5 text-sm text-warm-700">
                      {s.lines.map((l, j) => (
                        <li key={j}>{l}</li>
                      ))}
                    </ul>
                  </div>
                ))}
                {(r.content.sections ?? []).length === 0 && (
                  <p className="text-sm text-warm-500">This report has no sections stored.</p>
                )}
              </div>
            )}
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="card p-10 text-center">
            <FileText className="mx-auto h-8 w-8 text-warm-300" />
            <p className="mt-3 text-sm text-warm-600">
              {reports.length === 0
                ? 'No reports yet. Generate one from the dashboard summary or an engine page.'
                : 'No reports match the current filters.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
