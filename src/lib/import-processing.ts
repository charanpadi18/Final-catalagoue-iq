import { parseCsv, readFileAsText, detectEncodingIssue, MAX_FILE_BYTES, MAX_ROWS, type ParsedCsv } from './csv';

export const CANONICAL_FIELDS = [
  { key: 'external_id', label: 'Product ID', required: false },
  { key: 'sku', label: 'SKU', required: false },
  { key: 'item_group_id', label: 'Item group ID (variants)', required: false },
  { key: 'title', label: 'Title', required: true },
  { key: 'description', label: 'Description', required: false },
  { key: 'brand', label: 'Brand', required: false },
  { key: 'gtin', label: 'GTIN', required: false },
  { key: 'mpn', label: 'MPN', required: false },
  { key: 'google_product_category', label: 'Google product category', required: false },
  { key: 'product_type', label: 'Product type', required: false },
  { key: 'price', label: 'Price', required: true },
  { key: 'sale_price', label: 'Sale price', required: false },
  { key: 'currency', label: 'Currency', required: false },
  { key: 'availability', label: 'Availability', required: false },
  { key: 'condition', label: 'Condition', required: false },
  { key: 'image_url', label: 'Image URL', required: false },
  { key: 'product_url', label: 'Product URL', required: false },
] as const;

export type FieldKey = (typeof CANONICAL_FIELDS)[number]['key'];
export type ColumnMapping = Partial<Record<FieldKey, string>>; // field -> csv header

const ALIASES: Record<FieldKey, string[]> = {
  external_id: ['id', 'product id', 'productid', 'item id', 'unique id'],
  sku: ['sku', 'item sku', 'code', 'item code'],
  item_group_id: ['item group id', 'group id', 'handle', 'variant id', 'parent id'],
  title: ['title', 'name', 'product name', 'product title'],
  description: ['description', 'body', 'body html', 'product description', 'details'],
  brand: ['brand', 'vendor', 'manufacturer', 'maker'],
  gtin: ['gtin', 'ean', 'upc', 'barcode', 'barcode (ean or upc or isbn)'],
  mpn: ['mpn', 'part number', 'manufacturer part number'],
  google_product_category: ['google product category', 'google category', 'gpc'],
  product_type: ['product type', 'type', 'category', 'collection'],
  price: ['price', 'regular price', 'base price', 'amount', 'cost (price)'],
  sale_price: ['sale price', 'sale', 'discounted price', 'special price'],
  currency: ['currency', 'currency code'],
  availability: ['availability', 'stock', 'in stock', 'stock status', 'inventory'],
  condition: ['condition'],
  image_url: ['image url', 'image', 'image link', 'image src', 'featured image', 'photo'],
  product_url: ['product url', 'link', 'url', 'product link', 'landing page', 'page url'],
};

export function suggestMapping(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  const used = new Set<string>();
  for (const field of CANONICAL_FIELDS) {
    for (const alias of ALIASES[field.key]) {
      const match = headers.find(
        (h) => !used.has(h) && h.toLowerCase().trim() === alias
      );
      if (match) {
        mapping[field.key] = match;
        used.add(match);
        break;
      }
    }
  }
  // second pass: substring matches
  for (const field of CANONICAL_FIELDS) {
    if (mapping[field.key]) continue;
    for (const alias of ALIASES[field.key]) {
      const match = headers.find(
        (h) => !used.has(h) && h.toLowerCase().trim().includes(alias)
      );
      if (match) {
        mapping[field.key] = match;
        used.add(match);
        break;
      }
    }
  }
  return mapping;
}

export function validateMapping(mapping: ColumnMapping): string[] {
  const problems: string[] = [];
  const required = CANONICAL_FIELDS.filter((f) => f.required);
  for (const f of required) {
    if (!mapping[f.key]) problems.push(`"${f.label}" is required but not mapped.`);
  }
  const headerVals = Object.values(mapping).filter(Boolean) as string[];
  if (new Set(headerVals).size !== headerVals.length) {
    problems.push('Two or more fields are mapped to the same column.');
  }
  return problems;
}

export interface ImportRowResult {
  product: {
    external_id: string | null;
    sku: string | null;
    item_group_id: string | null;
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
    extra: Record<string, string>;
    original_data: Record<string, string>;
  } | null;
  error?: { row_number: number; column_name: string | null; raw_value: string | null; reason: string };
}

function normalizePrice(raw: string): { value: number | null; error?: string } {
  const cleaned = raw.replace(/[^0-9.,-]/g, '').replace(/,(?=\d{3}\b)/g, '');
  const normalized = cleaned.replace(',', '.');
  if (!normalized || normalized === '.') return { value: null, error: 'missing or unparseable' };
  const value = Number(normalized);
  if (Number.isNaN(value)) return { value: null, error: `"${raw}" is not a valid number` };
  if (value < 0) return { value: null, error: 'price cannot be negative' };
  return { value };
}

function normalizeAvailability(raw: string): string | null {
  const v = raw.toLowerCase().trim();
  if (['in stock', 'instock', 'available', 'yes', 'true', 'in_stock'].includes(v)) return 'in stock';
  if (['out of stock', 'outofstock', 'unavailable', 'no', 'false', 'sold out', 'oos'].includes(v)) return 'out of stock';
  if (['preorder', 'pre-order', 'backorder', 'back order'].includes(v)) return 'preorder';
  if (!v) return null;
  return v; // preserved as-is; Feed Doctor will flag unrecognized values
}

