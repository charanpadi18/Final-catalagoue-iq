import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Sparkles,
  CircleAlert,
  Info,
  Loader2,
  Play,
  CircleCheck,
  ArrowRight,
  RotateCw,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { supabase } from '@/lib/supabase';
import { generateSuggestions, checkAiStatus, type SuggestionDraft } from '@/lib/ai-provider';
import { checkPlanCap, incrementUsage, type SubscriptionRecord } from '@/lib/plans';
import { useRef } from 'react';

interface FindingJoin {
  id: string;
  product_id: string;
  rule_id: string;
  severity: string;
  explanation: string;
  suggested_correction: string;
  automatable: boolean;
}

interface ProductRow {
  id: string;
  title: string | null;
  description: string | null;
  brand: string | null;
  gtin: string | null;
  product_type: string | null;
}

interface SuggestionInsert {
  workspace_id: string;
  organization_id: string;
  product_id: string;
  finding_id: string | null;
  field: string;
  original_value: string | null;
  proposed_value: string;
  reason: string;
  evidence: Record<string, unknown>;
  confidence: string;
  benefit: string | null;
  missing_info: string[];
  status: string;
}

interface BatchFailure {
  batchNumber: number;
  productIds: string[];
  error: string;
}

const BATCH_SIZE = 50;

