/*
Profit Intelligence calculation library.

All formulas are transparent and reproducible. Every calculation returns
an explanation of how it was produced. Missing inputs are surfaced as
"missing" — never treated as zero. Contribution profit is NOT net profit;
disclaimers make this explicit wherever results are shown.
*/

export interface ProductCostInput {
  cogs: number | null;
  shipping_cost: number | null;
  fulfillment_cost: number | null;
  payment_fee_pct: number | null; // e.g. 2.9 for 2.9%
  payment_fee_fixed: number | null;
  packaging_cost: number | null;
  discount_pct: number | null;
  other_variable_cost: number | null;
  ad_cost_per_order: number | null;
  currency: string;
}

export interface CostRow extends ProductCostInput {
  id: string;
  product_id: string;
  note: string | null;
}

export interface ProductForProfit {
  id: string;
  title: string | null;
  sku: string | null;
  price: number | null;
  sale_price: number | null;
  currency: string | null;
  product_type: string | null;
}

export const COST_FIELDS: {
  key: keyof ProductCostInput;
  label: string;
  pct?: boolean;
}[] = [
  { key: 'cogs', label: 'Cost of goods (COGS)' },
  { key: 'shipping_cost', label: 'Shipping cost' },
  { key: 'fulfillment_cost', label: 'Fulfilment cost' },
  { key: 'payment_fee_pct', label: 'Payment fee %', pct: true },
  { key: 'payment_fee_fixed', label: 'Payment fee fixed' },
  { key: 'packaging_cost', label: 'Packaging cost' },
  { key: 'discount_pct', label: 'Discount %', pct: true },
  { key: 'other_variable_cost', label: 'Other variable cost' },
  { key: 'ad_cost_per_order', label: 'Advertising cost per order' },
];

export type ProfitClass =
  | 'profit_champion'
  | 'growth_candidate'
  | 'stable'
  | 'margin_risk'
  | 'loss_maker'
  | 'unclassified';

export const CLASS_LABELS: Record<ProfitClass, string> = {
  profit_champion: 'Profit Champion',
  growth_candidate: 'Growth Candidate',
  stable: 'Stable Product',
  margin_risk: 'Margin Risk',
  loss_maker: 'Loss Maker',
  unclassified: 'Unclassified',
};

export const CLASS_COLORS: Record<ProfitClass, string> = {
  profit_champion: 'text-sage-700 bg-sage-100',
  growth_candidate: 'text-aubergine-700 bg-aubergine-100',
  stable: 'text-warm-700 bg-warm-100',
  margin_risk: 'text-amber-700 bg-amber-100',
  loss_maker: 'text-coral-700 bg-coral-100',
  unclassified: 'text-warm-600 bg-warm-100',
};

export interface ClassificationThresholds {
  championMinMargin: number; // contribution margin >= this → champion
  growthMinMargin: number; // >= this → growth candidate
  stableMinMargin: number; // >= this → stable
  riskMinMargin: number; // >= this → margin risk; below → loss maker
}

export const DEFAULT_THRESHOLDS: ClassificationThresholds = {
  championMinMargin: 30,
  growthMinMargin: 20,
  stableMinMargin: 10,
  riskMinMargin: 0,
};

export interface ProfitCalc {
  sellingPrice: number | null;
  effectivePrice: number; // sale price if present, else price, after discount pct
  nonAdVariableCosts: number | null; // null when any component unknown
  missingComponents: string[]; // which cost fields are missing
  beforeAdContribution: number | null;
  contributionAfterAds: number | null;
  contributionMargin: number | null; // percent
  breakEvenCpa: number | null;
  breakEvenRoas: number | null;
  paymentFee: number | null;
  discountValue: number | null;
  classification: ProfitClass;
  explanation: string[];
}

export function effectiveSellingPrice(p: ProductForProfit, cost: CostRow | null): number | null {
  const base = p.sale_price ?? p.price;
  if (base === null || base === undefined) return null;
  const d = cost?.discount_pct;
  if (d !== null && d !== undefined && d > 0) return base * (1 - d / 100);
  return base;
}

