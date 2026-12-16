/*
Opportunity Centre detection: combines real workspace data — products,
latest audit findings, AI suggestion status, cost coverage and profit
margins — into prioritized opportunity cards. No advertising performance
is ever inferred from catalogue data alone; performance-based detection
only runs when the user has supplied actual performance inputs.
*/

import type { ProfitClass, ProfitCalc } from './profit-calc';
import { CLASS_LABELS } from './profit-calc';

export type Priority = 'critical' | 'high' | 'medium' | 'low';

export interface DetectedOpportunity {
  title: string;
  description: string;
  priority: Priority;
  priorityReason: string;
  confidence: 'high' | 'medium' | 'low';
  recommendedAction: string;
  estimatedEffort: string;
  relatedEngine: string;
  sourceType: string;
  dedupeKey: string;
  productIds: string[];
  affectedCount: number;
  evidence: string[];
}

interface ProductRow {
  id: string;
  title: string | null;
  sku: string | null;
  product_type: string | null;
  image_url: string | null;
  price: number | null;
}

interface FindingRow {
  product_id: string;
  rule_id: string;
  severity: string;
  field: string;
  explanation: string;
}

interface SuggestionRow {
  product_id: string;
  status: string;
  field: string;
}

interface CostRow {
  product_id: string;
  cogs: number | null;
  ad_cost_per_order: number | null;
}

export interface OpportunityInput {
  products: ProductRow[];
  findings: FindingRow[];
  suggestions: SuggestionRow[];
  costs: CostRow[];
  profits: Map<string, ProfitCalc>;
  classifications: Map<string, ProfitClass>;
  performanceData?: {
    productId: string;
    clicks: number;
    conversions: number;
    adSpend: number;
  }[];
}

