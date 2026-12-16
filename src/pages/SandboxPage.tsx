import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FlaskConical,
  CircleCheck,
  CircleAlert,
  History,
  Loader2,
  RotateCcw,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { supabase } from '@/lib/supabase';

interface SuggestionRow {
  id: string;
  product_id: string;
  field: string;
  original_value: string | null;
  proposed_value: string;
  edited_value: string | null;
  reason: string;
  confidence: string;
  status: string;
  benefit: string | null;
  missing_info: string[];
  decided_at: string | null;
  created_at: string;
  evidence: Record<string, unknown>;
}

interface ProductTitle {
  id: string;
  title: string | null;
  sku: string | null;
}

function diffHighlight(original: string, proposed: string) {
  // simple word-level diff rendering
  const a = original.split(/(\s+)/);
  const b = proposed.split(/(\s+)/);
  const setA = new Set(a);
  return b.map((w, i) => {
    const isAdd = !setA.has(w) && w.trim().length > 0;
    return (
      <span key={i} className={isAdd ? 'rounded bg-sage-100 font-medium text-sage-800' : ''}>
        {w}
      </span>
    );
  });
}

export default function SandboxPage() {
  const { activeWorkspace, user } = useAuth();
  const workspaceId = activeWorkspace?.id;

  const [suggestions, setSuggestions] = useState<SuggestionRow[]>([]);
  const [products, setProducts] = useState<Map<string, ProductTitle>>(new Map());
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [statusFilter, setStatusFilter] = useState('pending');
  const [fieldFilter, setFieldFilter] = useState('');
  const [confidenceFilter, setConfidenceFilter] = useState('');
  const [editing, setEditing] = useState<{ id: string; value: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!workspaceId) return;
    setLoading(true);
    const { data } = await supabase
      .from('ai_suggestions')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(500);
    setSuggestions(data ?? []);

    const productIds = [...new Set((data ?? []).map((s) => s.product_id))];
    if (productIds.length > 0) {
      const { data: prods } = await supabase
        .from('products')
        .select('id, title, sku')
        .in('id', productIds);
      const map = new Map((prods ?? []).map((p) => [p.id, p]));
      setProducts(map);
    }
    setLoading(false);
  }, [workspaceId]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(
    () =>
      suggestions.filter(
        (s) =>
          (!statusFilter || s.status === statusFilter) &&
          (!fieldFilter || s.field === fieldFilter) &&
          (!confidenceFilter || s.confidence === confidenceFilter)
      ),
    [suggestions, statusFilter, fieldFilter, confidenceFilter]
  );

  async function decide(s: SuggestionRow, action: 'approve' | 'reject', editedValue?: string) {
    if (!workspaceId || !user) return;
    setBusy(true);
    setNotice(null);

    const finalValue = editedValue ?? s.edited_value ?? s.proposed_value;
    const newStatus = action === 'approve' ? 'approved' : 'rejected';

    const { error: updErr } = await supabase
      .from('ai_suggestions')
      .update({
        status: newStatus,
        edited_value: editedValue ?? s.edited_value,
        decided_by: user.id,
        decided_at: new Date().toISOString(),
      })
      .eq('id', s.id);

    if (updErr) {
      setNotice(`Could not save the decision: ${updErr.message}`);
      setBusy(false);
      return;
    }

    if (action === 'approve') {
      // Apply approved change to products.current_data + the normalized column, preserving original_data
      const product = products.get(s.product_id);
      const original = s.original_value ?? '';
      const { data: prod } = await supabase
        .from('products')
        .select('current_data, original_data')
        .eq('id', s.product_id)
        .maybeSingle();

      if (prod) {
        const currentData = { ...(prod.current_data ?? {}) };
        currentData[s.field] = finalValue;
        const colUpdate: Record<string, unknown> = { current_data: currentData };
        if (s.field === 'title') colUpdate.title = finalValue;
        if (s.field === 'description') colUpdate.description = finalValue;
        await supabase.from('products').update(colUpdate).eq('id', s.product_id);

        await supabase.from('product_change_events').insert({
          workspace_id: workspaceId,
          suggestion_id: s.id,
          product_id: s.product_id,
          action: editedValue ? 'edited_approval' : 'approved',
          field: s.field,
          old_value: original,
          new_value: finalValue,
          actor: user.id,
        });
        void product;
      }
    }

    setBusy(false);
    load();
  }

  async function bulk(action: 'approve' | 'reject') {
    const targets = filtered.filter((s) => s.status === 'pending' && selected.has(s.id));
    for (const t of targets) {
      await decide(t, action);
    }
    setSelected(new Set());
  }

  async function revert(s: SuggestionRow) {
    if (!workspaceId || !user) return;
    setBusy(true);
    const { data: prod } = await supabase
      .from('products')
      .select('current_data, original_data')
      .eq('id', s.product_id)
      .maybeSingle();

    if (prod) {
      const originalValue = (prod.original_data ?? {})[s.field] ?? s.original_value ?? '';
      const currentData = { ...(prod.current_data ?? {}) };
      currentData[s.field] = originalValue;
      const colUpdate: Record<string, unknown> = { current_data: currentData };
      if (s.field === 'title') colUpdate.title = originalValue;
      if (s.field === 'description') colUpdate.description = originalValue;
      await supabase.from('products').update(colUpdate).eq('id', s.product_id);

      await supabase.from('product_change_events').insert({
        workspace_id: workspaceId,
        suggestion_id: s.id,
        product_id: s.product_id,
        action: 'reverted',
        field: s.field,
        old_value: s.edited_value ?? s.proposed_value,
        new_value: originalValue,
        actor: user.id,
      });
    }

    await supabase
      .from('ai_suggestions')
      .update({ status: 'reverted' })
      .eq('id', s.id);

    setBusy(false);
    load();
  }

  const pending = suggestions.filter((s) => s.status === 'pending');
  const fields = [...new Set(suggestions.map((s) => s.field))];
  const confidences = ['high', 'medium', 'low'];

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
          <h1 className="text-2xl font-semibold text-warm-950">Sandbox</h1>
          <p className="mt-1 text-sm text-warm-500">
            Review AI suggestions. Original data is never overwritten and only approved changes reach the corrected export.
          </p>
        </div>
        {pending.length > 0 && (
          <div className="flex gap-2">
            <button className="btn-secondary" onClick={() => bulk('reject')} disabled={busy || selected.size === 0}>
              <CircleAlert className="h-4 w-4" /> Reject selected ({selected.size})
            </button>
            <button className="btn-primary" onClick={() => bulk('approve')} disabled={busy || selected.size === 0}>
              <CircleCheck className="h-4 w-4" /> Approve selected ({selected.size})
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div className="mt-4 rounded-xl border border-coral-200 bg-coral-50 px-4 py-3 text-sm text-coral-800">
          {notice}
        </div>
      )}

      {suggestions.length === 0 ? (
        <div className="card mt-8 p-12 text-center">
          <FlaskConical className="mx-auto h-10 w-10 text-warm-300" />
          <h2 className="mt-4 font-semibold text-warm-900">No suggestions yet</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-warm-600">
            Generate AI suggestions in the Repair Lab, then review each one here before anything changes.
          </p>
          <Link to="/app/ai-repair" className="btn-primary mt-6">
            Open AI Repair Lab <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <>
          {/* Filters */}
          <div className="mt-6 flex flex-wrap gap-3">
            <select className="input max-w-44" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              {['pending', 'approved', 'rejected', 'reverted'].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <select className="input max-w-36" value={fieldFilter} onChange={(e) => setFieldFilter(e.target.value)}>
              <option value="">All fields</option>
              {fields.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
            <select className="input max-w-36" value={confidenceFilter} onChange={(e) => setConfidenceFilter(e.target.value)}>
              <option value="">All confidence</option>
              {confidences.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          <div className="mt-4 space-y-4">
            {filtered.slice(0, 50).map((s) => {
              const product = products.get(s.product_id);
              const original = s.original_value ?? '';
              const proposed = s.edited_value ?? s.proposed_value;
              return (
                <div key={s.id} className="card p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-warm-900">{product?.title ?? 'Product'}</p>
                      <p className="text-xs text-warm-500">
                        {product?.sku ? `SKU ${product.sku} · ` : ''}field: {s.field} · confidence: {s.confidence}
                      </p>
                    </div>
                    {s.status === 'pending' && (
                      <label className="flex shrink-0 items-center gap-2 text-xs text-warm-600">
                        <input
                          type="checkbox"
                          checked={selected.has(s.id)}
                          onChange={(e) => {
                            const next = new Set(selected);
                            if (e.target.checked) next.add(s.id);
                            else next.delete(s.id);
                            setSelected(next);
                          }}
                        />
                        Select
                      </label>
                    )}
                    {s.status !== 'pending' && (
                      <span className={`badge shrink-0 ${s.status === 'approved' ? 'bg-sage-100 text-sage-800' : s.status === 'rejected' ? 'bg-coral-100 text-coral-800' : 'bg-warm-100 text-warm-700'}`}>
                        {s.status}
                      </span>
                    )}
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-warm-200 bg-warm-50 p-3">
                      <p className="text-xs font-medium text-warm-500">Original</p>
                      <p className="mt-1 text-sm text-warm-800">{original || '—'}</p>
                    </div>
                    <div className="rounded-xl border border-sage-200 bg-sage-50 p-3">
                      <p className="text-xs font-medium text-sage-700">Suggested (differences highlighted)</p>
                      <p className="mt-1 text-sm text-warm-900">
                        {s.field === 'title' ? diffHighlight(original, proposed) : proposed}
                      </p>
                    </div>
                  </div>

                  <p className="mt-3 text-sm text-warm-600"><strong>Reason:</strong> {s.reason}</p>
                  {s.benefit && <p className="mt-1 text-sm text-warm-600"><strong>Benefit:</strong> {s.benefit}</p>}
                  {s.missing_info.length > 0 && (
                    <p className="mt-1 text-sm text-amber-700">
                      <strong>Missing information:</strong> {s.missing_info.join(', ')} — please supply this rather than relying on invented values.
                    </p>
                  )}

                  {editing?.id === s.id ? (
                    <div className="mt-3">
                      <label className="label" htmlFor={`edit-${s.id}`}>Edited value</label>
                      <textarea
                        id={`edit-${s.id}`}
                        className="input min-h-20"
                        value={editing.value}
                        onChange={(e) => setEditing({ id: s.id, value: e.target.value })}
                      />
                      <div className="mt-2 flex gap-2">
                        <button className="btn-primary" disabled={busy} onClick={() => { decide(s, 'approve', editing.value); setEditing(null); }}>
                          Approve edited
                        </button>
                        <button className="btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
                      </div>
                    </div>
                  ) : (
                    s.status === 'pending' && (
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button className="btn-primary" disabled={busy} onClick={() => decide(s, 'approve')}>
                          <CircleCheck className="h-4 w-4" /> Approve
                        </button>
                        <button className="btn-secondary" disabled={busy} onClick={() => decide(s, 'reject')}>
                          <CircleAlert className="h-4 w-4" /> Reject
                        </button>
                        <button className="btn-secondary" disabled={busy} onClick={() => setEditing({ id: s.id, value: s.proposed_value })}>
                          Edit before approving
                        </button>
                      </div>
                    )
                  )}
                  {s.status === 'approved' && (
                    <button className="btn-ghost mt-3" disabled={busy} onClick={() => revert(s)}>
                      <RotateCcw className="h-4 w-4" /> Revert to original
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Change history */}
      <ChangeHistory workspaceId={workspaceId} />
    </div>
  );
}

function ChangeHistory({ workspaceId }: { workspaceId?: string }) {
  const [events, setEvents] = useState<{
    id: string;
    action: string;
    field: string;
    old_value: string | null;
    new_value: string | null;
    created_at: string;
    product_id: string;
  }[]>([]);

  useEffect(() => {
    if (!workspaceId) return;
    supabase
      .from('product_change_events')
      .select('id, action, field, old_value, new_value, created_at, product_id')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data }) => setEvents(data ?? []));
  }, [workspaceId]);

  if (events.length === 0) return null;

  return (
    <div className="mt-10">
      <h2 className="flex items-center gap-2 font-semibold text-warm-900">
        <History className="h-4 w-4" /> Change history (immutable)
      </h2>
      <div className="card mt-3 divide-y divide-warm-200">
        {events.map((e) => (
          <div key={e.id} className="flex items-center justify-between gap-4 p-4 text-sm">
            <div className="min-w-0">
              <p className="font-medium text-warm-900">
                {e.action === 'approved' ? 'Approved' : e.action === 'edited_approval' ? 'Approved (edited)' : 'Reverted'} — {e.field}
              </p>
              <p className="mt-0.5 truncate text-xs text-warm-500">
                “{e.old_value ?? ''}” → “{e.new_value ?? ''}”
              </p>
            </div>
            <span className="shrink-0 text-xs text-warm-500">{new Date(e.created_at).toLocaleString()}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