export function calcProfit(
  product: ProductForProfit,
  cost: CostRow | null,
  thresholds: ClassificationThresholds = DEFAULT_THRESHOLDS
): ProfitCalc {
  const explanation: string[] = [];
  const sellingPrice = effectiveSellingPrice(product, cost);

  if (sellingPrice === null) {
    explanation.push('No selling price on the product record — profit cannot be calculated.');
  } else {
    explanation.push(
      `Selling price: ${sellingPrice.toFixed(2)}${cost ? ` (after discount of ${cost.discount_pct ?? 0}%)` : ''}.`
    );
  }

  const missingComponents: string[] = [];
  if (!cost) {
    explanation.push('No cost record exists for this product yet.');
    for (const f of COST_FIELDS) missingComponents.push(f.label);
  } else {
    for (const f of COST_FIELDS) {
      const v = cost[f.key];
      if (v === null || v === undefined) missingComponents.push(f.label);
    }
  }

  // Non-ad variable costs
  let nonAd: number | null = null;
  if (cost) {
    let ok = true;
    let sum = 0;
    const parts: string[] = [];
    const add = (label: string, v: number | null) => {
      if (v === null || v === undefined) {
        ok = false;
        missingComponents.push(label);
        return;
      }
      sum += v;
      if (v !== 0) parts.push(`${label} ${v.toFixed(2)}`);
    };
    add('COGS', cost.cogs);
    add('Shipping', cost.shipping_cost);
    add('Fulfilment', cost.fulfillment_cost);
    add('Packaging', cost.packaging_cost);
    add('Other variable', cost.other_variable_cost);

    // payment fee: pct of price + fixed
    let payFee: number | null = null;
    if (sellingPrice !== null) {
      if (cost.payment_fee_pct !== null && cost.payment_fee_pct !== undefined) {
        const pctAmt = (sellingPrice * cost.payment_fee_pct) / 100;
        payFee = (payFee ?? 0) + pctAmt;
        parts.push(`Payment fee ${(cost.payment_fee_pct)}% = ${pctAmt.toFixed(2)}`);
      }
      if (cost.payment_fee_fixed !== null && cost.payment_fee_fixed !== undefined) {
        payFee = (payFee ?? 0) + cost.payment_fee_fixed;
        parts.push(`Payment fee fixed ${cost.payment_fee_fixed.toFixed(2)}`);
      }
      if (payFee === null) {
        ok = false;
        missingComponents.push('Payment fee');
      }
    }

    if (sellingPrice === null || !ok || payFee === null) {
      nonAd = null;
    } else {
      nonAd = sum + payFee;
      explanation.push(`Non-ad variable costs = ${parts.join(' + ')} = ${nonAd.toFixed(2)}.`);
    }
  }

  const beforeAd = sellingPrice !== null && nonAd !== null ? sellingPrice - nonAd : null;
  if (beforeAd !== null) {
    explanation.push(`Before-ad contribution = ${sellingPrice!.toFixed(2)} − ${nonAd!.toFixed(2)} = ${beforeAd.toFixed(2)}.`);
  }

  const adOk = cost?.ad_cost_per_order !== null && cost?.ad_cost_per_order !== undefined;
  const contributionAfterAds =
    beforeAd !== null && adOk ? beforeAd - cost!.ad_cost_per_order! : null;
  if (contributionAfterAds !== null) {
    explanation.push(
      `Contribution after advertising = ${beforeAd!.toFixed(2)} − ${cost!.ad_cost_per_order!.toFixed(2)} (ad cost per order) = ${contributionAfterAds.toFixed(2)}.`
    );
  } else if (beforeAd !== null) {
    explanation.push('Advertising cost per order is not recorded, so contribution after advertising cannot be computed.');
  }

  const margin =
    contributionAfterAds !== null && sellingPrice && sellingPrice > 0
      ? (contributionAfterAds / sellingPrice) * 100
      : null;
  if (margin !== null) {
    explanation.push(`Contribution margin = ${contributionAfterAds!.toFixed(2)} ÷ ${sellingPrice!.toFixed(2)} × 100 = ${margin.toFixed(1)}%.`);
  }

  const breakEvenCpa = beforeAd !== null && beforeAd > 0 ? beforeAd : null;
  const breakEvenRoas =
    beforeAd !== null && beforeAd > 0 && sellingPrice && sellingPrice > 0
      ? sellingPrice / beforeAd
      : null;
  if (breakEvenCpa !== null) {
    explanation.push(
      `Break-even CPA = before-ad contribution = ${breakEvenCpa.toFixed(2)} (the most you can spend to acquire one order before becoming unprofitable).`
    );
    explanation.push(`Break-even ROAS = price ÷ before-ad contribution = ${breakEvenRoas!.toFixed(2)}×.`);
  }

  // Classification
  let classification: ProfitClass = 'unclassified';
  if (margin !== null) {
    if (margin >= thresholds.championMinMargin) classification = 'profit_champion';
    else if (margin >= thresholds.growthMinMargin) classification = 'growth_candidate';
    else if (margin >= thresholds.stableMinMargin) classification = 'stable';
    else if (margin >= thresholds.riskMinMargin) classification = 'margin_risk';
    else classification = 'loss_maker';
  }
  if (classification === 'unclassified') {
    explanation.push('Classification: unclassified — cost or price data is incomplete.');
  } else {
    explanation.push(`Classification: ${CLASS_LABELS[classification]} (margin ${margin!.toFixed(1)}% against configurable thresholds).`);
  }

  return {
    sellingPrice,
    effectivePrice: sellingPrice ?? 0,
    nonAdVariableCosts: nonAd,
    missingComponents,
    beforeAdContribution: beforeAd,
    contributionAfterAds,
    contributionMargin: margin,
    breakEvenCpa,
    breakEvenRoas,
    paymentFee: null,
    discountValue: null,
    classification,
    explanation,
  };
}