export interface ProcessResult {
  products: ImportRowResult['product'][];
  errors: ImportRowResult['error'][];
  duplicateSkus: string[];
}

export function processParsedCsv(
  parsed: ParsedCsv,
  mapping: ColumnMapping
): ProcessResult {
  const products: ImportRowResult['product'][] = [];
  const errors: ImportRowResult['error'][] = [];
  const skuSeen = new Map<string, number>();
  const duplicateSkus = new Set<string>();
  const mappedHeaders = new Set(Object.values(mapping).filter(Boolean) as string[]);

  parsed.rows.forEach((cells, idx) => {
    const rowNumber = idx + 2; // header is row 1
    const row: Record<string, string> = {};
    parsed.headers.forEach((h, i) => {
      row[h] = cells[i] ?? '';
    });

    const get = (key: FieldKey): string => {
      const header = mapping[key];
      return header ? (row[header] ?? '').trim() : '';
    };

    const title = get('title');
    if (!title) {
      errors.push({
        row_number: rowNumber,
        column_name: mapping.title ?? null,
        raw_value: title || null,
        reason: 'Required field "Title" is empty — row skipped.',
      });
      return;
    }

    const priceRaw = get('price');
    const price = normalizePrice(priceRaw);
    if (price.error) {
      errors.push({
        row_number: rowNumber,
        column_name: mapping.price ?? null,
        raw_value: priceRaw || null,
        reason: `Price ${price.error} — row skipped.`,
      });
      return;
    }
    if (price.value === null) {
      errors.push({
        row_number: rowNumber,
        column_name: mapping.price ?? null,
        raw_value: priceRaw || null,
        reason: 'Price is required but missing — row skipped.',
      });
      return;
    }

    let salePrice: number | null = null;
    const saleRaw = get('sale_price');
    if (saleRaw) {
      const sale = normalizePrice(saleRaw);
      if (sale.error || sale.value === null) {
        errors.push({
          row_number: rowNumber,
          column_name: mapping.sale_price ?? null,
          raw_value: saleRaw,
          reason: `Sale price ${sale.error ?? 'missing'} — sale price ignored for this row (product still imported).`,
        });
      } else {
        salePrice = sale.value;
      }
    }

    const sku = get('sku') || null;
    if (sku) {
      const key = sku.toLowerCase();
      if (skuSeen.has(key)) {
        duplicateSkus.add(sku);
        errors.push({
          row_number: rowNumber,
          column_name: mapping.sku ?? null,
          raw_value: sku,
          reason: `Duplicate SKU (first seen on row ${skuSeen.get(key)}) — imported and flagged, not removed.`,
        });
      } else {
        skuSeen.set(key, rowNumber);
      }
    }

    const extra: Record<string, string> = {};
    for (const h of parsed.headers) {
      if (!mappedHeaders.has(h) && (row[h] ?? '').trim()) {
        extra[h] = row[h];
      }
    }

    products.push({
      external_id: get('external_id') || null,
      sku,
      item_group_id: get('item_group_id') || null,
      title,
      description: get('description') || null,
      brand: get('brand') || null,
      gtin: get('gtin') || null,
      mpn: get('mpn') || null,
      google_product_category: get('google_product_category') || null,
      product_type: get('product_type') || null,
      price: price.value,
      sale_price: salePrice,
      currency: get('currency') ? get('currency').toUpperCase() : null,
      availability: normalizeAvailability(get('availability')),
      condition: get('condition') ? get('condition').toLowerCase() : null,
      image_url: get('image_url') || null,
      product_url: get('product_url') || null,
      extra,
      original_data: row,
    });
  });

  return { products, errors, duplicateSkus: [...duplicateSkus] };
}

export interface UploadValidation {
  ok: boolean;
  message?: string;
  parsed?: ParsedCsv;
  text?: string;
}

export async function validateAndParseUpload(file: File): Promise<UploadValidation> {
  const name = file.name.toLowerCase();
  if (!name.endsWith('.csv')) {
    if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
      return { ok: false, message: 'XLSX files are not supported yet — please save your catalogue as CSV and try again.' };
    }
    return { ok: false, message: 'Unsupported file type. Please upload a .csv file.' };
  }
  if (file.size === 0) {
    return { ok: false, message: 'The file is empty.' };
  }
  if (file.size > MAX_FILE_BYTES) {
    return {
      ok: false,
      message: `The file is too large (${(file.size / 1024 / 1024).toFixed(1)} MB). The limit is ${MAX_FILE_BYTES / 1024 / 1024} MB.`,
    };
  }
  let text: string;
  try {
    text = await readFileAsText(file);
  } catch {
    return { ok: false, message: 'The file could not be read. It may be corrupted or use an unusual encoding.' };
  }
  if (detectEncodingIssue(text)) {
    return {
      ok: false,
      message: 'The file contains characters that could not be decoded. Please re-save it as UTF-8 CSV and try again.',
    };
  }
  const parsed = parseCsv(text);
  if (parsed.headers.length === 0) {
    return { ok: false, message: parsed.parseErrors[0] ?? 'No headers could be read from the file.' };
  }
  if (parsed.rows.length === 0) {
    return { ok: false, message: 'The file has a header row but no product rows.' };
  }
  return { ok: true, parsed, text };
}
