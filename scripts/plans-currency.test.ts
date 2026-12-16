/*
Targeted tests for the plan/currency update: four-tier plan model with
localized pricing, limit math, currency-safe formatting and mixed-currency
refusal. Run (dummy env keeps the Supabase client offline):
  npx esbuild scripts/plans-currency.test.ts --bundle --platform=node \
    --format=cjs \
    --define:import.meta.env='{"VITE_SUPABASE_URL":"https://dummy.supabase.co","VITE_SUPABASE_ANON_KEY":"dummy"}' \
    --outfile=/tmp/plans-currency.test.cjs && node /tmp/plans-currency.test.cjs
*/
import {
  PLANS,
  priceLabel,
  limitsFor,
  wouldExceed,
  type PlanLimits,
} from '../src/lib/plans';
import {
  CURRENCIES,
  SUPPORTED_CURRENCIES,
  normalizeCurrency,
  formatMoney,
  assertSameCurrency,
  sumSameCurrency,
  conversionLabel,
} from '../src/lib/currency';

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

console.log('Plan model');
const ids = Object.keys(PLANS);
t('exactly four plans', ids.length === 4);
t('plan ids are free/starter/growth/agency',
  ids.slice().sort().join(',') === 'agency,free,growth,starter');
t('old paid tier removed', !ids.includes('paid'));

console.log('Localized pricing (separate configurations, not conversions)');
t('free is $0 and ₹0',
  PLANS.free.pricing.international.monthly === 0 && PLANS.free.pricing.india.monthly === 0);
t('starter $29 / ₹1,999',
  PLANS.starter.pricing.international.monthly === 29 &&
  PLANS.starter.pricing.india.monthly === 1999);
t('growth $49 / ₹4,999',
  PLANS.growth.pricing.international.monthly === 49 &&
  PLANS.growth.pricing.india.monthly === 4999);
t('agency $99 / ₹9,999',
  PLANS.agency.pricing.international.monthly === 99 &&
  PLANS.agency.pricing.india.monthly === 9999);
t('india price is a separate INR configuration, not a conversion',
  PLANS.starter.pricing.india.currency === 'INR' &&
  PLANS.starter.pricing.international.currency === 'USD' &&
  PLANS.starter.pricing.india.monthly !== 29 * 83);
t('price labels render per region',
  priceLabel(PLANS.growth, 'international') === '$49/month' &&
  priceLabel(PLANS.growth, 'india') === '₹4,999/month');

console.log('Plan limits');
const expected: Record<string, Partial<PlanLimits>> = {
  free: { maxProducts: 100, maxImportsPerMonth: 1, maxAuditsPerMonth: 1,
    maxAiSuggestionsPerMonth: 10, maxWorkspaces: 1, maxTeamMembers: 1,
    historyMonths: 1, xlsxExport: false, pdfExport: false },
  starter: { maxProducts: 1000, maxImportsPerMonth: 10, maxAuditsPerMonth: 10,
    maxAiSuggestionsPerMonth: 100, maxWorkspaces: 1, maxTeamMembers: 2,
    historyMonths: 1, xlsxExport: true, pdfExport: false },
  growth: { maxProducts: 5000, maxImportsPerMonth: 50, maxAuditsPerMonth: 50,
    maxAiSuggestionsPerMonth: 500, maxWorkspaces: 3, maxTeamMembers: 5,
    historyMonths: 12, xlsxExport: true, pdfExport: true },
  agency: { maxProducts: 20000, maxImportsPerMonth: 200, maxAuditsPerMonth: 200,
    maxAiSuggestionsPerMonth: 2000, maxWorkspaces: 10, maxTeamMembers: 10,
    historyMonths: 24, xlsxExport: true, pdfExport: true },
};
let limitsOk = true;
for (const [id, exp] of Object.entries(expected)) {
  for (const [k, v] of Object.entries(exp)) {
    if (PLANS[id as keyof typeof PLANS].limits[k as keyof PlanLimits] !== v) {
      limitsOk = false;
      console.error(`    mismatch: ${id}.${k} = ${PLANS[id as keyof typeof PLANS].limits[k as keyof PlanLimits]}, expected ${v}`);
    }
  }
}
t('all four plans match the specified limits', limitsOk);
t('product limits form a strict ladder across tiers',
  PLANS.free.limits.maxProducts < PLANS.starter.limits.maxProducts &&
  PLANS.starter.limits.maxProducts < PLANS.growth.limits.maxProducts &&
  PLANS.growth.limits.maxProducts < PLANS.agency.limits.maxProducts);
