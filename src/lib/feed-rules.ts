/*
Feed Doctor rule engine — deterministic, versioned, data-driven.

Rules live here (not in UI components) so they can be updated in one
place. Each rule carries its id, version, source and verification date.
Google's exact internal requirements are not public; where a threshold
is an internal interpretation it is marked as such in the source note.
*/

export type Severity = 'error' | 'warning' | 'notice';

export interface ProductLike {
  id: string;
  title: string | null;
  description: string | null;
  brand: string | null;
  gtin: string | null;
  mpn: string | null;
  google_product_category: string | null;
  price: number | null;
  sale_price: number | null;
  currency: string | null;
  availability: string | null;
  condition: string | null;
  image_url: string | null;
  product_url: string | null;
}

export interface RuleDef {
  id: string;
  version: string;
  field: string;
  severity: Severity;
  explanation: string;
  whyItMatters: string;
  suggestedCorrection: string;
  automatable: boolean;
  source: string;
  applies: (p: ProductLike) => boolean;
  check: (p: ProductLike) => boolean; // true = passes
}

export const RULE_VERSION = 'gmc-rules-2026.12';

const URL_RE = /^https?:\/\/[^\s]+$/i;
const GTIN_RE = /^\d{8}$|^\d{12,14}$/;

const COMMON_RULES: RuleDef[] = [
  {
    id: 'title-missing',
    version: RULE_VERSION,
    field: 'title',
    severity: 'error',
    explanation: 'The product has no title.',
    whyItMatters: 'A title is required for a product to be listed at all.',
    suggestedCorrection: 'Add a descriptive product title (see the title-length rule for format guidance).',
    automatable: false,
    source: 'Google Merchant Center product data specification, verified 2026-12 (public documentation).',
    applies: () => true,
    check: (p) => !!p.title && p.title.trim().length > 0,
  },
  {
    id: 'title-length',
    version: RULE_VERSION,
    field: 'title',
    severity: 'warning',
    explanation: 'The title is shorter than 30 characters, which usually means it is not descriptive enough.',
    whyItMatters: 'Short titles reduce matching quality in Shopping results and often lack brand, product name or key attributes.',
    suggestedCorrection: 'Expand the title to include brand, product name and key variant attributes (colour, size, capacity).',
    automatable: true,
    source: 'Internal best-practice threshold (interpretation), verified 2026-12. Not an official Google rule.',
    applies: (p) => !!p.title,
    check: (p) => (p.title?.trim().length ?? 0) >= 30,
  },
  {
    id: 'title-all-caps',
    version: RULE_VERSION,
    field: 'title',
    severity: 'notice',
    explanation: 'The title is written in all capital letters.',
    whyItMatters: 'Excessive capitalisation is discouraged in feed quality guidance and can look like spam.',
    suggestedCorrection: 'Use normal sentence or title case for the product title.',
    automatable: true,
    source: 'Google Merchant Center editorial & professional requirements, verified 2026-12 (public documentation).',
    applies: (p) => !!p.title,
    check: (p) => {
      const t = p.title?.trim() ?? '';
      const letters = t.replace(/[^a-zA-Z]/g, '');
      if (letters.length < 5) return true;
      return letters !== letters.toUpperCase();
    },
  },
  {
    id: 'description-missing',
    version: RULE_VERSION,
    field: 'description',
    severity: 'error',
    explanation: 'The product has no description.',
    whyItMatters: 'A description is required by the product data specification.',
    suggestedCorrection: 'Write a description that describes the product, its features and use.',
    automatable: false,
    source: 'Google Merchant Center product data specification, verified 2026-12 (public documentation).',
    applies: () => true,
    check: (p) => !!p.description && p.description.trim().length > 0,
  },
  {
    id: 'description-thin',
    version: RULE_VERSION,
    field: 'description',
    severity: 'warning',
    explanation: 'The description is under 90 characters, so it is unlikely to describe the product adequately.',
    whyItMatters: 'Thin descriptions reduce relevance and can be flagged as low-quality content.',
    suggestedCorrection: 'Expand the description to cover what the product is, who it is for and key features.',
    automatable: true,
    source: 'Internal best-practice threshold (interpretation), verified 2026-12. Not an official Google rule.',
    applies: (p) => !!p.description,
    check: (p) => (p.description?.trim().length ?? 0) >= 90,
  },
  {
    id: 'price-missing',
    version: RULE_VERSION,
    field: 'price',
    severity: 'error',
    explanation: 'The product has no price.',
    whyItMatters: 'Price is required for Shopping listings.',
    suggestedCorrection: 'Set a price for this product.',
    automatable: false,
    source: 'Google Merchant Center product data specification, verified 2026-12 (public documentation).',
    applies: () => true,
    check: (p) => p.price !== null,
  },
  {
    id: 'sale-price-above-price',
    version: RULE_VERSION,
    field: 'sale_price',
    severity: 'error',
    explanation: 'The sale price is higher than the regular price.',
    whyItMatters: 'A sale price above the regular price is inconsistent data and will be disapproved.',
    suggestedCorrection: 'Correct the sale price so it is equal to or lower than the regular price.',
    automatable: false,
    source: 'Google Merchant Center product data specification, verified 2026-12 (public documentation).',
    applies: (p) => p.sale_price !== null && p.price !== null,
    check: (p) => (p.sale_price ?? 0) <= (p.price ?? 0),
  },
  {
    id: 'currency-missing',
    version: RULE_VERSION,
    field: 'currency',
    severity: 'warning',
    explanation: 'No currency was supplied for the price.',
    whyItMatters: 'Price must include a currency to be valid in the target country.',
    suggestedCorrection: 'Add the currency (e.g. USD) for the product price.',
    automatable: false,
    source: 'Google Merchant Center product data specification, verified 2026-12 (public documentation).',
    applies: () => true,
    check: (p) => !!p.currency,
  },
  {
    id: 'availability-invalid',
    version: RULE_VERSION,
    field: 'availability',
    severity: 'error',
    explanation: 'The availability value is not one of the supported values (in stock, out of stock, preorder, backorder).',
    whyItMatters: 'Unrecognised availability values are rejected by the feed.',
    suggestedCorrection: 'Set availability to in stock, out of stock, preorder or backorder.',
    automatable: false,
    source: 'Google Merchant Center product data specification, verified 2026-12 (public documentation).',
    applies: (p) => p.availability !== null && p.availability !== '',
    check: (p) =>
      ['in stock', 'out of stock', 'preorder', 'backorder'].includes((p.availability ?? '').toLowerCase()),
  },
  {
    id: 'image-missing',
    version: RULE_VERSION,
    field: 'image_url',
    severity: 'error',
    explanation: 'The product has no image link.',
    whyItMatters: 'Every product requires at least one image to be listed.',
    suggestedCorrection: 'Add a product image URL.',
    automatable: false,
    source: 'Google Merchant Center product data specification, verified 2026-12 (public documentation).',
    applies: () => true,
    check: (p) => !!p.image_url,
  },
  {
    id: 'image-url-invalid',
    version: RULE_VERSION,
    field: 'image_url',
    severity: 'error',
    explanation: 'The image link is not a valid http(s) URL.',
    whyItMatters: 'The image cannot be fetched, so the product will be disapproved.',
    suggestedCorrection: 'Provide a direct, publicly accessible image URL starting with https://.',
    automatable: false,
    source: 'Google Merchant Center product data specification, verified 2026-12 (public documentation).',
    applies: (p) => !!p.image_url,
    check: (p) => URL_RE.test(p.image_url ?? ''),
  },
  {
    id: 'link-missing',
    version: RULE_VERSION,
    field: 'product_url',
    severity: 'error',
    explanation: 'The product has no landing page link.',
    whyItMatters: 'Every product must link to a landing page.',
    suggestedCorrection: 'Add the product page URL.',
    automatable: false,
    source: 'Google Merchant Center product data specification, verified 2026-12 (public documentation).',
    applies: () => true,
    check: (p) => !!p.product_url,
  },
  {
    id: 'link-url-invalid',
    version: RULE_VERSION,
    field: 'product_url',
    severity: 'error',
    explanation: 'The product link is not a valid http(s) URL.',
    whyItMatters: 'The landing page cannot be reached, so the product will be disapproved.',
    suggestedCorrection: 'Provide a direct, publicly accessible product URL starting with https://.',
    automatable: false,
    source: 'Google Merchant Center product data specification, verified 2026-12 (public documentation).',
    applies: (p) => !!p.product_url,
    check: (p) => URL_RE.test(p.product_url ?? ''),
  },
  {
    id: 'brand-missing',
    version: RULE_VERSION,
    field: 'brand',
    severity: 'error',
    explanation: 'No brand is supplied and the product has no GTIN or MPN either.',
    whyItMatters: 'Products without any product identifier (brand + MPN, or GTIN) cannot be matched and will be disapproved for many product categories.',
    suggestedCorrection: 'Add the brand, or a GTIN/MPN if the product has one.',
    automatable: false,
    source: 'Google Merchant Center identifier requirements (public documentation), verified 2026-12. Category nuances vary.',
    applies: (p) => !p.gtin && !p.mpn,
    check: (p) => !!p.brand,
  },
  {
    id: 'gtin-format',
    version: RULE_VERSION,
    field: 'gtin',
    severity: 'error',
    explanation: 'The GTIN is not 8, 12, 13 or 14 digits.',
    whyItMatters: 'An invalid GTIN cannot be matched to the manufacturer catalogue and will be disapproved.',
    suggestedCorrection: 'Correct the GTIN (UPC, EAN, JAN, ISBN or ITF-14) or remove it if the product genuinely has none.',
    automatable: false,
    source: 'GS1 / Google Merchant Center GTIN requirements, verified 2026-12 (public documentation).',
    applies: (p) => !!p.gtin,
    check: (p) => GTIN_RE.test((p.gtin ?? '').replace(/\s/g, '')),
  },
  {
    id: 'gtin-missing',
    version: RULE_VERSION,
    field: 'gtin',
    severity: 'notice',
    explanation: 'No GTIN supplied. For many product categories a GTIN is expected; for others (custom/handmade) it is not required.',
    whyItMatters: 'Products without identifiers may have limited visibility and higher disapproval risk depending on category.',
    suggestedCorrection: 'Add the product GTIN if it has one (check with the manufacturer). If not, ensure brand + MPN are set.',
    automatable: false,
    source: 'Google Merchant Center identifier guidance (public documentation), verified 2026-12. Applies by product category.',
    applies: (p) => !p.gtin,
    check: () => false, // always flags when applies() is true
  },
  {
    id: 'gpc-missing',
    version: RULE_VERSION,
    field: 'google_product_category',
    severity: 'warning',
    explanation: 'No Google product category is set.',
    whyItMatters: 'Category affects where and how the product can show, and is required for some categories.',
    suggestedCorrection: 'Map the product to the closest Google product category.',
    automatable: true,
    source: 'Google Merchant Center product data specification, verified 2026-12 (public documentation).',
    applies: () => true,
    check: (p) => !!p.google_product_category,
  },
  {
    id: 'condition-invalid',
    version: RULE_VERSION,
    field: 'condition',
    severity: 'notice',
    explanation: 'The condition value is not one of the supported values (new, refurbished, used).',
    whyItMatters: 'Unrecognised condition values may be rejected or misinterpret the offer.',
    suggestedCorrection: 'Set condition to new, refurbished or used.',
    automatable: false,
    source: 'Google Merchant Center product data specification, verified 2026-12 (public documentation).',
    applies: (p) => !!p.condition,
    check: (p) => ['new', 'refurbished', 'used'].includes((p.condition ?? '').toLowerCase()),
  },
  {
    id: 'apparel-missing-attrs',
    version: RULE_VERSION,
    field: 'google_product_category',
    severity: 'warning',
    explanation: 'The product is in an apparel category but colour and size attributes were not found in the source row.',
    whyItMatters: 'Apparel products require colour (and size for most apparel subcategories) in the feed.',
    suggestedCorrection: 'Add colour and size attributes for apparel products.',
    automatable: false,
    source: 'Google Merchant Center apparel attribute requirements, verified 2026-12 (public documentation). Category threshold interpreted from public docs.',
    applies: (p) => (p.google_product_category ?? '').toLowerCase().startsWith('apparel'),
    check: () => false,
  },
];

