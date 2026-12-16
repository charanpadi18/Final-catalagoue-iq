import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  PieChart,
  Download,
  Upload,
  Loader2,
  CircleCheck,
  CircleAlert,
  Pencil,
  History,
  Info,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { supabase } from '@/lib/supabase';
import { parseCsv, readFileAsText, detectEncodingIssue } from '@/lib/csv';
import {
  buildImportPlan,
  planToWrites,
  IDENTIFIER_LABELS,
  type IdentifierKey,
  type ImportPlan,
  type PlannedCostWrite,
} from '@/lib/cost-import';
import { validateThresholds, parseThresholds } from '@/lib/thresholds';
import { normalizeCurrency, formatMoney } from '@/lib/currency';
import { downloadCsv, toCsv, type ExportRow } from '@/lib/export';
import {
  calcProfit,
  effectiveSellingPrice,
  CLASS_LABELS,
  CLASS_COLORS,
  COST_FIELDS,
  DEFAULT_THRESHOLDS,
  type ClassificationThresholds,
  type CostRow,
  type ProductForProfit,
  type ProfitClass,
} from '@/lib/profit-calc';

interface ProductRow extends ProductForProfit {
  workspace_id: string;
}

const CLASS_ORDER: ProfitClass[] = [
  'profit_champion',
  'growth_candidate',
  'stable',
  'margin_risk',
  'loss_maker',
  'unclassified',
];

type SortKey = 'margin_asc' | 'margin_desc' | 'price_desc' | 'title';

