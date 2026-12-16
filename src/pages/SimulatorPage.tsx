import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calculator,
  Loader2,
  Save,
  Download,
  Trash2,
  Copy,
  Info,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { supabase } from '@/lib/supabase';
import { downloadCsv, toCsv, type ExportRow } from '@/lib/export';
import { simulate, type SimInputs } from '@/lib/simulator';
import { calcProfit, type CostRow, type ProductForProfit } from '@/lib/profit-calc';

interface ScenarioRow {
  id: string;
  name: string;
  scenario_kind: string;
  inputs: SimInputs;
  results: Record<string, number | null>;
  product_scope: { productIds: string[]; label: string };
  created_at: string;
}

const INPUT_FIELDS: { key: keyof SimInputs; label: string; suffix?: string }[] = [
  { key: 'budget', label: 'Advertising budget' },
  { key: 'cpc', label: 'Average CPC' },
  { key: 'conversionRatePct', label: 'Estimated conversion rate', suffix: '%' },
  { key: 'sellingPrice', label: 'Selling price' },
  { key: 'discountPct', label: 'Discount', suffix: '%' },
  { key: 'cogsPerUnit', label: 'Product cost (COGS) per unit' },
  { key: 'shippingPerUnit', label: 'Shipping per unit' },
  { key: 'fulfillmentPerUnit', label: 'Fulfilment per unit' },
  { key: 'packagingPerUnit', label: 'Packaging per unit' },
  { key: 'otherVariablePerUnit', label: 'Other variable per unit' },
  { key: 'paymentFeePct', label: 'Payment fee', suffix: '%' },
  { key: 'paymentFeeFixed', label: 'Payment fee fixed' },
];

const DEFAULT_INPUTS: SimInputs = {
  budget: 1000,
  cpc: 0.5,
  conversionRatePct: 2,
  sellingPrice: 49.9,
  cogsPerUnit: 0,
  shippingPerUnit: 0,
  fulfillmentPerUnit: 0,
  packagingPerUnit: 0,
  otherVariablePerUnit: 0,
  paymentFeePct: 2.9,
  paymentFeeFixed: 0.3,
  discountPct: 0,
};