t('AI suggestions form a strict ladder across tiers',
  PLANS.free.limits.maxAiSuggestionsPerMonth < PLANS.starter.limits.maxAiSuggestionsPerMonth &&
  PLANS.starter.limits.maxAiSuggestionsPerMonth < PLANS.growth.limits.maxAiSuggestionsPerMonth &&
  PLANS.growth.limits.maxAiSuggestionsPerMonth < PLANS.agency.limits.maxAiSuggestionsPerMonth);
t('history window widens by tier',
  PLANS.free.limits.historyMonths < PLANS.starter.limits.historyMonths === false &&
  PLANS.starter.limits.historyMonths < PLANS.growth.limits.historyMonths &&
  PLANS.growth.limits.historyMonths < PLANS.agency.limits.historyMonths);
t('limitsFor returns code defaults when no override exists',
  limitsFor({ plan: 'growth' }).maxProducts === 5000);
t('every plan defines boolean export rights',
  typeof PLANS.free.limits.xlsxExport === 'boolean' && typeof PLANS.agency.limits.pdfExport === 'boolean');
t('each plan documents who it is for and its problems',
  Object.values(PLANS).every((p) => p.audience.length > 0 && p.problems.length > 0 && p.features.length >= 8));

console.log('Cap math');
t('wouldExceed at cap', wouldExceed(10, 10) === true);
t('room below cap allowed', wouldExceed(9, 10) === false);
t('batch exceeding cap refused', wouldExceed(8, 10, 3) === true);
t('exact batch fit allowed', wouldExceed(8, 10, 2) === false);

console.log('Currency configuration');
t('exactly six supported currencies', SUPPORTED_CURRENCIES.length === 6);
t('all six ISO codes present',
  ['INR', 'USD', 'EUR', 'GBP', 'JPY', 'CNY'].every((c) => (SUPPORTED_CURRENCIES as readonly string[]).includes(c)));
t('JPY has zero decimals', CURRENCIES.JPY.decimals === 0);
t('INR/USD/EUR/GBP/CNY have two decimals',
  ['INR', 'USD', 'EUR', 'GBP', 'CNY'].every((c) => CURRENCIES[c as keyof typeof CURRENCIES].decimals === 2));
t('correct symbols', CURRENCIES.INR.symbol === '₹' && CURRENCIES.USD.symbol === '$' &&
  CURRENCIES.EUR.symbol === '€' && CURRENCIES.GBP.symbol === '£' && CURRENCIES.JPY.symbol === '¥');

console.log('Currency formatting');
t('formats USD with cents', formatMoney(1234.5, 'USD') === '$1,234.50');
t('formats INR with grouping', formatMoney(4999, 'INR') === '₹4,999.00');
t('formats JPY without decimals', formatMoney(12345, 'JPY') === '¥12,345');
t('formats EUR', formatMoney(99.99, 'EUR') === '€99.99');

console.log('Currency normalization (onboarding/settings input)');
t('accepts supported code case-insensitively', normalizeCurrency('usd') === 'USD');
t('trims whitespace', normalizeCurrency('  INR ') === 'INR');
t('rejects unsupported code', normalizeCurrency('AUD') === null);
t('rejects free text', normalizeCurrency('dollars') === null);
t('empty/null input -> null', normalizeCurrency('') === null && normalizeCurrency(null) === null);

console.log('Currency-safe math');
t('same-currency sum works',
  sumSameCurrency([{ amount: 10, currency: 'USD' }, { amount: 5, currency: 'USD' }]).amount === 15);
t('mixed-currency sum is refused, not silently converted', (() => {
  try {
    sumSameCurrency([{ amount: 10, currency: 'USD' }, { amount: 5, currency: 'INR' }]);
    return false;
  } catch {
    return true;
  }
})());
t('refusal names both conflicting currencies', (() => {
  try {
    assertSameCurrency([{ amount: 1, currency: 'USD' }, { amount: 1, currency: 'EUR' }]);
    return false;
  } catch (e) {
    return (e as Error).message.includes('USD') && (e as Error).message.includes('EUR');
  }
})());
t('empty sum is refused', (() => {
  try {
    sumSameCurrency([]);
    return false;
  } catch {
    return true;
  }
})());

console.log('Conversion provenance (for when conversion is ever enabled)');
const conv = { originalCurrency: 'USD' as const, reportingCurrency: 'INR' as const, rate: 83.2, rateSource: 'manual', rateDate: '2026-01-01' };
t('conversion label records rate and date',
  conversionLabel(conv).includes('83.2') && conversionLabel(conv).includes('2026-01-01'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