export default function ProfitPage() {
  const { activeWorkspace, activeOrganization } = useAuth();
  const workspaceId = activeWorkspace?.id;

  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [costs, setCosts] = useState<Map<string, CostRow>>(new Map());
  const [thresholds, setThresholds] = useState<ClassificationThresholds>(DEFAULT_THRESHOLDS);

  const [editProduct, setEditProduct] = useState<ProductRow | null>(null);
  const [editValues, setEditValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkResult, setBulkResult] = useState<string | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [bulkIdentifier, setBulkIdentifier] = useState<IdentifierKey>('sku');
  const [bulkPlan, setBulkPlan] = useState<ImportPlan | null>(null);
  const [bulkFileName, setBulkFileName] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [thresholdError, setThresholdError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState<string>('');
  const [sortKey, setSortKey] = useState<SortKey>('margin_asc');
  const [showHistoryFor, setShowHistoryFor] = useState<string | null>(null);
  const [historyRows, setHistoryRows] = useState<{ action: string; changes: Record<string, unknown>; created_at: string }[]>([]);

  const load = useCallback(async () => {
    if (!workspaceId) return;
    setLoading(true);
    const [prodRes, costRes] = await Promise.all([
      supabase
        .from('products')
        .select('id, title, sku, price, sale_price, currency, product_type, workspace_id')
        .eq('workspace_id', workspaceId)
        .range(0, 4999),
      supabase
        .from('product_costs')
        .select('*')
        .eq('workspace_id', workspaceId),
    ]);
    setProducts((prodRes.data as ProductRow[]) ?? []);
    const map = new Map<string, CostRow>();
    for (const c of (costRes.data ?? []) as CostRow[]) map.set(c.product_id, c);
    setCosts(map);
    setLoading(false);
  }, [workspaceId]);

  useEffect(() => {
    load();
  }, [load]);

  // Load saved per-workspace thresholds (falls back to defaults)
  useEffect(() => {
    if (!workspaceId) return;
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) return;
      const res = await supabase
        .from('user_preferences')
        .select('profit_thresholds')
        .eq('user_id', data.user.id)
        .maybeSingle();
      if (res.error) return;
      const map = parseThresholds(res.data?.profit_thresholds);
      if (map[workspaceId]) setThresholds(map[workspaceId]);
    })();
  }, [workspaceId]);

  const analyses = useMemo(() => {
    return products.map((p) => ({ product: p, calc: calcProfit(p, costs.get(p.id) ?? null, thresholds) }));
  }, [products, costs, thresholds]);

  const summary = useMemo(() => {
    const analysed = analyses.filter((a) => a.calc.contributionMargin !== null);
    const positive = analysed.filter((a) => (a.calc.contributionAfterAds ?? 0) > 0);
    const negative = analysed.filter((a) => (a.calc.contributionAfterAds ?? 0) < 0);
    const missingCost = analyses.filter((a) => !costs.has(a.product.id));
    const missingAdCost = analyses.filter(
      (a) => costs.has(a.product.id) && costs.get(a.product.id)!.ad_cost_per_order === null
    );
    const highPriceWeakMargin = analysed.filter(
      (a) =>
        (a.calc.sellingPrice ?? 0) > 0 &&
        a.calc.contributionMargin !== null &&
        a.calc.contributionMargin < 10 &&
        (a.calc.sellingPrice ?? 0) >
          analyses.reduce((s, x) => s + (x.calc.sellingPrice ?? 0), 0) / Math.max(1, analyses.length)
    );
    const sortedByMargin = [...analysed]
      .filter((a) => a.calc.contributionMargin !== null)
      .sort((a, b) => (b.calc.contributionMargin ?? 0) - (a.calc.contributionMargin ?? 0));

    const totalContribution = analysed.reduce(
      (s, a) => s + (a.calc.contributionAfterAds ?? 0),
      0
    );

    return {
      total: products.length,
      analysed: analysed.length,
      positive: positive.length,
      negative: negative.length,
      missingCost: missingCost.length,
      missingAdCost: missingAdCost.length,
      highPriceWeakMargin,
      top: sortedByMargin.slice(0, 5),
      bottom: sortedByMargin.slice(-5).reverse(),
      totalContribution,
      avgMargin:
        analysed.length > 0
          ? analysed.reduce((s, a) => s + (a.calc.contributionMargin ?? 0), 0) / analysed.length
          : null,
    };
  }, [analyses, costs, products.length]);

  const distribution = useMemo(() => {
    const counts = new Map<ProfitClass, number>();
    for (const c of CLASS_ORDER) counts.set(c, 0);
    for (const a of analyses) {
      const cls = a.calc.classification;
      counts.set(cls, (counts.get(cls) ?? 0) + 1);
    }
    return counts;
  }, [analyses]);

  const visible = useMemo(() => {
    let rows = analyses;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      rows = rows.filter(
        (a) =>
          (a.product.title ?? '').toLowerCase().includes(q) ||
          (a.product.sku ?? '').toLowerCase().includes(q)
      );
    }
    if (classFilter) rows = rows.filter((a) => a.calc.classification === classFilter);
    const sorters: Record<SortKey, (a: typeof rows[0], b: typeof rows[0]) => number> = {
      margin_asc: (a, b) => (a.calc.contributionMargin ?? Infinity) - (b.calc.contributionMargin ?? Infinity),
      margin_desc: (a, b) => (b.calc.contributionMargin ?? -Infinity) - (a.calc.contributionMargin ?? -Infinity),
      price_desc: (b, a) => (a.calc.sellingPrice ?? 0) - (b.calc.sellingPrice ?? 0),
      title: (a, b) => (a.product.title ?? '').localeCompare(b.product.title ?? ''),
    };
    return [...rows].sort(sorters[sortKey]).slice(0, 200);
  }, [analyses, search, classFilter, sortKey]);

  function openEdit(p: ProductRow) {
    const c = costs.get(p.id);
    const vals: Record<string, string> = {};
    for (const f of COST_FIELDS) {
      const v = c ? c[f.key as keyof CostRow] : null;
      vals[f.key] = v === null || v === undefined ? '' : String(v);
    }
    vals.currency = c?.currency ?? p.currency ?? 'USD';
    vals.note = c?.note ?? '';
    setEditValues(vals);
    setEditProduct(p);
    setSaveError(null);
  }

  async function saveCost() {
    if (!editProduct || !workspaceId || !activeOrganization) return;
    setSaving(true);
    setSaveError(null);
    setSaveNotice(null);

    const payload: Record<string, number | string | null> = {};
    for (const f of COST_FIELDS) {
      const raw = (editValues[f.key] ?? '').trim();
      if (raw === '') {
        payload[f.key] = null;
      } else {
        const n = Number(raw);
        if (Number.isNaN(n) || n < 0) {
          setSaveError(`"${f.label}" must be a non-negative number or left empty.`);
          setSaving(false);
          return;
        }
        payload[f.key] = n;
      }
    }
    payload.currency = (editValues.currency || 'USD').toUpperCase();
    payload.note = editValues.note || null;

    const existing = costs.get(editProduct.id);
    const changes: Record<string, unknown> = {};
    if (existing) {
      for (const f of COST_FIELDS) {
        const before = existing[f.key as keyof CostRow];
        if ((before ?? null) !== payload[f.key]) changes[f.key] = { from: before, to: payload[f.key] };
      }
    }

    let error: { message: string } | null = null;
    if (existing) {
      const res = await supabase
        .from('product_costs')
        .update(payload)
        .eq('id', existing.id);
      error = res.error;
    } else {
      const res = await supabase.from('product_costs').insert({
        ...payload,
        workspace_id: workspaceId,
        organization_id: activeOrganization.id,
        product_id: editProduct.id,
      });
      error = res.error;
    }

    if (error) {
      setSaveError(error.message);
      setSaving(false);
      return;
    }

    await supabase.from('product_cost_history').insert({
      workspace_id: workspaceId,
      product_id: editProduct.id,
      action: existing ? 'updated' : 'created',
      changes,
    });

    setSaveNotice(`Costs saved for "${editProduct.title ?? editProduct.id}".`);
    setSaving(false);
    setEditProduct(null);
    load();
  }

  function downloadCostTemplate() {
    const headers = ['sku', 'title', ...COST_FIELDS.map((f) => f.key), 'currency'];
    downloadCsv('cost-import-template.csv', toCsv(headers, [
      Object.fromEntries(headers.map((h) => [h, ''])),
    ]));
  }

  function previewBulk() {
    if (!workspaceId || !activeOrganization) return;
    setBulkError(null);
    setBulkResult(null);
    const plan = buildImportPlan(bulkText, bulkIdentifier, products, costs);
    if (plan.missingIdentifierColumn) {
      setBulkError(
        `The CSV must include a "${bulkIdentifier}" column matching your catalogue.`
      );
      setBulkPlan(null);
      return;
    }
    if (plan.rows.length === 0) {
      setBulkError('No data rows found. Add a header row plus data rows (use the template).');
      setBulkPlan(null);
      return;
    }
    setBulkPlan(plan);
  }

  async function confirmBulk() {
    if (!bulkPlan || !workspaceId || !activeOrganization) return;
    setImporting(true);
    setBulkError(null);
    const currencyByProduct = new Map<string, string>();
    for (const p of products) if (p.currency) currencyByProduct.set(p.id, p.currency);
    const writes = planToWrites(
      bulkPlan,
      products,
      costs,
      workspaceId,
      activeOrganization.id,
      currencyByProduct
    );
    const upserts = writes.map((w: PlannedCostWrite) => ({
      ...(w.existingId ? { id: w.existingId } : {}),
      workspace_id: w.workspaceId,
      organization_id: w.organizationId,
      product_id: w.productId,
      currency: w.currency,
      ...Object.fromEntries(COST_FIELDS.map((f) => [f.key, w.values[f.key] ?? null])),
    }));
    let dbError: string | null = null;
    if (upserts.length > 0) {
      // Existing records keep their id so this is a true update; brand-new
      // records insert. History rows record every change for the audit trail.
      const res = await supabase
        .from('product_costs')
        .upsert(upserts, { onConflict: 'product_id' });
      dbError = res.error ? res.error.message : null;
    }
    if (dbError) {
      setBulkError(`Import failed: ${dbError}`);
      setImporting(false);
      return;
    }
    const historyRows = writes.map((w) => ({
      workspace_id: w.workspaceId,
      product_id: w.productId,
      action: w.existingId ? 'updated' : 'created',
      changes: w.changes,
    }));
    if (historyRows.length > 0) {
      await supabase.from('product_cost_history').insert(historyRows);
    }
    const skipped = bulkPlan.unmatchedCount + bulkPlan.invalidRowCount;
    setBulkResult(
      `Imported costs for ${writes.length} product${writes.length === 1 ? '' : 's'}` +
        (skipped > 0 ? `. ${skipped} row${skipped === 1 ? '' : 's'} skipped (see the preview).` : '.')
    );
    setBulkPlan(null);
    setBulkText('');
    setBulkFileName(null);
    setImporting(false);
    load();
  }

  async function onFileChosen(file: File) {
    setBulkError(null);
    setBulkResult(null);
    if (file.size > 10 * 1024 * 1024) {
      setBulkError('That file is larger than 10 MB.');
      return;
    }
    try {
      const text = await readFileAsText(file);
      if (detectEncodingIssue(text)) {
        setBulkError('The file contains unreadable characters (it may not be UTF-8). Re-save it as CSV UTF-8 and try again.');
        return;
      }
      setBulkText(text);
      setBulkFileName(file.name);
      setBulkPlan(null);
    } catch (e) {
      setBulkError((e as Error).message);
    }
  }

  async function showHistory(productId: string) {
    if (showHistoryFor === productId) {
      setShowHistoryFor(null);
      return;
    }
    setShowHistoryFor(productId);
    const { data } = await supabase
      .from('product_cost_history')
      .select('action, changes, created_at')
      .eq('product_id', productId)
      .order('created_at', { ascending: false })
      .limit(20);
    setHistoryRows((data as typeof historyRows) ?? []);
  }

  function exportProfitReport() {
    const rows: ExportRow[] = analyses.map((a) => ({
      SKU: a.product.sku,
      Title: a.product.title,
      'Selling price': a.calc.sellingPrice?.toFixed(2) ?? '',
      'Non-ad variable costs': a.calc.nonAdVariableCosts?.toFixed(2) ?? '',
      'Before-ad contribution': a.calc.beforeAdContribution?.toFixed(2) ?? '',
      'Contribution after ads': a.calc.contributionAfterAds?.toFixed(2) ?? '',
      'Contribution margin %': a.calc.contributionMargin?.toFixed(1) ?? '',
      'Break-even CPA': a.calc.breakEvenCpa?.toFixed(2) ?? '',
      'Break-even ROAS': a.calc.breakEvenRoas?.toFixed(2) ?? '',
      Classification: CLASS_LABELS[a.calc.classification],
      'Missing inputs': a.calc.missingComponents.join('; '),
    }));
    const headers = rows[0] ? Object.keys(rows[0]) : ['No data'];
    downloadCsv('profit-report.csv', toCsv(headers, rows.length ? rows : [{ 'No data': '' }]));
  }

  async function saveThresholds(next: ClassificationThresholds) {
    setThresholdError(null);
    const problem = validateThresholds(next);
    if (problem) {
      setThresholdError(problem);
      return;
    }
    setThresholds(next);
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user || !workspaceId) return;
    // Read-modify-write the map so other workspaces' settings survive.
    const res = await supabase
      .from('user_preferences')
      .select('profit_thresholds')
      .eq('user_id', userData.user.id)
      .maybeSingle();
    const map = parseThresholds(res.data?.profit_thresholds);
    map[workspaceId] = next;
    await supabase
      .from('user_preferences')
      .upsert(
        { user_id: userData.user.id, profit_thresholds: map },
        { onConflict: 'user_id' }
      );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-warm-400" />
      </div>
    );
  }

  if (products.length === 0) {
    return (
      <div className="mx-auto max-w-2xl">
        <div className="card p-12 text-center">
          <PieChart className="mx-auto h-10 w-10 text-warm-300" />
          <h1 className="mt-4 text-xl font-semibold text-warm-950">No catalogue yet</h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-warm-600">
            Profit Intelligence analyses the products you imported. Upload a catalogue first.
          </p>
          <Link to="/app/catalogue" className="btn-primary mt-6">Go to Catalogue</Link>
        </div>
      </div>
    );
  }

  const missingCostPct = Math.round((summary.missingCost / Math.max(1, products.length)) * 100);

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold text-warm-950">Profit Intelligence</h1>
          <p className="mt-1 text-sm text-warm-500">
            Product-level contribution profit from your real catalogue and cost data.
          </p>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={exportProfitReport}>
            <Download className="h-4 w-4" /> Export report
          </button>
          <button className="btn-primary" onClick={() => setBulkOpen(!bulkOpen)}>
            <Upload className="h-4 w-4" /> Bulk cost import
          </button>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-warm-200 bg-white px-4 py-3 text-xs text-warm-600">
        Figures here show <strong>contribution profit</strong> (selling price minus variable
        costs and advertising cost per order). This is not the same as net profit — overheads,
        taxes and fixed costs are not included. Every number links to its calculation.
        {normalizeCurrency(activeOrganization?.currency) && (
          <>
            {' '}Reporting currency: <strong>{normalizeCurrency(activeOrganization!.currency)}</strong>.
            Amounts stay in the currency they were recorded in and are never converted
            automatically.
          </>
        )}
      </div>

      {/* Missing cost alert */}
      {summary.missingCost > 0 && (
        <div className="mt-4 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div className="text-sm">
            <p className="font-medium text-amber-900">
              {summary.missingCost} of {products.length} products ({missingCostPct}%) have no cost record
            </p>
            <p className="mt-1 text-amber-800">
              These products cannot be classified. Use bulk import or per-product entry below.
              {summary.missingAdCost > 0 && ` ${summary.missingAdCost} products also lack an advertising cost per order.`}
            </p>
          </div>
        </div>
      )}

      {/* Summary cards */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: 'Products analysed', value: summary.analysed, sub: `of ${summary.total} total` },
          { label: 'Positive contribution', value: summary.positive, sub: 'after advertising', cls: 'text-sage-600' },
          { label: 'Negative contribution', value: summary.negative, sub: 'losing per order', cls: 'text-coral-600' },
          { label: 'Missing costs', value: summary.missingCost, sub: 'unclassified', cls: 'text-amber-600' },
          {
            label: 'Avg margin',
            value: summary.avgMargin !== null ? `${summary.avgMargin.toFixed(1)}%` : '—',
            sub: 'contribution margin',
          },
        ].map((c) => (
          <div key={c.label} className="card p-5">
            <p className="text-xs font-medium text-warm-500">{c.label}</p>
            <p className={`mt-1 text-2xl font-semibold ${c.cls ?? 'text-warm-900'}`}>{c.value}</p>
            <p className="mt-1 text-[11px] text-warm-500">{c.sub}</p>
          </div>
        ))}
      </div>

      {/* Bulk import panel */}
      {bulkOpen && (
        <div className="card mt-6 p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-warm-900">Bulk cost import (CSV)</h2>
            <button className="btn-ghost text-sm" onClick={downloadCostTemplate}>
              <Download className="mr-1 h-3.5 w-3.5 inline" /> Template
            </button>
          </div>
          <p className="mt-2 text-xs text-warm-500">
            Upload a CSV file or paste rows. Choose the identifier column, preview and validate
            everything, then confirm. Empty cells leave that cost unknown — never zero. Existing
            cost records are updated and every change is written to the audit history.
          </p>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
            <label className="btn-secondary cursor-pointer text-sm">
              <Upload className="mr-1 h-3.5 w-3.5" /> {bulkFileName ?? 'Choose CSV file'}
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onFileChosen(f);
                  e.target.value = '';
                }}
              />
            </label>
            <label className="text-xs text-warm-600">
              Match products by{' '}
              <select
                className="input mt-1 sm:ml-2 sm:w-40"
                value={bulkIdentifier}
                onChange={(e) => {
                  setBulkIdentifier(e.target.value as IdentifierKey);
                  setBulkPlan(null);
                }}
              >
                <option value="sku">SKU</option>
                <option value="id">Product ID</option>
              </select>
            </label>
          </div>
          <textarea
            className="input mt-3 min-h-32 font-mono text-xs"
            placeholder={`sku,${COST_FIELDS[0].key},shipping_cost,currency\nSHOE-42,12.50,3.20,USD`}
            value={bulkText}
            onChange={(e) => {
              setBulkText(e.target.value);
              setBulkPlan(null);
            }}
          />
          {bulkError && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-coral-200 bg-coral-50 px-4 py-3 text-sm text-coral-800">
              <CircleAlert className="h-4 w-4 shrink-0" /> {bulkError}
            </div>
          )}
          {bulkResult && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-sage-200 bg-sage-50 px-4 py-3 text-sm text-sage-800">
              <CircleCheck className="h-4 w-4 shrink-0" /> {bulkResult}
            </div>
          )}
          <button className="btn-primary mt-4" onClick={previewBulk} disabled={!bulkText.trim()}>
            Preview import
          </button>

          {/* Preview + confirm */}
          {bulkPlan && (
            <div className="mt-5 rounded-xl border border-warm-200">
              <div className="flex flex-wrap items-center gap-3 border-b border-warm-200 px-4 py-3 text-xs text-warm-600">
                <span className="font-medium text-warm-900">Preview</span>
                <span className="rounded-full bg-sage-100 px-2 py-0.5 text-sage-800">
                  {bulkPlan.matchedCount} matched
                </span>
                {bulkPlan.unmatchedCount > 0 && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800">
                    {bulkPlan.unmatchedCount} not in catalogue
                  </span>
                )}
                {bulkPlan.invalidRowCount > 0 && (
                  <span className="rounded-full bg-coral-100 px-2 py-0.5 text-coral-800">
                    {bulkPlan.invalidRowCount} with errors
                  </span>
                )}
                {bulkPlan.duplicateIdentifiers.length > 0 && (
                  <span className="rounded-full bg-warm-100 px-2 py-0.5">
                    duplicate {IDENTIFIER_LABELS[bulkPlan.identifierKey]}s: {bulkPlan.duplicateIdentifiers.slice(0, 5).join(', ')}
                    {bulkPlan.duplicateIdentifiers.length > 5 && ' …'} (last one wins)
                  </span>
                )}
              </div>
              <div className="max-h-64 overflow-y-auto divide-y divide-warm-100">
                {bulkPlan.rows.slice(0, 100).map((r) => (
                  <div key={r.rowIndex} className={`px-4 py-2 text-xs ${r.errors.length > 0 ? 'bg-coral-50' : ''}`}>
                    <div className="flex items-center gap-2">
                      <span className="w-10 shrink-0 text-warm-400">#{r.rowIndex}</span>
                      <span className="min-w-0 truncate font-medium text-warm-800">{r.identifier || '—'}</span>
                      {r.title && <span className="min-w-0 truncate text-warm-500">{r.title}</span>}
                      {r.isUpdate && r.errors.length === 0 && (
                        <span className="shrink-0 rounded bg-warm-100 px-1.5 py-0.5 text-[10px] text-warm-600">update</span>
                      )}
                    </div>
                    {r.errors.length > 0 && (
                      <p className="ml-12 mt-0.5 text-coral-700">{r.errors.join(' ')}</p>
                    )}
                  </div>
                ))}
                {bulkPlan.rows.length > 100 && (
                  <div className="px-4 py-2 text-xs text-warm-500">
                    Showing the first 100 of {bulkPlan.rows.length} rows.
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-warm-200 px-4 py-3">
                <p className="text-xs text-warm-500">
                  {bulkPlan.matchedCount - bulkPlan.invalidRowCount} row(s) will be imported; nothing is
                  changed until you confirm.
                </p>
                <div className="flex gap-2">
                  <button className="btn-secondary text-sm" onClick={() => setBulkPlan(null)}>
                    Cancel
                  </button>
                  <button
                    className="btn-primary text-sm"
                    onClick={confirmBulk}
                    disabled={importing || bulkPlan.matchedCount - bulkPlan.invalidRowCount === 0}
                  >
                    {importing ? 'Importing…' : `Confirm import (${bulkPlan.matchedCount - bulkPlan.invalidRowCount})`}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Classification distribution */}
      <div className="card mt-6 p-6">
        <h2 className="font-semibold text-warm-900">Profitability distribution</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {CLASS_ORDER.map((cls) => (
            <button
              key={cls}
              onClick={() => setClassFilter(classFilter === cls ? '' : cls)}
              className={`rounded-xl border p-4 text-left transition-colors ${
                classFilter === cls ? 'border-aubergine-500 ring-1 ring-aubergine-400' : 'border-warm-200'
              }`}
            >
              <span className={`badge ${CLASS_COLORS[cls]}`}>{CLASS_LABELS[cls]}</span>
              <p className="mt-2 text-2xl font-semibold text-warm-900">{distribution.get(cls) ?? 0}</p>
            </button>
          ))}
        </div>
        <details className="mt-4">
          <summary className="cursor-pointer text-xs font-medium text-warm-600">
            Classification thresholds (configurable)
          </summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-4">
            {([
              ['championMinMargin', 'Champion ≥'],
              ['growthMinMargin', 'Growth ≥'],
              ['stableMinMargin', 'Stable ≥'],
              ['riskMinMargin', 'Risk ≥'],
            ] as const).map(([key, label]) => (
              <label key={key} className="block text-xs text-warm-600">
                {label} (%)
                <input
                  type="number"
                  className="input mt-1"
                  value={thresholds[key]}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    saveThresholds({ ...thresholds, [key]: Number.isFinite(n) ? n : 0 });
                  }}
                />
              </label>
            ))}
          </div>
          {thresholdError && (
            <p className="mt-2 text-xs text-coral-700">{thresholdError}</p>
          )}
          <p className="mt-2 text-[11px] text-warm-500">
            Below the "Risk" threshold, products are classified Loss Maker. Margins below the
            lowest threshold but with incomplete data stay Unclassified.
          </p>
        </details>
      </div>

      {/* Top / bottom performers */}
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <div className="card p-6">
          <h2 className="font-semibold text-warm-900">Highest contribution products</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {summary.top.map((a) => (
              <li key={a.product.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate text-warm-800">{a.product.title ?? a.product.id}</span>
                <span className="shrink-0 font-medium text-sage-700">
                  {a.calc.contributionMargin?.toFixed(1)}%
                </span>
              </li>
            ))}
            {summary.top.length === 0 && <li className="text-warm-500">No classified products yet.</li>}
          </ul>
        </div>
        <div className="card p-6">
          <h2 className="font-semibold text-warm-900">Lowest contribution products</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {summary.bottom.map((a) => (
              <li key={a.product.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate text-warm-800">{a.product.title ?? a.product.id}</span>
                <span className={`shrink-0 font-medium ${(a.calc.contributionMargin ?? 0) < 0 ? 'text-coral-600' : 'text-amber-600'}`}>
                  {a.calc.contributionMargin?.toFixed(1)}%
                </span>
              </li>
            ))}
            {summary.bottom.length === 0 && <li className="text-warm-500">No classified products yet.</li>}
          </ul>
        </div>
      </div>

      {/* High price weak margin */}
      {summary.highPriceWeakMargin.length > 0 && (
        <div className="card mt-6 p-6">
          <h2 className="font-semibold text-warm-900">
            High price, weak margin ({summary.highPriceWeakMargin.length})
          </h2>
          <p className="mt-1 text-xs text-warm-500">
            Products priced above your catalogue average but with a contribution margin under 10%.
          </p>
          <ul className="mt-3 space-y-2 text-sm">
            {summary.highPriceWeakMargin.slice(0, 8).map((a) => (
              <li key={a.product.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate text-warm-800">{a.product.title ?? a.product.id}</span>
                <span className="shrink-0 text-xs text-warm-500">
                  price {a.calc.sellingPrice !== null ? (normalizeCurrency(a.product.currency) ? formatMoney(a.calc.sellingPrice, normalizeCurrency(a.product.currency)!) : a.calc.sellingPrice.toFixed(2)) : '—'} · margin {a.calc.contributionMargin?.toFixed(1)}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Product table */}
      <div className="card mt-6 overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-warm-200 px-4 py-3 sm:flex-row sm:items-center">
          <h2 className="font-semibold text-warm-900">Products</h2>
          <input
            className="input sm:ml-auto sm:max-w-56"
            placeholder="Search title or SKU…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select className="input sm:max-w-44" value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
            <option value="">All classifications</option>
            {CLASS_ORDER.map((c) => (
              <option key={c} value={c}>{CLASS_LABELS[c]}</option>
            ))}
          </select>
          <select className="input sm:max-w-44" value={sortKey} onChange={(e) => setSortKey(e.target.value as SortKey)}>
            <option value="margin_asc">Margin: low to high</option>
            <option value="margin_desc">Margin: high to low</option>
            <option value="price_desc">Price: high to low</option>
            <option value="title">Title A–Z</option>
          </select>
        </div>
        <div className="max-h-[32rem] divide-y divide-warm-200 overflow-y-auto">
          {visible.map(({ product, calc }) => (
            <div key={product.id} className="px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-medium text-warm-900">
                      {product.title ?? product.id}
                    </p>
                    <span className={`badge shrink-0 text-[10px] ${CLASS_COLORS[calc.classification]}`}>
                      {CLASS_LABELS[calc.classification]}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-warm-500">
                    {calc.sellingPrice !== null ? (
                      <>
                        Price {calc.sellingPrice.toFixed(2)} {costs.get(product.id)?.currency ?? product.currency ?? ''}
                        {calc.contributionAfterAds !== null && (
                          <> · contribution {calc.contributionAfterAds.toFixed(2)}</>
                        )}
                        {calc.contributionMargin !== null && <> · margin {calc.contributionMargin.toFixed(1)}%</>}
                        {calc.breakEvenCpa !== null && <> · break-even CPA {calc.breakEvenCpa.toFixed(2)}</>}
                      </>
                    ) : (
                      'No selling price'
                    )}
                    {' · '}
                    {calc.missingComponents.length === 0
                      ? 'all cost inputs present'
                      : `missing: ${calc.missingComponents.slice(0, 3).join(', ')}${calc.missingComponents.length > 3 ? ` +${calc.missingComponents.length - 3} more` : ''}`}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button className="btn-ghost text-xs" onClick={() => showHistory(product.id)}>
                    <History className="h-3.5 w-3.5" />
                  </button>
                  <button className="btn-secondary text-xs" onClick={() => openEdit(product)}>
                    <Pencil className="h-3.5 w-3.5" /> Costs
                  </button>
                </div>
              </div>
              {showHistoryFor === product.id && (
                <div className="mt-3 rounded-xl border border-warm-200 bg-warm-50 p-3 text-xs">
                  <p className="font-medium text-warm-700">Cost history (latest 20)</p>
                  {historyRows.length === 0 ? (
                    <p className="mt-1 text-warm-500">No cost changes recorded yet.</p>
                  ) : (
                    <ul className="mt-2 space-y-1">
                      {historyRows.map((h, i) => (
                        <li key={i} className="text-warm-600">
                          {new Date(h.created_at).toLocaleString()} · {h.action}
                          {Object.keys(h.changes).length > 0 && (
                            <code className="ml-2 rounded bg-warm-100 px-1 py-0.5 text-[10px]">
                              {JSON.stringify(h.changes).slice(0, 120)}
                            </code>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          ))}
          {visible.length === 0 && (
            <div className="p-8 text-center text-sm text-warm-600">No products match the filters.</div>
          )}
        </div>
      </div>

      {/* Edit cost modal */}
      {editProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-warm-950/40 p-4">
          <div className="card max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-warm-900">Costs — {editProduct.title ?? editProduct.id}</h2>
              <button className="btn-ghost text-sm" onClick={() => setEditProduct(null)}>Close</button>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {COST_FIELDS.map((f) => (
                <div key={f.key}>
                  <label className="label" htmlFor={`cost-${f.key}`}>
                    {f.label} {f.pct ? '(%)' : ''}
                  </label>
                  <input
                    id={`cost-${f.key}`}
                    className="input"
                    type="number"
                    step="any"
                    min="0"
                    placeholder="Leave empty if unknown"
                    value={editValues[f.key] ?? ''}
                    onChange={(e) => setEditValues({ ...editValues, [f.key]: e.target.value })}
                  />
                </div>
              ))}
              <div>
                <label className="label" htmlFor="cost-currency">Currency</label>
                <input
                  id="cost-currency"
                  className="input"
                  value={editValues.currency ?? ''}
                  onChange={(e) => setEditValues({ ...editValues, currency: e.target.value })}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="label" htmlFor="cost-note">Note (optional)</label>
                <input
                  id="cost-note"
                  className="input"
                  value={editValues.note ?? ''}
                  onChange={(e) => setEditValues({ ...editValues, note: e.target.value })}
                  placeholder="e.g. Supplier quote from March"
                />
              </div>
            </div>
            {saveError && (
              <p className="mt-3 text-sm text-coral-700">{saveError}</p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => setEditProduct(null)}>Cancel</button>
              <button className="btn-primary" onClick={saveCost} disabled={saving}>
                {saving ? 'Saving…' : 'Save costs'}
              </button>
            </div>
          </div>
        </div>
      )}

      {saveNotice && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-sage-200 bg-sage-50 px-4 py-3 text-sm text-sage-800">
          <CircleCheck className="h-4 w-4 shrink-0" /> {saveNotice}
        </div>
      )}

      <p className="mt-6 text-xs text-warm-500">
        Total contribution across analysed products: {summary.totalContribution.toFixed(2)}{' '}
        (sum of per-product contribution after advertising). Next: review detected improvements
        in the <Link to="/app/opportunities" className="font-medium text-aubergine-700 underline">Opportunity Centre</Link>.
      </p>
    </div>
  );
}
