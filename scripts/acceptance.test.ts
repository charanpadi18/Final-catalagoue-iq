/*
Acceptance test harness for the pure engine logic (no DB).
Run with: npx esbuild-run or node after esbuild bundling.
*/
import { parseCsv } from '../src/lib/csv';
import {
  suggestMapping,
  validateMapping,
  processParsedCsv,
  validateAndParseUpload,
} from '../src/lib/import-processing';
import { runAudit, type ProductLike } from '../src/lib/feed-rules';
import { toCsv, csvCell as csvCellSafe } from '../src/lib/export';

let pass = 0;
let fail = 0;
function t(name: string, cond: boolean) {
  if (cond) {
    pass++;
    console.log(`  PASS ${name}`);
  } else {
    fail++;
    console.error(`  FAIL ${name}`);
  }
}

// ---------- CSV parsing ----------
console.log('CSV parsing');
const basic = parseCsv('a,b,c\n1,2,3\n"x,y",z,w');
t('parses basic rows', basic.rows.length === 2);
t('handles quoted commas', basic.rows[1][0] === 'x,y');
t('quoted quotes', parseCsv('a\n"say ""hi"""').rows[0][0] === 'say "hi"');
t('empty file -> error', parseCsv('').parseErrors.length > 0 && parseCsv('').headers.length === 0);
t('header-only file', parseCsv('a,b\n').rows.length === 0);
t('short row padded', parseCsv('a,b,c\n1,2').rows[0].length === 3);
t('ragged row truncated', parseCsv('a,b\n1,2,3').rows[0].length === 2);

// ---------- Mapping ----------
console.log('Column mapping');
const headers = ['id', 'name', 'vendor', 'price (eur)', 'stock status', 'ean', 'link', 'image'];
const m = suggestMapping(headers);
t('external_id from id', m.external_id === 'id');
t('title from name', m.title === 'name');
t('brand from vendor', m.brand === 'vendor');
t('gtin from ean', m.gtin === 'ean');
t('availability from stock status', m.availability === 'stock status');
const bad = validateMapping({ title: 'name' });
t('missing required fields detected', bad.some((p) => p.includes('Price')));
const dup = validateMapping({ title: 'name', price: 'name' });
t('duplicate mapping detected', dup.some((p) => p.includes('same column')));

// ---------- Import processing ----------
console.log('Import processing');
const csvText = 'SKU,Title,Description,Price,Sale Price,Currency,Availability\n';
const parsed = parseCsv(
  csvText +
    'SKU-1,Widget,Generic widget description,19.99,9.99,USD,In Stock\n' +
    'SKU-2,Gadget,Another gadget desc,29.99,,USD,yes\n' +
    'SKU-1,Widget Dup,desc,15.00,,USD,maybe\n' +
    ',,desc,5,,USD,in stock\n' +
    'SKU-3,SaleItem,desc,10,abc,USD,in stock\n'
);
const res = processParsedCsv(parsed, suggestMapping(['SKU', 'Title', 'Description', 'Price', 'Sale Price', 'Currency', 'Availability']));
t('imports 4 valid products', res.products.length === 4);
t('row without title rejected', res.errors.some((e) => e.row_number === 5 && e.reason.includes('Title')));
t('bad sale price flagged not fatal', res.errors.some((e) => e.reason.includes('Sale price')) && res.products.length === 4);
t('duplicate SKU flagged', res.duplicateSkus.includes('SKU-1'));
t('duplicate product still imported', res.products.length === 4);
t('price normalized', res.products[0].price === 19.99 && res.products[0].sale_price === 9.99);
t('currency uppercased', res.products[0].currency === 'USD');
t('availability normalized', res.products[0].availability === 'in stock');
t('unknown availability preserved', res.products[2].availability === 'maybe');
t('original_data untouched', JSON.stringify(res.products[0].original_data) === JSON.stringify({ SKU: 'SKU-1', Title: 'Widget', Description: 'Generic widget description', Price: '19.99', 'Sale Price': '9.99', Currency: 'USD', Availability: 'In Stock' }));

