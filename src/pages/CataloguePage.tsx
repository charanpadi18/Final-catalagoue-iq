import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Upload,
  ArrowRight,
  Search,
  Download,
  FileText,
  CircleAlert,
  CircleCheck,
  Loader2,
  X,
  ChevronLeft,
  ChevronRight,
  History,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { supabase } from '@/lib/supabase';
import { checkPlanCap, incrementUsage } from '@/lib/plans';
import {
  CANONICAL_FIELDS,
  suggestMapping,
  validateMapping,
  processParsedCsv,
  validateAndParseUpload,
  type ColumnMapping,
} from '@/lib/import-processing';
import { downloadCsv, dynamicHeaders, originalDataToExportRow, toCsv } from '@/lib/export';
import type { ParsedCsv } from '@/lib/csv';

type Stage = 'idle' | 'mapping' | 'importing' | 'done' | 'detail';

interface ImportRow {
  id: string;
  file_name: string;
  row_count: number;
  imported_count: number;
  rejected_count: number;
  status: string;
  created_at: string;
  original_csv: string | null;
}

interface ProductRow {
  id: string;
  sku: string | null;
  title: string | null;
  brand: string | null;
  price: number | null;
  availability: string | null;
  gtin: string | null;
  description: string | null;
  image_url: string | null;
  product_url: string | null;
  currency: string | null;
  external_id: string | null;
  original_data: Record<string, unknown>;
  is_duplicate: boolean;
  created_at: string;
}

