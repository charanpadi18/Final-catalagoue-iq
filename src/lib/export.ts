import { CANONICAL_FIELDS } from './import-processing';

export type ExportRow = Record<string, string | number | null>;

export function csvCell(value: string | number | null): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  // Formula-injection protection: prefix cells that could be read as formulas
  const dangerous = /^[=+\-@\t\r]/.test(str);
  if (dangerous) return `'${str.replace(/"/g, '""')}`;
  return `"${str.replace(/"/g, '""')}"`;
}

export function toCsv(headers: string[], rows: ExportRow[]): string {
  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => csvCell(row[h] ?? null)).join(','));
  }
  return lines.join('\r\n');
}

export function downloadCsv(fileName: string, csv: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export const PRODUCT_EXPORT_HEADERS = CANONICAL_FIELDS.map((f) => f.label);

export function productToExportRow(p: {
  external_id: string | null;
  sku: string | null;
  title: string | null;
  description: string | null;
  brand: string | null;
  gtin: string | null;
  mpn: string | null;
  google_product_category: string | null;
  product_type: string | null;
  price: number | null;
  sale_price: number | null;
  currency: string | null;
  availability: string | null;
  condition: string | null;
  image_url: string | null;
  product_url: string | null;
}): ExportRow {
  return {
    'Product ID': p.external_id,
    'SKU': p.sku,
    'Title': p.title,
    'Description': p.description,
    'Brand': p.brand,
    'GTIN': p.gtin,
    'MPN': p.mpn,
    'Google product category': p.google_product_category,
    'Product type': p.product_type,
    'Price': p.price,
    'Sale price': p.sale_price,
    'Currency': p.currency,
    'Availability': p.availability,
    'Condition': p.condition,
    'Image URL': p.image_url,
    'Product URL': p.product_url,
  };
}

export function originalDataToExportRow(original: Record<string, unknown>): ExportRow {
  const row: ExportRow = {};
  for (const [k, v] of Object.entries(original)) row[k] = typeof v === 'string' ? v : String(v ?? '');
  return row;
}

export function dynamicHeaders(rows: ExportRow[]): string[] {
  const set = new Set<string>();
  for (const r of rows) for (const k of Object.keys(r)) set.add(k);
  return [...set];
}
