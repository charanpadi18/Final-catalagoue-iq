/*
Ads Simulator math — deterministic, division-safe, all outputs labelled
as estimates derived from user-provided assumptions (never actual data).
*/

export interface SimInputs {
  budget: number;
  cpc: number;
  conversionRatePct: number;
  sellingPrice: number;
  cogsPerUnit: number;
  shippingPerUnit: number;
  fulfillmentPerUnit: number;
  packagingPerUnit: number;
  otherVariablePerUnit: number;
  paymentFeePct: number;
  paymentFeeFixed: number;
  discountPct: number;
}

export interface SimResults {
  clicks: number;
  orders: number;
  revenue: number;
  adSpend: number;
  cogs: number;
  variableCosts: number;
  contributionProfit: number;
  contributionMargin: number | null;
  cpa: number | null;
  roas: number | null;
  breakEvenCpa: number | null;
  breakEvenRoas: number | null;
  explanation: string[];
}

const safe = (n: number) => (Number.isFinite(n) ? n : 0);

export function simulate(inputs: SimInputs): SimResults {
  const budget = Math.max(0, safe(inputs.budget));
  const cpc = Math.max(0, safe(inputs.cpc));
  const cr = Math.max(0, safe(inputs.conversionRatePct)) / 100;

  const clicks = cpc > 0 ? budget / cpc : 0;
  const orders = clicks * cr;
  const discountedPrice = inputs.sellingPrice * (1 - Math.max(0, safe(inputs.discountPct)) / 100);
  const revenue = orders * discountedPrice;
  const adSpend = budget;

  const perUnitVar =
    safe(inputs.cogsPerUnit) +
    safe(inputs.shippingPerUnit) +
    safe(inputs.fulfillmentPerUnit) +
    safe(inputs.packagingPerUnit) +
    safe(inputs.otherVariablePerUnit);
  const cogs = orders * safe(inputs.cogsPerUnit);
  const variableCosts =
    orders * (safe(inputs.shippingPerUnit) + safe(inputs.fulfillmentPerUnit) + safe(inputs.packagingPerUnit) + safe(inputs.otherVariablePerUnit)) +
    revenue * (safe(inputs.paymentFeePct) / 100) +
    orders * safe(inputs.paymentFeeFixed);

  const contributionProfit = revenue - cogs - variableCosts - adSpend;
  const contributionMargin = revenue > 0 ? (contributionProfit / revenue) * 100 : null;
  const cpa = orders > 0 ? adSpend / orders : null;
  const roas = adSpend > 0 ? revenue / adSpend : null;

  // Break-even: max per-order ad spend where revenue − costs − ad = 0
  const perOrderRevenue = discountedPrice;
  const perOrderCostsExAd =
    safe(inputs.cogsPerUnit) + safe(inputs.shippingPerUnit) + safe(inputs.fulfillmentPerUnit) +
    safe(inputs.packagingPerUnit) + safe(inputs.otherVariablePerUnit) +
    perOrderRevenue * (safe(inputs.paymentFeePct) / 100) + safe(inputs.paymentFeeFixed);
  const beforeAdContribution = perOrderRevenue - perOrderCostsExAd;
  const breakEvenCpa = beforeAdContribution > 0 ? beforeAdContribution : null;
  const breakEvenRoas = beforeAdContribution > 0 ? perOrderRevenue / beforeAdContribution : null;

  const explanation: string[] = [
    `Estimated clicks = budget ÷ CPC = ${budget.toFixed(2)} ÷ ${cpc.toFixed(2)} = ${clicks.toFixed(0)}.`,
    `Estimated orders = clicks × conversion rate = ${clicks.toFixed(0)} × ${(cr * 100).toFixed(2)}% = ${orders.toFixed(1)}.`,
    `Estimated revenue = orders × price after discount = ${orders.toFixed(1)} × ${discountedPrice.toFixed(2)} = ${revenue.toFixed(2)}.`,
    `Estimated variable costs (products, shipping, fulfilment, payment fees) = ${ (cogs + variableCosts).toFixed(2) }.`,
    `Estimated contribution profit = revenue − product costs − other variable costs − advertising spend = ${revenue.toFixed(2)} − ${(cogs + variableCosts).toFixed(2)} − ${adSpend.toFixed(2)} = ${contributionProfit.toFixed(2)}.`,
    cpa !== null
      ? `Estimated CPA = spend ÷ orders = ${adSpend.toFixed(2)} ÷ ${orders.toFixed(1)} = ${cpa.toFixed(2)}.`
      : 'CPA cannot be computed: the assumptions produce zero orders.',
    roas !== null
      ? `Estimated ROAS = revenue ÷ ad spend = ${revenue.toFixed(2)} ÷ ${adSpend.toFixed(2)} = ${roas.toFixed(2)}×.`
      : 'ROAS cannot be computed: the budget is zero.',
    breakEvenCpa !== null
      ? `Break-even CPA (before-ad contribution) = ${breakEvenCpa.toFixed(2)}; break-even ROAS = ${breakEvenRoas!.toFixed(2)}×.`
      : 'Break-even figures are undefined: the assumptions produce a non-positive before-ad contribution.',
  ];

  return {
    clicks,
    orders,
    revenue,
    adSpend,
    cogs,
    variableCosts,
    contributionProfit,
    contributionMargin,
    cpa,
    roas,
    breakEvenCpa,
    breakEvenRoas,
    explanation,
  };
}