export default function SimulatorPage() {
  const { activeWorkspace, activeOrganization } = useAuth();
  const workspaceId = activeWorkspace?.id;

  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<(ProductForProfit & { product_type: string | null })[]>([]);
  const [costs, setCosts] = useState<Map<string, CostRow>>(new Map());
  const [scenarios, setScenarios] = useState<ScenarioRow[]>([]);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [inputs, setInputs] = useState<SimInputs>(DEFAULT_INPUTS);
  const [scenarioName, setScenarioName] = useState('Current assumptions');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    if (!workspaceId) return;
    setLoading(true);
    const [prodRes, costRes, scenRes] = await Promise.all([
      supabase
        .from('products')
        .select('id, title, sku, price, sale_price, currency, product_type')
        .eq('workspace_id', workspaceId)
        .range(0, 4999),
      supabase.from('product_costs').select('*').eq('workspace_id', workspaceId),
      supabase
        .from('ad_scenarios')
        .select('*')
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: false })
        .limit(50),
    ]);
    setProducts((prodRes.data as never) ?? []);
    const map = new Map<string, CostRow>();
    for (const c of (costRes.data ?? []) as unknown as CostRow[]) map.set(c.product_id, c);
    setCosts(map);
    setScenarios((scenRes.data as never) ?? []);
    setLoading(false);
  }, [workspaceId]);

  useEffect(() => {
    load();
  }, [load]);

  // Load real product economics into the inputs when selection changes
  function loadEconomics(ids: string[]) {
    if (ids.length === 0) return;
    const withCost = ids.map((id) => costs.get(id)).filter(Boolean) as CostRow[];
    const avg = (fn: (c: CostRow) => number | null) => {
      const vals = withCost.map(fn).filter((v): v is number => v !== null && v !== undefined);
      return vals.length > 0 ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
    };
    const selected = products.filter((p) => ids.includes(p.id));
    const prices = selected
      .map((p) => p.sale_price ?? p.price)
      .filter((v): v is number => v !== null && v !== undefined);
    setInputs((prev) => ({
      ...prev,
      sellingPrice: prices.length > 0 ? Number((prices.reduce((s, v) => s + v, 0) / prices.length).toFixed(2)) : prev.sellingPrice,
      cogsPerUnit: avg((c) => c.cogs) ?? prev.cogsPerUnit,
      shippingPerUnit: avg((c) => c.shipping_cost) ?? prev.shippingPerUnit,
      fulfillmentPerUnit: avg((c) => c.fulfillment_cost) ?? prev.fulfillmentPerUnit,
      packagingPerUnit: avg((c) => c.packaging_cost) ?? prev.packagingPerUnit,
      otherVariablePerUnit: avg((c) => c.other_variable_cost) ?? prev.otherVariablePerUnit,
      paymentFeePct: avg((c) => c.payment_fee_pct) ?? prev.paymentFeePct,
      paymentFeeFixed: avg((c) => c.payment_fee_fixed) ?? prev.paymentFeeFixed,
      discountPct: avg((c) => c.discount_pct) ?? prev.discountPct,
    }));
    setNotice(
      withCost.length > 0
        ? `Loaded recorded cost data averaged across ${withCost.length} selected products. Every value remains editable — change them to test what-if assumptions.`
        : 'No recorded costs for the selection — all values are blank assumptions. Enter costs in Profit Intelligence for real baselines.'
    );
  }

  const result = useMemo(() => simulate(inputs), [inputs]);

  // Three-scenario comparison derived from the current inputs
  const comparison = useMemo(() => {
    const conservative = simulate({ ...inputs, conversionRatePct: inputs.conversionRatePct * 0.6, cpc: inputs.cpc * 1.3 });
    const current = result;
    const optimistic = simulate({ ...inputs, conversionRatePct: inputs.conversionRatePct * 1.5, cpc: inputs.cpc * 0.8 });
    return [
      { name: 'Conservative', ...conservative },
      { name: 'Current assumptions', ...current },
      { name: 'Optimistic', ...optimistic },
    ];
  }, [inputs, result]);

  function applyScenarioPreset(kind: 'conservative' | 'current' | 'optimistic') {
    if (kind === 'conservative') setInputs((p) => ({ ...p, conversionRatePct: p.conversionRatePct * 0.6, cpc: p.cpc * 1.3 }));
    if (kind === 'current') loadEconomics(selectedIds);
    if (kind === 'optimistic') setInputs((p) => ({ ...p, conversionRatePct: p.conversionRatePct * 1.5, cpc: p.cpc * 0.8 }));
  }

  async function saveScenario() {
    if (!workspaceId || !activeOrganization) return;
    setSaving(true);
    setError(null);
    const { error: err } = await supabase.from('ad_scenarios').insert({
      workspace_id: workspaceId,
      organization_id: activeOrganization.id,
      name: scenarioName || 'Untitled scenario',
      scenario_kind: 'custom',
      product_scope: {
        productIds: selectedIds,
        label: selectedIds.length === 1 ? (products.find((p) => p.id === selectedIds[0])?.title ?? '1 product') : `${selectedIds.length} products`,
      },
      inputs,
      results: {
        clicks: result.clicks,
        orders: result.orders,
        revenue: result.revenue,
        contributionProfit: result.contributionProfit,
        contributionMargin: result.contributionMargin,
        cpa: result.cpa,
        roas: result.roas,
        breakEvenCpa: result.breakEvenCpa,
        breakEvenRoas: result.breakEvenRoas,
      },
    });
    if (err) setError(err.message);
    else setNotice(`Scenario "${scenarioName}" saved.`);
    setSaving(false);
    load();
  }

  function duplicateScenario(s: ScenarioRow) {
    setInputs({ ...(s.inputs as SimInputs) });
    setSelectedIds(s.product_scope?.productIds ?? []);
    setScenarioName(`${s.name} (copy)`);
    setNotice(`Loaded "${s.name}" — adjust the assumptions and save to create the copy.`);
  }

  async function deleteScenario(id: string) {
    await supabase.from('ad_scenarios').delete().eq('id', id);
    load();
  }

  function exportReport() {
    const rows: ExportRow[] = comparison.map((c) => ({
      Scenario: c.name,
      'Advertising budget': inputs.budget,
      'Average CPC': inputs.cpc,
      'Conversion rate %': inputs.conversionRatePct,
      'Selling price': inputs.sellingPrice,
      'Discount %': inputs.discountPct,
      'Estimated clicks': c.clicks.toFixed(0),
      'Estimated orders': c.orders.toFixed(1),
      'Estimated revenue': c.revenue.toFixed(2),
      'Estimated ad spend': c.adSpend.toFixed(2),
      'Estimated COGS': c.cogs.toFixed(2),
      'Estimated variable costs': c.variableCosts.toFixed(2),
      'Estimated contribution profit': c.contributionProfit.toFixed(2),
      'Estimated contribution margin %': c.contributionMargin?.toFixed(1) ?? '',
      'Estimated CPA': c.cpa?.toFixed(2) ?? '',
      'Estimated ROAS': c.roas?.toFixed(2) ?? '',
      'Break-even CPA': c.breakEvenCpa?.toFixed(2) ?? '',
      'Break-even ROAS': c.breakEvenRoas?.toFixed(2) ?? '',
    }));
    rows.push(Object.fromEntries(Object.keys(rows[0] ?? { Scenario: '' }).map((k) => [k, k === 'Scenario' ? 'All figures are estimates based on user-provided assumptions, not actual performance.' : ''])) as ExportRow);
    const headers = rows[0] ? Object.keys(rows[0]) : ['No data'];
    downloadCsv('ads-simulation-report.csv', toCsv(headers, rows));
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
          <Calculator className="mx-auto h-10 w-10 text-warm-300" />
          <h1 className="mt-4 text-xl font-semibold text-warm-950">No catalogue yet</h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-warm-600">
            The simulator loads product prices and costs from Profit Intelligence. Import a
            catalogue first.
          </p>
          <Link to="/app/catalogue" className="btn-primary mt-6">Go to Catalogue</Link>
        </div>
      </div>
    );
  }

  const filteredProducts = products.filter((p) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (p.title ?? '').toLowerCase().includes(q) || (p.sku ?? '').toLowerCase().includes(q);
  });

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold text-warm-950">Ads Waste & Profit Simulator</h1>
          <p className="mt-1 text-sm text-warm-500">
            Test advertising assumptions against your product economics. All results are
            estimates — this is a simulation tool, not a live advertising integration.
          </p>
        </div>
        <button className="btn-secondary" onClick={exportReport}>
          <Download className="h-4 w-4" /> Export simulation report
        </button>
      </div>

      <div className="mt-4 grid gap-6 lg:grid-cols-5">
        {/* Product selection */}
        <div className="card p-5 lg:col-span-2">
          <h2 className="font-semibold text-warm-900">1. Select products</h2>
          <p className="mt-1 text-xs text-warm-500">
            Recorded costs from Profit Intelligence load automatically for your selection and can
            be overridden below.
          </p>
          <input
            className="input mt-3"
            placeholder="Search products…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="mt-3 max-h-72 space-y-1 overflow-y-auto">
            {filteredProducts.slice(0, 100).map((p) => (
              <label
                key={p.id}
                className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-warm-100"
              >
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-warm-300 text-aubergine-700"
                  checked={selectedIds.includes(p.id)}
                  onChange={(e) => {
                    const next = e.target.checked
                      ? [...selectedIds, p.id]
                      : selectedIds.filter((i) => i !== p.id);
                    setSelectedIds(next);
                    if (e.target.checked) loadEconomics([p.id]);
                  }}
                />
                <span className="min-w-0 flex-1 truncate text-warm-800">{p.title ?? p.id}</span>
                {p.price !== null && (
                  <span className="shrink-0 text-xs text-warm-500">{p.price.toFixed(2)}</span>
                )}
              </label>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-warm-600">
            <span>{selectedIds.length} selected</span>
            <div className="flex gap-2">
              <button
                className="btn-ghost"
                onClick={() => {
                  setSelectedIds(filteredProducts.slice(0, 100).map((p) => p.id));
                  loadEconomics(filteredProducts.slice(0, 100).map((p) => p.id));
                }}
              >
                Select visible
              </button>
              <button className="btn-ghost" onClick={() => setSelectedIds([])}>Clear</button>
            </div>
          </div>
        </div>

        {/* Inputs + results */}
        <div className="space-y-6 lg:col-span-3">
          <div className="card p-5">
            <h2 className="font-semibold text-warm-900">2. Assumptions (editable estimates)</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {INPUT_FIELDS.map((f) => (
                <label key={f.key} className="block text-xs text-warm-600">
                  {f.label} {f.suffix ?? ''}
                  <input
                    type="number"
                    step="any"
                    className="input mt-1"
                    value={inputs[f.key]}
                    onChange={(e) =>
                      setInputs({ ...inputs, [f.key]: Number(e.target.value) || 0 })
                    }
                  />
                </label>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-xs text-warm-500">Presets:</span>
              {(['conservative', 'current', 'optimistic'] as const).map((k) => (
                <button key={k} className="btn-secondary text-xs capitalize" onClick={() => applyScenarioPreset(k)}>
                  {k}
                </button>
              ))}
            </div>
            {notice && (
              <p className="mt-3 flex items-start gap-2 rounded-lg bg-warm-50 px-3 py-2 text-xs text-warm-600">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {notice}
              </p>
            )}
            {error && (
              <p className="mt-3 text-sm text-coral-700">{error}</p>
            )}
          </div>

          {/* Results */}
          <div className="card p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-warm-900">3. Estimated results</h2>
              <span className="badge bg-amber-100 text-[10px] text-amber-800">Estimates only</span>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-4">
              {[
                ['Clicks', result.clicks.toFixed(0)],
                ['Orders', result.orders.toFixed(1)],
                ['Revenue', result.revenue.toFixed(2)],
                ['Ad spend', result.adSpend.toFixed(2)],
                [
                  'Contribution profit',
                  result.contributionProfit.toFixed(2),
                  result.contributionProfit >= 0 ? 'text-sage-600' : 'text-coral-600',
                ],
                [
                  'Contribution margin',
                  result.contributionMargin !== null ? `${result.contributionMargin.toFixed(1)}%` : '—',
                ],
                ['Estimated CPA', result.cpa !== null ? result.cpa.toFixed(2) : '—'],
                ['Estimated ROAS', result.roas !== null ? `${result.roas.toFixed(2)}×` : '—'],
                ['Break-even CPA', result.breakEvenCpa !== null ? result.breakEvenCpa.toFixed(2) : '—'],
                [
                  'Break-even ROAS',
                  result.breakEvenRoas !== null ? `${result.breakEvenRoas.toFixed(2)}×` : '—',
                ],
              ].map(([label, value, cls]) => (
                <div key={String(label)} className="rounded-xl border border-warm-200 p-3">
                  <p className="text-[11px] text-warm-500">{label}</p>
                  <p className={`mt-0.5 text-lg font-semibold ${cls ?? 'text-warm-900'}`}>{value}</p>
                </div>
              ))}
            </div>
            <details className="mt-4">
              <summary className="cursor-pointer text-xs font-medium text-warm-600">
                How these numbers were calculated
              </summary>
              <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-warm-600">
                {result.explanation.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </details>
            <div className="mt-4 flex items-center gap-2 border-t border-warm-200 pt-4">
              <input
                className="input"
                value={scenarioName}
                onChange={(e) => setScenarioName(e.target.value)}
                placeholder="Scenario name"
              />
              <button className="btn-primary shrink-0" onClick={saveScenario} disabled={saving}>
                <Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save scenario'}
              </button>
            </div>
            <p className="mt-2 text-[11px] text-warm-500">
              Saving a scenario never changes product costs or performance records — simulations
              are stored separately.
            </p>
          </div>

          {/* Scenario comparison */}
          <div className="card overflow-hidden">
            <h2 className="px-5 pt-5 font-semibold text-warm-900">Scenario comparison</h2>
            <p className="px-5 pb-3 text-xs text-warm-500">
              The same assumptions with conservative (60% conversion, 30% higher CPC) and
              optimistic (150% conversion, 20% lower CPC) variants. These are what-if views, not
              predictions.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-y border-warm-200 bg-warm-50 text-left text-xs text-warm-500">
                    <th className="px-5 py-2 font-medium">Metric</th>
                    {comparison.map((c) => (
                      <th key={c.name} className="px-5 py-2 font-medium">{c.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-warm-200">
                  {([
                    ['Orders', (c: (typeof comparison)[0]) => c.orders.toFixed(1)],
                    ['Revenue', (c: (typeof comparison)[0]) => c.revenue.toFixed(2)],
                    ['Contribution profit', (c: (typeof comparison)[0]) => c.contributionProfit.toFixed(2)],
                    ['Contribution margin', (c: (typeof comparison)[0]) => (c.contributionMargin !== null ? `${c.contributionMargin.toFixed(1)}%` : '—')],
                    ['CPA', (c: (typeof comparison)[0]) => (c.cpa !== null ? c.cpa.toFixed(2) : '—')],
                    ['ROAS', (c: (typeof comparison)[0]) => (c.roas !== null ? `${c.roas.toFixed(2)}×` : '—')],
                  ] as const).map(([label, fn]) => (
                    <tr key={label}>
                      <td className="px-5 py-2 text-warm-600">{label}</td>
                      {comparison.map((c) => (
                        <td key={c.name} className="px-5 py-2 font-medium text-warm-900">{fn(c)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Saved scenarios */}
      {scenarios.length > 0 && (
        <div className="mt-8">
          <h2 className="font-semibold text-warm-900">Saved scenarios</h2>
          <div className="card mt-3 divide-y divide-warm-200">
            {scenarios.map((s) => (
              <div key={s.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-warm-900">{s.name}</p>
                  <p className="text-xs text-warm-500">
                    {s.product_scope?.label ?? '—'} · budget {(s.inputs as SimInputs)?.budget} · CPC{' '}
                    {(s.inputs as SimInputs)?.cpc} · conv. {(s.inputs as SimInputs)?.conversionRatePct}% ·{' '}
                    contribution {(s.results?.contributionProfit as number)?.toFixed(2) ?? '—'} · saved{' '}
                    {new Date(s.created_at).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button className="btn-ghost text-xs" onClick={() => duplicateScenario(s)}>
                    <Copy className="h-3.5 w-3.5" /> Reopen
                  </button>
                  <button className="btn-ghost text-xs text-coral-700" onClick={() => deleteScenario(s.id)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