export function detectOpportunities(input: OpportunityInput): DetectedOpportunity[] {
  const ops: DetectedOpportunity[] = [];
  const { products, findings, suggestions, costs, profits, classifications } = input;

  const costMap = new Map(costs.map((c) => [c.product_id, c]));
  const findingsByProduct = new Map<string, FindingRow[]>();
  for (const f of findings) {
    const arr = findingsByProduct.get(f.product_id) ?? [];
    arr.push(f);
    findingsByProduct.set(f.product_id, arr);
  }

  // 1. High-margin products with poor feed quality
  const highMarginPoorFeed = products.filter((p) => {
    const c = classifications.get(p.id);
    return (c === 'profit_champion' || c === 'growth_candidate') &&
      findingsByProduct.has(p.id);
  });
  if (highMarginPoorFeed.length > 0) {
    ops.push({
      title: `High-margin products still carry feed issues (${highMarginPoorFeed.length})`,
      description:
        'Products with strong contribution margins still trigger Feed Doctor findings. Fixing these protects revenue on products that matter most to profit.',
      priority: highMarginPoorFeed.length >= 10 ? 'critical' : 'high',
      priorityReason: `High business impact: ${highMarginPoorFeed.length} profitable products are at risk of underperforming in feeds; profitability data exists, so this combines impact with severity.`,
      confidence: 'high',
      recommendedAction: 'Open the Feed Doctor, filter to these products and run AI Repair on the automatable findings.',
      estimatedEffort: 'Medium — mostly automatable fixes via AI Repair Lab.',
      relatedEngine: 'Feed Doctor + Profit Intelligence',
      sourceType: 'high_margin_poor_feed',
      dedupeKey: 'high_margin_poor_feed',
      productIds: highMarginPoorFeed.map((p) => p.id),
      affectedCount: highMarginPoorFeed.length,
      evidence: highMarginPoorFeed.slice(0, 5).map((p) => {
        const fs = findingsByProduct.get(p.id)!;
        return `${p.title ?? p.id}: ${fs.length} finding(s), margin ${profits.get(p.id)?.contributionMargin?.toFixed(1) ?? '?'}% (${CLASS_LABELS[classifications.get(p.id) ?? 'unclassified']})`;
      }),
    });
  }

  // 2. Weak titles
  const weakTitles = products.filter((p) => (p.title ?? '').trim().length < 30);
  if (weakTitles.length >= 5) {
    ops.push({
      title: `Weak product titles (${weakTitles.length} products under 30 characters)`,
      description:
        'Short titles reduce feed matching quality and usually miss brand, product name or key attributes.',
      priority: weakTitles.length >= 50 ? 'high' : weakTitles.length >= 20 ? 'medium' : 'low',
      priorityReason: `Affects ${weakTitles.length} products; severity is moderate because titles are automatable and low-risk to improve.`,
      confidence: 'high',
      recommendedAction: 'Use the AI Repair Lab to generate longer, more descriptive titles, then review in the Sandbox.',
      estimatedEffort: 'Low — bulk automatable.',
      relatedEngine: 'AI Repair Lab',
      sourceType: 'weak_titles',
      dedupeKey: 'weak_titles',
      productIds: weakTitles.slice(0, 100).map((p) => p.id),
      affectedCount: weakTitles.length,
      evidence: weakTitles.slice(0, 5).map((p) => `"${p.title ?? ''}" (${(p.title ?? '').length} chars)`),
    });
  }

  // 3. Missing images / invalid image URLs
  const missingImages = products.filter((p) => !p.image_url || !/^https?:\/\//i.test(p.image_url));
  if (missingImages.length > 0) {
    ops.push({
      title: `Missing or invalid image links (${missingImages.length} products)`,
      description:
        'Products without a valid http(s) image link are typically disapproved in Shopping feeds.',
      priority: missingImages.length >= 20 ? 'critical' : missingImages.length >= 5 ? 'high' : 'medium',
      priorityReason: `Blocking severity: products without valid images cannot list. ${missingImages.length} products affected.`,
      confidence: 'high',
      recommendedAction: 'Add image URLs to these products in the source catalogue and re-import, or update them directly.',
      estimatedEffort: 'Medium — needs source data.',
      relatedEngine: 'Product Catalogue',
      sourceType: 'missing_images',
      dedupeKey: 'missing_images',
      productIds: missingImages.slice(0, 100).map((p) => p.id),
      affectedCount: missingImages.length,
      evidence: missingImages.slice(0, 5).map((p) => `${p.title ?? p.id}: ${p.image_url ? `"${p.image_url}" is not a valid URL` : 'no image URL'}`),
    });
  }

  // 4. Recurring feed errors
  const errorFindings = findings.filter((f) => f.severity === 'error');
  const errorsByRule = new Map<string, { count: number; products: string[]; explanation: string }>();
  for (const f of errorFindings) {
    const cur = errorsByRule.get(f.rule_id) ?? { count: 0, products: [], explanation: f.explanation };
    cur.count++;
    if (cur.products.length < 100) cur.products.push(f.product_id);
    errorsByRule.set(f.rule_id, cur);
  }
  for (const [rule, info] of errorsByRule) {
    if (info.count < 5) continue;
    ops.push({
      title: `Recurring error: ${info.explanation} (${info.count} products)`,
      description: `The same error-level Feed Doctor rule fires across ${info.count} products. Fixing it once per product resolves a systemic data gap.`,
      priority: info.count >= 50 ? 'critical' : info.count >= 20 ? 'high' : 'medium',
      priorityReason: `Error-severity issue repeated across ${info.count} products — the count drives the priority.`,
      confidence: 'high',
      recommendedAction: 'Fix the underlying data at the source where possible; otherwise run AI Repair for automatable fields.',
      estimatedEffort: info.count >= 50 ? 'High — systemic data issue.' : 'Medium.',
      relatedEngine: 'Feed Doctor',
      sourceType: 'recurring_error',
      dedupeKey: `recurring_error_${rule}`,
      productIds: info.products,
      affectedCount: info.count,
      evidence: [`Rule: ${rule}`, `${info.count} products affected`],
    });
  }

  // 5. Unapproved AI suggestions waiting
  const pendingSuggestions = suggestions.filter((s) => s.status === 'pending');
  const pendingProducts = [...new Set(pendingSuggestions.map((s) => s.product_id))];
  if (pendingSuggestions.length >= 10) {
    ops.push({
      title: `Unreviewed AI suggestions waiting in the Sandbox (${pendingSuggestions.length} across ${pendingProducts.length} products)`,
      description:
        'AI-generated improvements exist but have not been approved, so none of the value has been realized yet.',
      priority: pendingSuggestions.length >= 100 ? 'high' : 'medium',
      priorityReason: `Reviewing unlocks already-generated value; effort is low because suggestions exist and only need review. ${pendingSuggestions.length} suggestions pending.`,
      confidence: 'high',
      recommendedAction: 'Open the Sandbox and review pending suggestions in bulk.',
      estimatedEffort: 'Low — review only.',
      relatedEngine: 'Sandbox',
      sourceType: 'pending_suggestions',
      dedupeKey: 'pending_suggestions',
      productIds: pendingProducts.slice(0, 100),
      affectedCount: pendingProducts.length,
      evidence: [`${pendingSuggestions.length} suggestions pending across ${pendingProducts.length} products`],
    });
  }

  // 6. Missing cost information
  const missingCosts = products.filter((p) => !costMap.has(p.id));
  if (missingCosts.length > 0) {
    const withPrice = missingCosts.filter((p) => p.price !== null);
    ops.push({
      title: `Missing cost information (${missingCosts.length} products without cost records)`,
      description:
        'Products without cost records cannot be classified for profitability, which limits both Profit Intelligence and the Opportunity Centre.',
      priority: missingCosts.length >= 100 ? 'high' : missingCosts.length >= 20 ? 'medium' : 'low',
      priorityReason: `Data completeness gap: ${missingCosts.length} of ${products.length} products lack costs. Impact grows with catalogue coverage.`,
      confidence: 'high',
      recommendedAction: 'Use bulk cost entry or CSV cost import in Profit Intelligence to fill the gaps.',
      estimatedEffort: withPrice.length > 0 ? 'Medium — bulk entry available.' : 'Low.',
      relatedEngine: 'Profit Intelligence',
      sourceType: 'missing_costs',
      dedupeKey: 'missing_costs',
      productIds: missingCosts.slice(0, 100).map((p) => p.id),
      affectedCount: missingCosts.length,
      evidence: [`${missingCosts.length} products without cost records of ${products.length} total`],
    });
  }

  // 7. Negative / weak contribution margins
  const lossMakers: string[] = [];
  const weakMargins: string[] = [];
  for (const p of products) {
    const c = classifications.get(p.id);
    if (c === 'loss_maker') lossMakers.push(p.id);
    else if (c === 'margin_risk') weakMargins.push(p.id);
  }
  if (lossMakers.length > 0) {
    ops.push({
      title: `Loss makers detected (${lossMakers.length} products with negative contribution)`,
      description:
        'These products sell below their variable cost. Every order loses money before advertising.',
      priority: lossMakers.length >= 10 ? 'critical' : 'high',
      priorityReason: `Direct profit damage: ${lossMakers.length} products have negative contribution margin, the most severe financial signal available.`,
      confidence: 'high',
      recommendedAction: 'Review pricing or cost structure for these products; consider raising price or reducing variable costs.',
      estimatedEffort: 'Medium — requires pricing decisions.',
      relatedEngine: 'Profit Intelligence',
      sourceType: 'loss_makers',
      dedupeKey: 'loss_makers',
      productIds: lossMakers.slice(0, 100),
      affectedCount: lossMakers.length,
      evidence: lossMakers.slice(0, 5).map((id) => {
        const calc = profits.get(id);
        return `Margin ${calc?.contributionMargin?.toFixed(1) ?? '?'}% — before-ad contribution ${calc?.beforeAdContribution?.toFixed(2) ?? '?'}`;
      }),
    });
  }
  if (weakMargins.length >= 5) {
    ops.push({
      title: `Margin risks (${weakMargins.length} products below 10% margin)`,
      description:
        'Products with thin positive margins. One cost increase or discount could push them to a loss.',
      priority: 'medium',
      priorityReason: `Margin erosion risk across ${weakMargins.length} products; impact is moderate until advertising costs are added.`,
      confidence: 'medium',
      recommendedAction: 'Record advertising cost per order for these products to see the true contribution picture.',
      estimatedEffort: 'Low — data entry.',
      relatedEngine: 'Profit Intelligence',
      sourceType: 'margin_risks',
      dedupeKey: 'margin_risks',
      productIds: weakMargins.slice(0, 100),
      affectedCount: weakMargins.length,
      evidence: [`${weakMargins.length} products classified Margin Risk`],
    });
  }

  // 8. Performance-based detection — ONLY with real user-supplied data
  if (input.performanceData && input.performanceData.length > 0) {
    const perf = input.performanceData;
    const highClickLowConv = perf.filter(
      (p) => p.clicks >= 100 && p.conversions / Math.max(1, p.clicks) < 0.01
    );
    if (highClickLowConv.length > 0) {
      ops.push({
        title: `High clicks, low conversion (${highClickLowConv.length} products)`,
        description:
          'Products attracting significant clicks that rarely convert. Commonly caused by weak product pages, uncompetitive pricing, or mismatched expectations.',
        priority: 'high',
        priorityReason: `Advertising spend is likely wasted on ${highClickLowConv.length} products with real click volume but almost no orders (based on the performance data you supplied).`,
        confidence: 'high',
        recommendedAction: 'Improve the product page, re-check price competitiveness, or reduce bids for these products.',
        estimatedEffort: 'Medium.',
        relatedEngine: 'Ads Simulator + Product Catalogue',
        sourceType: 'high_click_low_conversion',
        dedupeKey: 'high_click_low_conversion',
        productIds: highClickLowConv.map((p) => p.productId).slice(0, 100),
        affectedCount: highClickLowConv.length,
        evidence: highClickLowConv.slice(0, 5).map((p) => `${p.clicks} clicks, ${p.conversions} orders`),
      });
    }

    const highSpendWeakContribution = perf.filter((p) => {
      const calc = profits.get(p.productId);
      if (!calc?.contributionAfterAds) return p.adSpend > 0;
      return p.adSpend > 0 && calc.contributionAfterAds < 0;
    });
    if (highSpendWeakContribution.length > 0) {
      ops.push({
        title: `Advertising spend on products with weak contribution (${highSpendWeakContribution.length})`,
        description:
          'Products receiving advertising spend whose unit economics cannot support it based on recorded costs.',
        priority: 'critical',
        priorityReason: `Spend on unprofitable products compounds losses; based on the actual ad spend and cost data you supplied.`,
        confidence: 'high',
        recommendedAction: 'Pause or reduce spend for these products until their margin is fixed, or verify cost records are accurate.',
        estimatedEffort: 'Low — bid adjustments.',
        relatedEngine: 'Profit Intelligence + Ads Simulator',
        sourceType: 'high_spend_weak_contribution',
        dedupeKey: 'high_spend_weak_contribution',
        productIds: highSpendWeakContribution.map((p) => p.productId).slice(0, 100),
        affectedCount: highSpendWeakContribution.length,
        evidence: highSpendWeakContribution.slice(0, 5).map((p) => {
          const calc = profits.get(p.productId);
          return `Spend ${p.adSpend.toFixed(2)} vs contribution after ads ${calc?.contributionAfterAds?.toFixed(2) ?? 'unknown'}`;
        }),
      });
    }
  }

  return ops;
}