export default function AiRepairPage() {
  const { activeWorkspace, activeOrganization } = useAuth();
  const workspaceId = activeWorkspace?.id;

  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [aiProvider, setAiProvider] = useState<string | null>(null);
  const [tone, setTone] = useState('professional');
  const [language, setLanguage] = useState('English');
  const [custom, setCustom] = useState('');
  const [scope, setScope] = useState<'all' | 'category'>('all');
  const [categoryQuery, setCategoryQuery] = useState('');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const genCapRef = useRef<SubscriptionRecord | null>(null);
  const [genNotice, setGenNotice] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [productCount, setProductCount] = useState(0);
  const [noFindings, setNoFindings] = useState(false);

  // Batch progress state
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [failedBatches, setFailedBatches] = useState<BatchFailure[]>([]);
  const [findings, setFindings] = useState<FindingJoin[]>([]);

  const loadContext = useCallback(async () => {
    if (!workspaceId) return;
    const [{ count: pc }, { count: sc }, { data: f }] = await Promise.all([
      supabase.from('products').select('id', { count: 'exact', head: true }).eq('workspace_id', workspaceId),
      supabase.from('ai_suggestions').select('id', { count: 'exact', head: true }).eq('workspace_id', workspaceId).eq('status', 'pending'),
      supabase
        .from('audit_findings')
        .select('id, product_id, rule_id, severity, explanation, suggested_correction, automatable')
        .eq('workspace_id', workspaceId)
        .limit(5000),
    ]);
    setProductCount(pc ?? 0);
    setPendingCount(sc ?? 0);
    setFindings(f ?? []);
    setNoFindings((f ?? []).length === 0);
  }, [workspaceId]);

  useEffect(() => {
    loadContext();
    checkAiStatus().then((s) => {
      setAiConfigured(s.configured);
      setAiProvider(s.provider);
    });
  }, [loadContext]);

  async function fetchTargets(eligibleIds: string[]): Promise<ProductRow[]> {
    // Fetch in chunks of 200 because `.in()` has practical limits
    const out: ProductRow[] = [];
    for (let i = 0; i < eligibleIds.length; i += 200) {
      const { data, error } = await supabase
        .from('products')
        .select('id, title, description, brand, gtin, product_type')
        .eq('workspace_id', workspaceId!)
        .in('id', eligibleIds.slice(i, i + 200));
      if (error) throw new Error(`Could not load eligible products: ${error.message}`);
      if (data) out.push(...(data as ProductRow[]));
    }
    return out;
  }

  async function generateForBatch(
    batch: ProductRow[]
  ): Promise<{ rows: SuggestionInsert[]; error?: string }> {
    if (!workspaceId || !activeOrganization) return { rows: [], error: 'Missing workspace' };
    try {
      const res = await generateSuggestions({
        workspaceId,
        productIds: batch.map((p) => p.id),
        tone,
        language,
        customInstructions: custom,
      });
      if (!res.ok || !res.suggestions) {
        return { rows: [], error: res.error ?? 'Suggestion generation failed.' };
      }

      const productToFinding = new Map(
        findings.filter((f) => f.automatable).map((f) => [f.product_id, f])
      );
      const rows: SuggestionInsert[] = res.suggestions.flatMap((s) =>
        s.drafts.map((d: SuggestionDraft) => {
          const product = batch.find((p) => p.id === s.productId);
          const finding = productToFinding.get(s.productId);
          return {
            workspace_id: workspaceId,
            organization_id: activeOrganization.id,
            product_id: s.productId,
            finding_id: finding?.id ?? null,
            field: d.field,
            original_value:
              d.original_value ?? (d.field === 'title' ? product?.title : product?.description) ?? null,
            proposed_value: d.proposed_value,
            reason: d.reason,
            evidence: d.evidence ?? {},
            confidence: d.confidence ?? 'medium',
            benefit: d.benefit ?? null,
            missing_info: d.missing_info ?? [],
            status: 'pending',
          };
        })
      );
      return { rows };
    } catch (e) {
      return { rows: [], error: e instanceof Error ? e.message : 'Unexpected error' };
    }
  }

  async function runBatches(batches: ProductRow[][], startIndex = 0) {
    const failures: BatchFailure[] = [];
    let totalSaved = 0;
    for (let i = startIndex; i < batches.length; i++) {
      const { rows, error } = await generateForBatch(batches[i]);
      if (error) {
        failures.push({ batchNumber: i + 1, productIds: batches[i].map((p) => p.id), error });
      } else if (rows.length > 0) {
        const { error: insErr } = await supabase.from('ai_suggestions').insert(rows);
        if (insErr) {
          failures.push({
            batchNumber: i + 1,
            productIds: batches[i].map((p) => p.id),
            error: `Generated but not saved: ${insErr.message}`,
          });
        } else {
          totalSaved += rows.length;
        }
      }
      setProgress({ done: i + 1, total: batches.length });
    }
    return { failures, totalSaved };
  }

  async function handleGenerate(retryBatches: BatchFailure[] | null = null) {
    if (!workspaceId || !activeOrganization) return;
    setGenError(null);
    setGenNotice(null);
    setGenerating(true);
    setFailedBatches([]);

    try {
      if (!retryBatches) {
        // Plan cap: AI suggestions per month (worst case: one per product)
        const capRes = await checkPlanCap(activeOrganization.id, 'ai_suggestions_this_month', 1);
        if (!capRes.allowed) {
          setGenError(capRes.message ?? 'Plan limit reached.');
          setGenerating(false);
          return;
        }
        genCapRef.current = capRes.sub;
      }
      if (retryBatches) {
        // Retry path: re-run only the failed batches
        const allIds = new Set(retryBatches.flatMap((b) => b.productIds));
        const products = await fetchTargets([...allIds]);
        const batches: ProductRow[][] = retryBatches.map((fb) =>
          products.filter((p) => fb.productIds.includes(p.id))
        );
        const { failures, totalSaved } = await runBatches(batches);
        finishRun(failures, totalSaved);
        return;
      }

      const eligibleIds = [...new Set(findings.filter((f) => f.automatable).map((f) => f.product_id))];
      if (eligibleIds.length === 0) {
        setGenNotice(
          'No automatable feed findings were found. The AI Lab improves titles and descriptions based on issues the Feed Doctor detected.'
        );
        setGenerating(false);
        return;
      }

      let targets = await fetchTargets(eligibleIds);
      if (targets.length === 0) {
        setGenNotice('No eligible products found.');
        setGenerating(false);
        return;
      }

      if (scope === 'category' && categoryQuery.trim()) {
        const q = categoryQuery.trim().toLowerCase();
        targets = targets.filter((p) => (p.product_type ?? '').toLowerCase().includes(q));
        if (targets.length === 0) {
          setGenNotice(`No products with a product type matching "${categoryQuery.trim()}" were found among the eligible products.`);
          setGenerating(false);
          return;
        }
      }

      // Chunk into batches of 50
      const batches: ProductRow[][] = [];
      for (let i = 0; i < targets.length; i += BATCH_SIZE) {
        batches.push(targets.slice(i, i + BATCH_SIZE));
      }
      setProgress({ done: 0, total: batches.length });

      const { failures, totalSaved } = await runBatches(batches);

      if (totalSaved > 0) {
        await supabase.from('ai_usage').insert({
          workspace_id: workspaceId,
          kind: 'suggestion',
          product_count: targets.length,
        });
        if (genCapRef.current) await incrementUsage(genCapRef.current, 'ai_suggestions_this_month', totalSaved);
      }
      finishRun(failures, totalSaved);
    } catch (e) {
      setGenError(e instanceof Error ? e.message : 'Something went wrong during generation.');
      setGenerating(false);
    }
  }

  function finishRun(failures: BatchFailure[], totalSaved: number) {
    if (failures.length > 0) {
      setFailedBatches(failures);
      setGenError(
        `${failures.length} of ${progress.total || failures.length} batch${failures.length === 1 ? '' : 'es'} failed. ` +
          `Your successfully generated suggestions are saved. You can retry the failed batches.`
      );
      setGenerating(false);
      loadContext();
      return;
    }
    setGenNotice(
      totalSaved > 0
        ? `${totalSaved} suggestion${totalSaved === 1 ? '' : 's'} saved and waiting in the Sandbox.`
        : 'The AI returned no changes for these products — they may already meet best-practice standards.'
    );
    setGenerating(false);
    loadContext();
  }

  if (productCount === 0 && !generating) {
    return (
      <div className="mx-auto max-w-2xl">
        <div className="card p-12 text-center">
          <Sparkles className="mx-auto h-10 w-10 text-warm-300" />
          <h1 className="mt-4 text-xl font-semibold text-warm-950">No catalogue yet</h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-warm-600">
            The AI Repair Lab improves products from your imported catalogue. Upload a catalogue first.
          </p>
          <Link to="/app/catalogue" className="btn-primary mt-6">Go to Catalogue</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold text-warm-950">AI Repair Lab</h1>
          <p className="mt-1 text-sm text-warm-500">
            Safe, reviewable suggestions — originals are never overwritten and nothing changes without your approval.
          </p>
        </div>
        {pendingCount > 0 && (
          <Link to="/app/sandbox" className="btn-secondary">
            Review {pendingCount} pending <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </div>

      {aiConfigured === null && (
        <div className="mt-6 card p-6">
          <Loader2 className="h-5 w-5 animate-spin text-warm-400" />
          <p className="mt-2 text-sm text-warm-600">Checking AI provider status…</p>
        </div>
      )}

      {aiConfigured === false && (
        <div className="mt-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <p className="text-sm font-medium text-amber-900">AI provider not connected</p>
            <p className="mt-1 text-sm text-amber-800">
              Live AI suggestions need an AI provider account and key, configured server-side by the platform
              administrator. Until then, no suggestions can be generated — this is stated honestly rather than
              simulated. Every other part of the app keeps working: the catalogue, Feed Doctor audits and the
              Sandbox all function without AI.
            </p>
          </div>
        </div>
      )}

      {aiConfigured === true && (
        <div className="card mt-6 p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-warm-900">Generation settings</h2>
            {aiProvider && (
              <span className="badge bg-sage-100 text-[11px] text-sage-800">Provider: {aiProvider}</span>
            )}
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="tone">Brand tone</label>
              <select id="tone" className="input" value={tone} onChange={(e) => setTone(e.target.value)}>
                {['professional', 'friendly', 'premium', 'playful', 'technical'].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="lang">Language</label>
              <select id="lang" className="input" value={language} onChange={(e) => setLanguage(e.target.value)}>
                {['English', 'German', 'French', 'Spanish', 'Dutch'].map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="custom">Custom instructions (optional)</label>
              <textarea
                id="custom"
                className="input min-h-20"
                placeholder="e.g. Always include the brand at the start of titles. Avoid the word 'cheap'."
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="scope">Scope</label>
              <select id="scope" className="input" value={scope} onChange={(e) => setScope(e.target.value as 'all' | 'category')}>
                <option value="all">All products with automatable findings</option>
                <option value="category">Specific product type / category</option>
              </select>
            </div>
            {scope === 'category' && (
              <div>
                <label className="label" htmlFor="cat">Product type contains</label>
                <input id="cat" className="input" value={categoryQuery} onChange={(e) => setCategoryQuery(e.target.value)} placeholder="e.g. apparel" />
              </div>
            )}
          </div>

          {generating && progress.total > 0 && (
            <div className="mt-5 rounded-xl border border-warm-200 bg-warm-50 px-4 py-3">
              <div className="flex items-center justify-between text-sm text-warm-700">
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Batch {Math.min(progress.done + 1, progress.total)} of {progress.total}
                </span>
                <span className="text-xs text-warm-500">
                  {progress.done} of {progress.total} batches complete
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-warm-200">
                <div
                  className="h-full rounded-full bg-aubergine-600 transition-all duration-300"
                  style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
                />
                </div>
            </div>
          )}

          {genError && (
            <div className="mt-5 flex items-start gap-2 rounded-xl border border-coral-200 bg-coral-50 px-4 py-3 text-sm text-coral-800">
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{genError}</span>
              {failedBatches.length > 0 && !generating && (
                <button
                  className="ml-auto flex shrink-0 items-center gap-1 font-medium underline"
                  onClick={() => handleGenerate(failedBatches)}
                >
                  <RotateCw className="h-3.5 w-3.5" /> Retry failed batches
                </button>
              )}
            </div>
          )}
          {genNotice && (
            <div className="mt-5 flex items-start gap-2 rounded-xl border border-sage-200 bg-sage-50 px-4 py-3 text-sm text-sage-800">
              <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{genNotice}</span>
            </div>
          )}

          <div className="mt-6 flex items-center justify-between">
            <p className="text-xs text-warm-500">
              The AI never invents GTINs, MPNs, prices, materials or certifications. When information is missing,
              it flags what is missing instead of guessing. Large catalogues are processed in batches of 50 with
              progress tracking, error handling, and per-batch retry.
            </p>
            <button className="btn-primary shrink-0" onClick={() => handleGenerate()} disabled={generating || noFindings}>
              {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              {generating ? 'Generating…' : 'Generate Suggestions'}
            </button>
          </div>
          {noFindings && (
            <p className="mt-3 text-xs text-amber-700">
              Run the Feed Doctor first — suggestions are generated from its findings.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
