/*
Phase 3 repair targeted tests: threshold validation + persistence shape,
custom-threshold recalculation, and the bulk cost import plan builder.
Run: npx esbuild scripts/repair.test.ts --bundle --platform=node --format=cjs \
  --outfile=/tmp/repair.test.cjs && node /tmp/repair.test.cjs
*/
import { calcProfit, DEFAULT_THRESHOLDS, type CostRow, type ProductForProfit } from '../src/lib/profit-calc';
import { validateThresholds, parseThresholds } from '../src/lib/thresholds';
import { buildImportPlan, planToWrites } from '../src/lib/cost-import';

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

const product: ProductForProfit = {
  id: 'p1', title: 'Widget', sku: 'W-1', price: 100, sale_price: null,
  currency: 'USD', product_type: null,
};
const fullCost: CostRow = {
  id: 'c1', product_id: 'p1', note: null, cogs: 30, shipping_cost: 5,
  fulfillment_cost: 3, payment_fee_pct: 2.9, payment_fee_fixed: 0.3,
  packaging_cost: 1, discount_pct: null, other_variable_cost: 2,
  ad_cost_per_order: 10, currency: 'USD',
};

console.log('Threshold validation');
t('defaults are valid', validateThresholds(DEFAULT_THRESHOLDS) === null);
t('champion < growth rejected',
  validateThresholds({ ...DEFAULT_THRESHOLDS, championMinMargin: 10 }) !== null);
t('growth < stable rejected',
  validateThresholds({ ...DEFAULT_THRESHOLDS, growthMinMargin: 5 }) !== null);
t('stable < risk rejected',
  validateThresholds({ ...DEFAULT_THRESHOLDS, stableMinMargin: -1 }) !== null);
t('negative value rejected',
  validateThresholds({ ...DEFAULT_THRESHOLDS, riskMinMargin: -5 }) !== null);
t('over-100 rejected',
  validateThresholds({ ...DEFAULT_THRESHOLDS, championMinMargin: 150 }) !== null);
t('equal adjacent thresholds allowed',
  validateThresholds({ championMinMargin: 30, growthMinMargin: 30, stableMinMargin: 10, riskMinMargin: 10 }) === null);

console.log('Threshold persistence shape');
const stored = { 'ws-1': { championMinMargin: 40, growthMinMargin: 25, stableMinMargin: 12, riskMinMargin: 2 }, 'ws-bad': { championMinMargin: 1 } };
const map = parseThresholds(stored);
t('valid workspace thresholds parsed', map['ws-1']?.championMinMargin === 40);
t('invalid entry dropped', map['ws-bad'] === undefined);
t('null/absent -> empty map', Object.keys(parseThresholds(null)).length === 0 && Object.keys(parseThresholds('x')).length === 0);

console.log('Recalculation with custom thresholds');
const defaultCalc = calcProfit(product, fullCost); // margin ~45.8
t('margin 45.8 is champion at defaults', defaultCalc.classification === 'profit_champion');
const raised = calcProfit(product, fullCost, { championMinMargin: 50, growthMinMargin: 40, stableMinMargin: 20, riskMinMargin: 0 });
t('same margin drops to growth when champion raised to 50', raised.classification === 'growth_candidate');
const lowered = calcProfit(product, fullCost, { championMinMargin: 80, growthMinMargin: 60, stableMinMargin: 40, riskMinMargin: 20 });
t('same margin drops to stable when all thresholds raised', lowered.classification === 'stable');

console.log('Bulk import plan');
const catalogue: ProductForProfit[] = [
  product,
  { id: 'p2', title: 'Gadget', sku: 'G-1', price: 50, sale_price: null, currency: 'EUR', product_type: null },
];
const existingCosts = new Map<string, CostRow>([['p1', fullCost]]);
const csv = [
  'sku,cogs,shipping_cost,currency',
  'W-1,35,5,USD',      // update existing
  'G-1,10,,EUR',       // new, empty shipping = unknown
  'MISSING-1,5,5,USD', // unmatched
  'W-1,999,,USD',      // duplicate SKU (last wins on import)
  'G-1,abc,,EUR',      // invalid number
  ',10,5,USD',         // missing identifier
].join('\n');
const plan = buildImportPlan(csv, 'sku', catalogue, existingCosts);
t('matched count correct (4 catalogue hits incl. dup + invalid)', plan.matchedCount === 4);
t('unmatched row reported', plan.unmatchedCount === 1);
t('duplicate SKUs reported (W-1 and G-1 each appear twice)',
  plan.duplicateIdentifiers.length === 2 &&
  plan.duplicateIdentifiers.map((d) => d.toLowerCase()).sort().join(',') === 'g-1,w-1');
t('invalid-number row flagged', plan.rows.find((r) => r.identifier === 'G-1' && r.values.cogs === undefined)!.errors.length === 1);
const missingIdRow = plan.rows.find((r) => r.identifier === '');
t('missing-identifier row flagged', !!missingIdRow && missingIdRow.errors.length === 1);
const updateRow = plan.rows.find((r) => r.identifier === 'W-1' && r.values.cogs === 35);
t('existing product marked as update', !!updateRow && updateRow.isUpdate === true);
t('new product marked as create', plan.rows.find((r) => r.identifier === 'G-1' && r.values.cogs === 10)!.isUpdate === false);
t('empty cell parsed as unknown (null), not zero', plan.rows.find((r) => r.identifier === 'G-1')!.values.shipping_cost === null);

const byProductCsv = csv.replace(/^sku,/, 'id,').replace(/W-1,/g, 'p1,').replace(/G-1,/g, 'p2,');
const planById = buildImportPlan(byProductCsv, 'id', catalogue, existingCosts);
t('identifier mapping by product id works', planById.matchedCount === 4);

const noIdCol = buildImportPlan('cogs\n10', 'sku', catalogue, existingCosts);
t('missing identifier column detected', noIdCol.missingIdentifierColumn === true);

console.log('Import writes (no silent overwrite)');
const currencyByProduct = new Map([['p1', 'USD'], ['p2', 'EUR']]);
const validPlan = buildImportPlan('sku,cogs,shipping_cost\nW-1,35,5\nG-1,10,\n', 'sku', catalogue, existingCosts);
const writes = planToWrites(validPlan, catalogue, existingCosts, 'ws-1', 'org-1', currencyByProduct);
t('update write carries existing record id', writes.find((w) => w.productId === 'p1')?.existingId === 'c1');
t('create write has no existing id', writes.find((w) => w.productId === 'p2')?.existingId === null);
t('change recorded from old to new cogs', writes.find((w) => w.productId === 'p1')?.changes.cogs?.from === 30);
const samePlan = buildImportPlan('sku,cogs\nW-1,30\n', 'sku', catalogue, existingCosts);
t('unchanged values produce no write (no pointless overwrite)',
  planToWrites(samePlan, catalogue, existingCosts, 'ws-1', 'org-1', currencyByProduct).length === 0);
const blankPlan = buildImportPlan('sku\nW-1\n', 'sku', catalogue, existingCosts);
t('row with no cost columns produces no write',
  planToWrites(blankPlan, catalogue, existingCosts, 'ws-1', 'org-1', currencyByProduct).length === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
