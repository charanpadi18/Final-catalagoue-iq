/*
Builds and validates a bulk product-cost import plan from parsed CSV rows.
Pure logic so it can be unit-tested without a database or browser.
*/
import { parseCsv } from './csv';
import { COST_FIELDS, type CostRow, type ProductForProfit } from './profit-calc';

export type IdentifierKey = 'sku' | 'id';

export interface ImportPlanRow {
  rowIndex: number; // 1-based CSV row number (2+ after the header)
  identifier: string;
  productId: string | null;
  title: string | null;
  values: Partial<Record<string, number | null>>;
  errors: string[];
  isUpdate: boolean;
}

export interface ImportPlan {
  identifierKey: IdentifierKey;
  rows: ImportPlanRow[];
  matchedCount: number;
  unmatchedCount: number;
  duplicateIdentifiers: string[];
  invalidRowCount: number;
  missingIdentifierColumn: boolean;
}

export const IDENTIFIER_LABELS: Record<IdentifierKey, string> = {
  sku: 'SKU',
  id: 'Product ID',
};

function toNumber(raw: string | undefined): number | null | undefined {
  // undefined = column absent; null = empty cell (unknown, never zero);
  // number = parsed value. Throws on invalid values.
  if (raw === undefined) return undefined;
  const s = raw.trim();
  if (s === '') return null;
  if (!/^-?\d+(\.\d+)?$/.test(s)) throw new Error(`"${raw}" is not a number`);
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) throw new Error(`"${raw}" must be a non-negative number`);
  return n;
}

export function buildImportPlan(
  csvText: string,
  identifierKey: IdentifierKey,
  catalogue: ProductForProfit[],
  existingCosts: Map<string, CostRow>
): ImportPlan {
  const parsed = parseCsv(csvText);
  const headers = parsed.headers.map((h) => h.toLowerCase().trim());
  const idIdx = headers.indexOf(identifierKey);
  const empty: ImportPlan = {
    identifierKey,
    rows: [],
    matchedCount: 0,
    unmatchedCount: 0,
    duplicateIdentifiers: [],
    invalidRowCount: 0,
    missingIdentifierColumn: false,
  };
  if (idIdx === -1) return { ...empty, missingIdentifierColumn: true };

  const catalogueIndex = new Map<string, ProductForProfit>();
  for (const p of catalogue) {
    const key = identifierKey === 'sku' ? p.sku?.toLowerCase() : p.id;
    if (key) catalogueIndex.set(key, p);
  }

  const costCols = new Map<number, string>();
  for (const f of COST_FIELDS) {
    const i = headers.indexOf(f.key);
    if (i !== -1) costCols.set(i, f.key);
  }
  const curIdx = headers.indexOf('currency');

  const rows: ImportPlanRow[] = [];
  const seen = new Map<string, number[]>();
  let matched = 0;

  for (let r = 0; r < parsed.rows.length; r++) {
    const row = parsed.rows[r];
    const identifier = (row[idIdx] ?? '').trim();
    const errors: string[] = [];
    const values: Partial<Record<string, number | null>> = {};

    if (!identifier) {
      errors.push(`Row is missing a ${IDENTIFIER_LABELS[identifierKey]}.`);
      rows.push({ rowIndex: r + 2, identifier: '', productId: null, title: null, values, errors, isUpdate: false });
      continue;
    }
    const low = identifier.toLowerCase();
    const idxs = seen.get(low) ?? [];
    idxs.push(r + 2);
    seen.set(low, idxs);

    const product = catalogueIndex.get(low);
    if (!product) {
      rows.push({
        rowIndex: r + 2,
        identifier,
        productId: null,
        title: null,
        values,
        errors: [`${IDENTIFIER_LABELS[identifierKey]} "${identifier}" not found in your catalogue.`],
        isUpdate: false,
      });
      continue;
    }
    matched++;

    for (const [colIdx, key] of costCols) {
      try {
        const v = toNumber(row[colIdx]);
        if (v !== undefined) values[key] = v;
      } catch (e) {
        errors.push(`${COST_FIELDS.find((f) => f.key === key)?.label ?? key}: ${(e as Error).message}.`);
      }
    }

    const existing = existingCosts.get(product.id);
    rows.push({
      rowIndex: r + 2,
      identifier,
      productId: product.id,
      title: product.title ?? null,
      values,
      errors,
      isUpdate: !!existing,
    });
  }

  return {
    identifierKey,
    rows,
    matchedCount: matched,
    unmatchedCount: rows.filter((r) => !r.productId && r.identifier !== '').length,
    duplicateIdentifiers: [...seen.entries()].filter(([, idxs]) => idxs.length > 1).map(([id]) => id),
    invalidRowCount: rows.filter((r) => r.productId !== null && r.errors.length > 0).length,
    missingIdentifierColumn: false,
  };
}

export interface PlannedCostWrite {
  workspaceId: string;
  organizationId: string;
  productId: string;
  existingId: string | null;
  values: Partial<Record<string, number | null>>;
  currency: string;
  changes: Record<string, { from: unknown; to: unknown }>;
}

/** Turns validated plan rows into database writes; skips rows with errors or untouched values. */
export function planToWrites(
  plan: ImportPlan,
  catalogue: ProductForProfit[],
  existingCosts: Map<string, CostRow>,
  workspaceId: string,
  organizationId: string,
  currencyByProduct: Map<string, string>
): PlannedCostWrite[] {
  const byId = new Map(catalogue.map((p) => [p.id, p]));
  const writes: PlannedCostWrite[] = [];
  for (const row of plan.rows) {
    if (!row.productId || row.errors.length > 0) continue;
    const product = byId.get(row.productId);
    if (!product) continue;
    const existing = existingCosts.get(row.productId);
    if (Object.keys(row.values).length === 0) continue; // nothing in this row
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    if (existing) {
      for (const [key, v] of Object.entries(row.values)) {
        const before = existing[key as keyof CostRow] ?? null;
        if (v !== undefined && (before ?? null) !== v) changes[key] = { from: before, to: v };
      }
      if (Object.keys(changes).length === 0) continue; // no actual change
    }
    writes.push({
      workspaceId,
      organizationId,
      productId: row.productId,
      existingId: existing?.id ?? null,
      values: row.values,
      currency: (currencyByProduct.get(row.productId) || 'USD').toUpperCase(),
      changes,
    });
  }
  return writes;
}