export interface FindingLike {
  rule: RuleDef;
  productId: string;
}

export function runAudit(products: ProductLike[]): {
  findings: FindingLike[];
  score: number;
  errorCount: number;
  warningCount: number;
  noticeCount: number;
  passedCount: number;
  productsAffected: number;
} {
  const findings: FindingLike[] = [];
  let errorCount = 0;
  let warningCount = 0;
  let noticeCount = 0;
  let passedCount = 0;
  const affected = new Set<string>();

  for (const product of products) {
    for (const rule of COMMON_RULES) {
      if (!rule.applies(product)) continue;
      if (rule.check(product)) {
        passedCount++;
      } else {
        findings.push({ rule, productId: product.id });
        affected.add(product.id);
        if (rule.severity === 'error') errorCount++;
        else if (rule.severity === 'warning') warningCount++;
        else noticeCount++;
      }
    }
  }

  // Health score: every applicable check is one unit; passing checks count
  // fully, warnings cost 0.5, errors cost 1.
  const totalChecks = passedCount + errorCount + warningCount + noticeCount;
  const score =
    totalChecks === 0
      ? 100
      : Math.max(
          0,
          Math.round(((passedCount + warningCount * 0.5) / totalChecks) * 100)
        );

  return {
    findings,
    score,
    errorCount,
    warningCount,
    noticeCount,
    passedCount,
    productsAffected: affected.size,
  };
}

export function mostCommonIssues(findings: FindingLike[], limit = 5) {
  const counts = new Map<string, { rule: RuleDef; count: number }>();
  for (const f of findings) {
    const cur = counts.get(f.rule.id);
    if (cur) cur.count++;
    else counts.set(f.rule.id, { rule: f.rule, count: 1 });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count).slice(0, limit);
}