// Malformed price row
const badPrice = parseCsv('Title,Price\nA,not-a-price\n');
const badPriceRes = processParsedCsv(badPrice, { title: 'Title', price: 'Price' });
t('malformed price row rejected with reason', badPriceRes.products.length === 0 && badPriceRes.errors[0].reason.includes('valid number'));

// ---------- Feed rules ----------
console.log('Feed Doctor rule engine');
const good: ProductLike = {
  id: 'p1',
  title: 'Acme Ultra Widget Pro 3000 with Extended Warranty Included',
  description:
    'A comprehensive description of the Acme Ultra Widget Pro 3000, covering its features, intended use and materials. It is long enough to pass the thin-description check easily.',
  brand: 'Acme',
  gtin: '0012345678905',
  mpn: null,
  google_product_category: 'Hardware > Tools',
  price: 99.99,
  sale_price: 79.99,
  currency: 'USD',
  availability: 'in stock',
  condition: 'new',
  image_url: 'https://example.com/img.jpg',
  product_url: 'https://example.com/p/1',
};
const g = runAudit([good]);
t('clean product has no findings', g.findings.length === 0);
t('clean product scores 100', g.score === 100);

const messy: ProductLike = {
  ...good,
  id: 'p2',
  title: 'CHEAP',
  description: 'Buy now',
  gtin: '12345',
  sale_price: 120,
  currency: null,
  availability: 'yes maybe',
  condition: 'sortofnew',
  image_url: 'not-a-url',
  product_url: '',
  google_product_category: 'Apparel & Accessories > Clothing',
  price: 99.99,
};
const mRes = runAudit([messy]);
const ruleIds = mRes.findings.map((f) => f.rule.id);
t('flags title issues', ruleIds.includes('title-all-caps') && ruleIds.includes('title-length'));
t('flags thin description', ruleIds.includes('description-thin'));
const noPrice = runAudit([{ ...good, id: 'p3', price: null, sale_price: null }]);
t('flags missing price', noPrice.findings.some((f) => f.rule.id === 'price-missing'));
t('flags sale above price', ruleIds.includes('sale-price-above-price'));
t('flags missing currency', ruleIds.includes('currency-missing'));
t('flags invalid availability', ruleIds.includes('availability-invalid'));
t('flags invalid condition', ruleIds.includes('condition-invalid'));
t('flags invalid image url', ruleIds.includes('image-url-invalid'));
t('flags missing link', ruleIds.includes('link-missing'));
t('flags bad gtin format', ruleIds.includes('gtin-format'));
t('flags apparel missing attrs', ruleIds.includes('apparel-missing-attrs'));
t('messy product scores lower', mRes.score <= 50);

// Health score explanation check
const halfWay = runAudit([
  { ...good, id: 'x1', description: 'short' }, // 1 warning
]);
// passed=17ish, warnings=1 => score should be > 90
t('warnings cost half credit', halfWay.score > 90 && halfWay.warningCount === 1);

// ---------- Export safety ----------
console.log('Export / CSV injection safety');
t('formula char neutralized', csvCellSafe('=HYPERLINK("http://evil")').startsWith("'"));
t('plus char neutralized', csvCellSafe('+1').startsWith("'"));
t('at char neutralized', csvCellSafe('@cmd').startsWith("'"));
t('tab char neutralized', csvCellSafe('\tdata').startsWith("'"));
t('normal cell quoted not prefixed', csvCellSafe('hello world') === '"hello world"');
t('quotes doubled', csvCellSafe('say "hi"') === '"say ""hi"""');
const csvOut = toCsv(['Title', 'Price'], [{ Title: '=cmd()', Price: 5 }]);
t('toCsv injects guard for dangerous cells', csvOut.includes("'=cmd()"));

// ---------- XLSX honesty ----------
console.log('Upload validation');
const xlsx = null as unknown as File;
// Node 18+ has File; guard for environments lacking it
const mkXlsx = (): File => {
  try {
    return new File([new Uint8Array([1, 2, 3])], 'catalogue.xlsx');
  } catch {
    const f = xlsx;
    return f;
  }
};
const xlsxResult = await validateAndParseUpload(mkXlsx());
t('XLSX honestly rejected with message', !xlsxResult.ok && (xlsxResult.message ?? '').includes('XLSX files are not supported'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
