/*
Phase 3 acceptance tests: profit calculations, classification, opportunity
detection, simulator math. Run via esbuild + node like the Phase 2 harness.
*/
import { calcProfit, CLASS_LABELS, type CostRow, type ProductForProfit } from '../src/lib/profit-calc';
import { detectOpportunities } from '../src/lib/opportunities';
import { simulate } from '../src/lib/simulator';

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
  id: 'p1',
  title: 'Widget',
  sku: 'W-1',
  price: 100,
  sale_price: null,
  currency: 'USD',
  product_type: null,
};

const fullCost: CostRow = {
  id: 'c1',
  product_id: 'p1',
  note: null,
  cogs: 30,
  shipping_cost: 5,
  fulfillment_cost: 3,
  payment_fee_pct: 2.9,
  payment_fee_fixed: 0.3,
  packaging_cost: 1,
  discount_pct: null,
  other_variable_cost: 2,
  ad_cost_per_order: 10,
  currency: 'USD',
};

console.log('Profit calculations');
const full = calcProfit(product, fullCost);
// nonAd = 30+5+3+1+2 + (2.9% of 100 = 2.9 + 0.3) = 41+3.2 = 44.2
t('before-ad contribution correct', Math.abs(full.beforeAdContribution! - 55.8) < 0.01);
t('contribution after ads correct', Math.abs(full.contributionAfterAds! - 45.8) < 0.01);
t('margin correct', Math.abs(full.contributionMargin! - 45.8) < 0.1);
t('break-even CPA = before-ad contribution', Math.abs(full.breakEvenCpa! - 55.8) < 0.01);
t('break-even ROAS correct', Math.abs(full.breakEvenRoas! - 100 / 55.8) < 0.01);
t('profit champion classification', full.classification === 'profit_champion');
t('explanation provided', full.explanation.some((e) => e.includes('Non-ad variable costs')));

// Missing costs never treated as zero
const partial: CostRow = { ...fullCost, cogs: null };
const partialCalc = calcProfit(product, partial);
t('missing COGS blocks calculation', partialCalc.beforeAdContribution === null);
t('missing COGS reported', partialCalc.missingComponents.some((m) => m.includes('COGS')));
t('missing data -> unclassified', partialCalc.classification === 'unclassified');
const noCost = calcProfit(product, null);
t('no cost record -> unclassified', noCost.classification === 'unclassified');

// Negative contribution
const expensiveCost: CostRow = { ...fullCost, cogs: 90, ad_cost_per_order: 20 };
const loss = calcProfit(product, expensiveCost);
t('loss maker detected', loss.classification === 'loss_maker');
t('negative contribution negative', (loss.contributionAfterAds ?? 0) < 0);
t('no break-even when contribution negative', loss.breakEvenCpa === null);

// Zero selling price — percentage payment fees vanish with price 0, so non-ad = 41.3
const zeroPrice = calcProfit({ ...product, price: 0, sale_price: null }, fullCost);
t('zero price handled', zeroPrice.beforeAdContribution !== null && Math.abs(zeroPrice.beforeAdContribution - -41.3) < 0.01);

// Sale price + discount
const discounted = calcProfit({ ...product, price: 100, sale_price: 80 }, { ...fullCost, discount_pct: 10 });
t('sale price used', discounted.sellingPrice !== null && Math.abs((discounted.sellingPrice ?? 0) - 72) < 0.01); // 80 * 0.9

// Missing ad cost
const noAd: CostRow = { ...fullCost, ad_cost_per_order: null };
const noAdCalc = calcProfit(product, noAd);
t('missing ad cost -> no after-ad figure', noAdCalc.contributionAfterAds === null);
t('before-ad still computed', noAdCalc.beforeAdContribution !== null);