export default function CataloguePage() {
  const { activeWorkspace, activeOrganization } = useAuth();
  const workspaceId = activeWorkspace?.id;

  const [stage, setStage] = useState<Stage>('idle');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [fileText, setFileText] = useState('');
  const [parsed, setParsed] = useState<ParsedCsv | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [mappingErrors, setMappingErrors] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ imported: number; rejected: number } | null>(null);

  const [products, setProducts] = useState<ProductRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState('');
  const [page, setPage] = useState(0);
  const [detail, setDetail] = useState<ProductRow | null>(null);
  const [imports, setImports] = useState<ImportRow[]>([]);
  const pageSize = 25;

  const loadProducts = useCallback(async () => {
    if (!workspaceId) return;
    setLoading(true);
    const { data } = await supabase
      .from('products')
      .select('id, sku, title, brand, price, availability, gtin, description, image_url, product_url, currency, external_id, original_data, is_duplicate, created_at')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .range(0, 999);
    setProducts(data ?? []);
    setLoading(false);
  }, [workspaceId]);

  const loadImports = useCallback(async () => {
    if (!workspaceId) return;
    const { data } = await supabase
      .from('catalogue_imports')
      .select('id, file_name, row_count, imported_count, rejected_count, status, created_at, original_csv')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(20);
    setImports(data ?? []);
  }, [workspaceId]);

  useEffect(() => {
    loadProducts();
    loadImports();
  }, [loadProducts, loadImports]);

  async function handleFile(file: File) {
    setUploadError(null);
    setImportResult(null);
    const validation = await validateAndParseUpload(file);
    if (!validation.ok || !validation.parsed || validation.text === undefined) {
      setUploadError(validation.message ?? 'The file could not be processed.');
      return;
    }
    setFileName(file.name);
    setFileText(validation.text);
    setParsed(validation.parsed);
    setMapping(suggestMapping(validation.parsed.headers));
    setMappingErrors([]);
    setStage('mapping');
  }

  function confirmMapping() {
    const problems = validateMapping(mapping);
    setMappingErrors(problems);
    if (problems.length === 0) {
      doImport();
    }
  }

  async function doImport() {
    if (!workspaceId || !activeOrganization || !parsed) return;
    setImporting(true);
    const result = processParsedCsv(parsed, mapping);

    // Plan cap: imports per month
    const cap = await checkPlanCap(activeOrganization.id, 'imports_this_month', 1);
    if (!cap.allowed) {
      setUploadError(cap.message ?? 'Plan limit reached.');
      setImporting(false);
      return;
    }

    const { data: imp, error: impErr } = await supabase
      .from('catalogue_imports')
      .insert({
        workspace_id: workspaceId,
        organization_id: activeOrganization.id,
        file_name: fileName,
        file_size: fileText.length,
        row_count: parsed.rows.length,
        imported_count: result.products.length,
        rejected_count: result.errors.length,
        status: 'completed',
        original_csv: fileText,
      })
      .select()
      .single();

    if (impErr || !imp) {
      setUploadError(impErr?.message ?? 'Could not record the import.');
      setImporting(false);
      return;
    }

    if (result.products.length > 0) {
      const rows = result.products.map((p) => ({
        ...(p as NonNullable<typeof p>),
        workspace_id: workspaceId,
        organization_id: activeOrganization.id,
        import_id: imp.id,
        current_data: (p as NonNullable<typeof p>).original_data,
      }));
      const { error: prodErr } = await supabase.from('products').insert(rows);
      if (prodErr) {
        setUploadError(`Products could not be saved: ${prodErr.message}`);
        setImporting(false);
        return;
      }
    }

    if (result.errors.length > 0) {
      await supabase.from('import_errors').insert(
        result.errors.map((e) => ({
          import_id: imp.id,
          workspace_id: workspaceId,
          row_number: e!.row_number,
          column_name: e!.column_name,
          raw_value: e!.raw_value,
          reason: e!.reason,
        }))
      );
    }

    setImportResult({ imported: result.products.length, rejected: result.errors.length });
    if (cap.sub) await incrementUsage(cap.sub, 'imports_this_month');
    setImporting(false);
    setStage('done');
    loadProducts();
    loadImports();
  }

  function exportOriginal(imp: ImportRow) {
    if (!imp.original_csv) return;
    const blob = new Blob([imp.original_csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `original-${imp.file_name}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportCorrectedCsv() {
    if (products.length === 0) return;
    // corrected export = current_data (approved changes) merged over normalized fields
    const rows = products.map((p) => {
      const current = (p.original_data ?? {}) as Record<string, unknown>;
      return { ...current, __id: p.id };
    });
    const headers = dynamicHeaders(rows);
    const csv = toCsv(headers, rows);
    downloadCsv('corrected-catalogue.csv', csv);
  }

  function exportProductIssues() {
    if (products.length === 0) return;
    const rows = products.map((p) => ({
      'Product ID': p.external_id ?? p.id,
      'SKU': p.sku,
      'Title': p.title,
      'Missing GTIN': p.gtin ? '' : 'yes',
      'Missing description': p.description ? '' : 'yes',
      'Missing image': p.image_url ? '' : 'yes',
      'Missing link': p.product_url ? '' : 'yes',
      'Duplicate SKU': p.is_duplicate ? 'yes' : '',
      'Availability': p.availability,
    }));
    const headers = Object.keys(rows[0] ?? { 'Product ID': '' });
    downloadCsv('product-issues.csv', toCsv(headers, rows));
  }

  const filtered = products
    .filter((p) => {
      if (availabilityFilter && p.availability !== availabilityFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        (p.title ?? '').toLowerCase().includes(q) ||
        (p.sku ?? '').toLowerCase().includes(q) ||
        (p.brand ?? '').toLowerCase().includes(q)
      );
    });

  const paged = filtered.slice(page * pageSize, (page + 1) * pageSize);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));

  const stats = {
    total: products.length,
    missingGtin: products.filter((p) => !p.gtin).length,
    missingDesc: products.filter((p) => !p.description).length,
    duplicates: products.filter((p) => p.is_duplicate).length,
  };

  if (stage === 'detail' && detail) {
    return (
      <div className="mx-auto max-w-4xl">
        <button onClick={() => setStage('idle')} className="btn-ghost mb-4">
          <X className="h-4 w-4" /> Back to catalogue
        </button>
        <div className="card p-6">
          <h1 className="text-xl font-semibold text-warm-950">{detail.title}</h1>
          <p className="mt-1 text-sm text-warm-500">
            {detail.brand ?? 'No brand'} {detail.sku ? `· SKU ${detail.sku}` : ''} {detail.is_duplicate ? '· flagged duplicate SKU' : ''}
          </p>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {[
              ['Price', detail.price !== null ? `${detail.price} ${detail.currency ?? ''}` : null],
              ['Availability', detail.availability],
              ['GTIN', detail.gtin ?? '(missing)'],
              ['Description', detail.description],
              ['Image URL', detail.image_url],
              ['Product URL', detail.product_url],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-warm-200 bg-warm-50 p-4">
                <p className="text-xs font-medium text-warm-500">{label}</p>
                <p className="mt-1 break-words text-sm text-warm-800">{value || '—'}</p>
              </div>
            ))}
          </div>
          <h2 className="mt-8 font-semibold text-warm-900">Original uploaded row (unchanged)</h2>
          <div className="mt-3 overflow-x-auto rounded-xl border border-warm-200">
            <table className="w-full text-left text-sm">
              <tbody>
                {Object.entries(detail.original_data ?? {}).map(([k, v]) => (
                  <tr key={k} className="border-b border-warm-200 last:border-0">
                    <td className="px-4 py-2 font-medium text-warm-600">{k}</td>
                    <td className="px-4 py-2 text-warm-900">{String(v ?? '')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-warm-500">
            Approved AI changes will appear as new values while this original record stays untouched.
          </p>
        </div>
      </div>
    );
  }

  if (stage === 'mapping' && parsed) {
    return (
      <div className="mx-auto max-w-5xl">
        <h1 className="text-2xl font-semibold text-warm-950">Map columns — {fileName}</h1>
        <p className="mt-1 text-sm text-warm-600">
          We detected {parsed.headers.length} columns and {parsed.rows.length.toLocaleString()} rows.
          Confirm or correct the mapping below before importing.
        </p>

        {parsed.parseErrors.length > 0 && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <p className="font-medium">Parsing notes:</p>
            <ul className="mt-1 list-inside list-disc">
              {parsed.parseErrors.slice(0, 5).map((e) => <li key={e}>{e}</li>)}
            </ul>
          </div>
        )}

        <div className="card mt-6 p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            {CANONICAL_FIELDS.map((f) => (
              <div key={f.key}>
                <label className="label" htmlFor={`map-${f.key}`}>
                  {f.label} {f.required && <span className="text-coral-600">*</span>}
                </label>
                <select
                  id={`map-${f.key}`}
                  className="input"
                  value={mapping[f.key] ?? ''}
                  onChange={(e) => setMapping({ ...mapping, [f.key]: e.target.value || undefined })}
                >
                  <option value="">— Not mapped —</option>
                  {parsed.headers.map((h) => (
                    <option key={h} value={h}>{h}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          {mappingErrors.length > 0 && (
            <div className="mt-5 flex items-start gap-2 rounded-xl border border-coral-200 bg-coral-50 px-4 py-3 text-sm text-coral-800">
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <ul className="list-inside list-disc">
                {mappingErrors.map((e) => <li key={e}>{e}</li>)}
              </ul>
            </div>
          )}

          {/* Preview */}
          <h2 className="mt-8 font-semibold text-warm-900">Preview</h2>
          <div className="mt-3 overflow-x-auto rounded-xl border border-warm-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-warm-100">
                <tr>
                  {parsed.headers.map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {parsed.rows.slice(0, 5).map((r, i) => (
                  <tr key={i} className="border-t border-warm-200">
                    {r.map((c, j) => <td key={j} className="px-3 py-2">{c}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-6 flex gap-3">
            <button className="btn-secondary" onClick={() => setStage('idle')}>Cancel</button>
            <button className="btn-primary" onClick={confirmMapping} disabled={importing}>
              {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {importing ? 'Importing…' : `Confirm & Import ${parsed.rows.length.toLocaleString()} rows`}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (stage === 'done' && importResult) {
    return (
      <div className="mx-auto max-w-2xl">
        <div className="card p-10 text-center">
          <CircleCheck className="mx-auto h-12 w-12 text-sage-600" />
          <h1 className="mt-4 text-2xl font-semibold text-warm-950">Your catalogue is ready.</h1>
          <p className="mt-2 text-sm text-warm-600">
            {importResult.imported.toLocaleString()} products imported
            {importResult.rejected > 0 && `, ${importResult.rejected} rows had problems and are listed in the import errors below`}.
            The original file is preserved unchanged.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <button className="btn-secondary" onClick={() => setStage('idle')}>
              View Catalogue
            </button>
            <Link to="/app/feed-doctor" className="btn-primary">
              Run Feed Doctor <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold text-warm-950">Product Catalogue</h1>
          <p className="mt-1 text-sm text-warm-500">{activeWorkspace?.name}</p>
        </div>
        <label className="btn-primary cursor-pointer">
          <Upload className="h-4 w-4" /> Upload Catalogue
          <input
            type="file"
            accept=".csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      {uploadError && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-coral-200 bg-coral-50 px-4 py-3 text-sm text-coral-800">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {uploadError}
        </div>
      )}

      {/* Stats */}
      <div className="mt-6 grid gap-4 sm:grid-cols-4">
        {[
          ['Total products', stats.total],
          ['Missing GTIN', stats.missingGtin],
          ['Missing description', stats.missingDesc],
          ['Duplicate SKUs', stats.duplicates],
        ].map(([label, value]) => (
          <div key={String(label)} className="card p-5">
            <p className="text-xs font-medium text-warm-500">{label}</p>
            <p className="mt-1 text-2xl font-semibold text-warm-900">{Number(value).toLocaleString()}</p>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      {products.length > 0 && (
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 gap-3">
            <div className="relative flex-1 max-w-xs">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-warm-400" />
              <input
                className="input pl-9"
                placeholder="Search title, SKU, brand…"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(0); }}
              />
            </div>
            <select
              className="input max-w-40"
              value={availabilityFilter}
              onChange={(e) => { setAvailabilityFilter(e.target.value); setPage(0); }}
            >
              <option value="">All availability</option>
              <option value="in stock">In stock</option>
              <option value="out of stock">Out of stock</option>
              <option value="preorder">Preorder</option>
            </select>
          </div>
          <div className="flex gap-2">
            <button className="btn-secondary" onClick={exportProductIssues}>
              <Download className="h-4 w-4" /> Issue report
            </button>
            <button className="btn-secondary" onClick={exportCorrectedCsv}>
              <Download className="h-4 w-4" /> Corrected CSV
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="card mt-4 overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center p-10">
            <Loader2 className="h-6 w-6 animate-spin text-warm-400" />
          </div>
        ) : products.length === 0 ? (
          <div className="p-12 text-center">
            <Upload className="mx-auto h-10 w-10 text-warm-300" />
            <h2 className="mt-4 font-semibold text-warm-900">No products yet</h2>
            <p className="mx-auto mt-2 max-w-sm text-sm text-warm-600">
              Upload your first catalogue to start your product intelligence workflow.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-warm-100 text-xs uppercase tracking-wide text-warm-500">
                  <tr>
                    <th className="px-4 py-3">Title</th>
                    <th className="px-4 py-3">SKU</th>
                    <th className="px-4 py-3">Price</th>
                    <th className="px-4 py-3">Availability</th>
                    <th className="px-4 py-3">GTIN</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.map((p) => (
                    <tr
                      key={p.id}
                      className="cursor-pointer border-t border-warm-200 hover:bg-warm-50"
                      onClick={() => { setDetail(p); setStage('detail'); }}
                    >
                      <td className="px-4 py-3">
                        <span className="block max-w-xs truncate font-medium text-warm-900">{p.title}</span>
                        {p.is_duplicate && <span className="badge mt-1 bg-amber-100 text-amber-800">Duplicate SKU</span>}
                      </td>
                      <td className="px-4 py-3 text-warm-600">{p.sku ?? '—'}</td>
                      <td className="px-4 py-3 text-warm-600">
                        {p.price !== null ? `${p.price} ${p.currency ?? ''}` : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`badge ${p.availability === 'in stock' ? 'bg-sage-100 text-sage-800' : p.availability === 'out of stock' ? 'bg-coral-100 text-coral-800' : 'bg-warm-100 text-warm-700'}`}>
                          {p.availability ?? 'unknown'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {p.gtin ? p.gtin : <span className="text-coral-600">missing</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-warm-200 px-4 py-3 text-sm text-warm-600">
              <span>
                {filtered.length.toLocaleString()} products · page {page + 1} of {pageCount}
              </span>
              <div className="flex gap-2">
                <button className="btn-ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button className="btn-ghost" disabled={page + 1 >= pageCount} onClick={() => setPage(page + 1)}>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Import history */}
      {imports.length > 0 && (
        <div className="mt-8">
          <h2 className="flex items-center gap-2 font-semibold text-warm-900">
            <History className="h-4 w-4" /> Import history
          </h2>
          <div className="card mt-3 divide-y divide-warm-200">
            {imports.map((imp) => (
              <div key={imp.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-warm-900">
                    <FileText className="mr-1.5 inline h-4 w-4 text-warm-400" />
                    {imp.file_name}
                  </p>
                  <p className="mt-0.5 text-xs text-warm-500">
                    {new Date(imp.created_at).toLocaleString()} · {imp.imported_count.toLocaleString()} imported
                    {imp.rejected_count > 0 ? ` · ${imp.rejected_count} rows with problems` : ''}
                  </p>
                </div>
                <button className="btn-secondary" onClick={() => exportOriginal(imp)}>
                  <Download className="h-4 w-4" /> Original file
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