console.log('Opportunity detection');
const products = Array.from({ length: 30 }, (_, i) => ({
  id: `p${i}`,
  title: i < 10 ? 'Short' : `Product number ${i} with a properly long title`,
  sku: `S${i}`,
  product_type: null,
  image_url: i < 5 ? null : 'https://example.com/i.jpg',
  price: 50,
}));
const profits = new Map(products.map((p) => [p.id, full]));
const classifications = new Map(products.map((p) => [p.id, full.classification]));
const findings = products.slice(0, 8).flatMap((p) => [
  { product_id: p.id, rule_id: 'gtin-missing', severity: 'error', field: 'gtin', explanation: 'No GTIN' },
  { product_id: p.id, rule_id: 'desc-missing', severity: 'error', field: 'description', explanation: 'No description' },
]);
const suggestions = Array.from({ length: 12 }, (_, i) => ({
  product_id: `p${i}`,
  status: 'pending',
  field: 'title',
}));
const costs = products.slice(0, 20).map((p) => ({ product_id: p.id, cogs: 10, ad_cost_per_order: null as number | null }));
const ops = detectOpportunities({ products, findings, suggestions, costs, profits, classifications });
const types = new Set(ops.map((o) => o.sourceType));
t('detects missing images', types.has('missing_images'));
t('detects weak titles', types.has('weak_titles'));
t('detects recurring errors', [...types].some((s) => s.startsWith('recurring_error')));
t('detects pending suggestions', types.has('pending_suggestions'));
t('detects missing costs', types.has('missing_costs'));
t('all opportunities carry evidence', ops.every((o) => o.evidence.length > 0));
t('all carry priority reason', ops.every((o) => o.priorityReason.length > 0));
t('all carry engine + action', ops.every((o) => o.relatedEngine && o.recommendedAction));
t('productIds present where products affected', ops.every((o) => o.affectedCount === 0 || o.productIds.length > 0));

// No performance inference from catalogue alone
t('no ad-performance ops without performance data', !types.has('high_click_low_conversion') && !types.has('high_spend_weak_contribution'));
const withPerf = detectOpportunities({
  products, findings, suggestions, costs, profits, classifications,
  performanceData: [
    { productId: 'p10', clicks: 500, conversions: 1, adSpend: 100 },
  ],
});
t('performance ops only with real data', withPerf.some((o) => o.sourceType === 'high_click_low_conversion'));

console.log('Simulator math');
const baseInputs = {
  budget: 1000, cpc: 0.5, conversionRatePct: 2, sellingPrice: 50,
  cogsPerUnit: 20, shippingPerUnit: 5, fulfillmentPerUnit: 0, packagingPerUnit: 0,
  otherVariablePerUnit: 0, paymentFeePct: 2.9, paymentFeeFixed: 0.3, discountPct: 0,
};
const sim = simulate(baseInputs);
t('clicks = budget / cpc', Math.abs(sim.clicks - 2000) < 0.01);
t('orders = clicks * cr', Math.abs(sim.orders - 40) < 0.01);
t('revenue = orders * price', Math.abs(sim.revenue - 2000) < 0.01);
t('cpa = spend / orders', Math.abs(sim.cpa! - 25) < 0.01);
t('roas = revenue / spend', Math.abs(sim.roas! - 2) < 0.01);
// contribution: revenue 2000 − cogs 800 − var (40*5 + 2000*0.029 + 40*0.3) − 1000
const varCosts = 40 * 5 + 2000 * 0.029 + 40 * 0.3;
t('contribution correct', Math.abs(sim.contributionProfit - (2000 - 800 - varCosts - 1000)) < 0.02);
t('break-even CPA defined', sim.breakEvenCpa !== null && sim.breakEvenCpa > 0);
t('explanations provided', sim.explanation.length >= 6);

// Division-by-zero safety
const zeroCpc = simulate({ ...baseInputs, cpc: 0 });
t('zero CPC safe', zeroCpc.clicks === 0 && zeroCpc.cpa === null);
const zeroBudget = simulate({ ...baseInputs, budget: 0 });
t('zero budget safe', zeroBudget.roas === null && zeroBudget.contributionProfit === 0 && zeroBudget.orders === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
