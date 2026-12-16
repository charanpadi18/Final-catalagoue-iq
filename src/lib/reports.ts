/*
Builds report payloads for the Reports & History centre from real workspace
data only. Every row and summary number is computed from live tables; a
report with no data produces an honest empty payload, never placeholder
figures. Value kinds distinguish actual / calculated / simulated.
*/
import type { ProfitCalc, ProfitClass } from './profit-calc';
import { CLASS_LABELS } from './profit-calc';

export type ReportKind =
  | 'catalogue_import'
  | 'catalogue_health'
  | 'feed_audit'
  | 'feed_issues'
  | 'ai_suggestions'
  | 'approval_history'
  | 'profitability'
  | 'opportunities'
  | 'ad_simulation'
  | 'intelligence_summary';

export const REPORT_KIND_LABELS: Record<ReportKind, string> = {
  catalogue_import: 'Catalogue import',
  catalogue_health: 'Catalogue health',
  feed_audit: 'Feed Doctor audit',
  feed_issues: 'Resolved & recurring feed issues',
  ai_suggestions: 'AI suggestions',
  approval_history: 'Approval & rejection history',
  profitability: 'Product profitability',
  opportunities: 'Opportunity analysis',
  ad_simulation: 'Advertising simulation',
  intelligence_summary: 'Product intelligence summary',
};

export interface ReportSection {
  heading: string;
  valueKind: 'actual' | 'calculated' | 'simulated';
  lines: string[];
}

export interface ReportPayload {
  sections: ReportSection[];
  comparison?: { label: string; current: number; previous: number | null }[];
}

export interface CatalogueStats {
  totalProducts: number;
  withGtin: number;
  withImage: number;
  withDescription: number;
  avgTitleLength: number;
}

export function buildCatalogueHealth(stats: CatalogueStats): ReportPayload {
  const pct = (n: number) =>
    stats.totalProducts > 0 ? Math.round((n / stats.totalProducts) * 100) : 0;
  return {
    sections: [
      {
        heading: 'Catalogue completeness',
        valueKind: 'actual',
        lines: [
          `Products in workspace: ${stats.totalProducts}`,
          `GTIN present: ${stats.withGtin} (${pct(stats.withGtin)}%)`,
          `Image present: ${stats.withImage} (${pct(stats.withImage)}%)`,
          `Description present: ${stats.withDescription} (${pct(stats.withDescription)}%)`,
        ],
      },
      {
        heading: 'Derived quality indicators',
        valueKind: 'calculated',
        lines: [
          `Average title length: ${stats.avgTitleLength} characters`,
        ],
      },
    ],
  };
}

export interface ProfitSummaryStats {
  total: number;
  analysed: number;
  positive: number;
  negative: number;
  missingCost: number;
  avgMargin: number | null;
  distribution: { classification: ProfitClass; count: number }[];
}

export function buildProfitabilityReport(summary: ProfitSummaryStats): ReportPayload {
  const lines = [
    `Products analysed: ${summary.analysed} of ${summary.total}`,
    `Positive contribution after ads: ${summary.positive}`,
    `Negative contribution after ads: ${summary.negative}`,
    `Missing cost records: ${summary.missingCost} (unclassified)`,
    `Average contribution margin: ${summary.avgMargin !== null ? `${summary.avgMargin.toFixed(1)}%` : '—'}`,
  ];
  for (const d of summary.distribution) {
    lines.push(`${CLASS_LABELS[d.classification]}: ${d.count}`);
  }
  return {
    sections: [
      {
        heading: 'Profitability (contribution after advertising)',
        valueKind: 'calculated',
        lines,
      },
    ],
  };
}

export interface SimulationSummary {
  name: string;
  createdAt: string;
  budget: number;
  contributionProfit: number | null;
  roas: number | null;
  cpa: number | null;
}

export function buildSimulationReport(sims: SimulationSummary[]): ReportPayload {
  return {
    sections: [
      {
        heading: 'Saved advertising scenarios (simulated estimates)',
        valueKind: 'simulated',
        lines: sims.length
          ? sims.map(
              (s) =>
                `${s.name} (${new Date(s.createdAt).toLocaleDateString()}): budget ${s.budget.toFixed(2)}, ` +
                `contribution ${s.contributionProfit !== null ? s.contributionProfit.toFixed(2) : '—'}, ` +
                `ROAS ${s.roas !== null ? `${s.roas.toFixed(2)}x` : '—'}, CPA ${s.cpa !== null ? s.cpa.toFixed(2) : '—'}`
            )
          : ['No saved scenarios yet.'],
      },
      {
        heading: 'Note',
        valueKind: 'simulated',
        lines: [
          'Simulator figures are estimates based on the assumptions you entered. They are not actual campaign performance and must not be mixed with real business results.',
        ],
      },
    ],
  };
}

export function buildIntelligenceSummary(parts: {
  catalogue: CatalogueStats;
  auditsRun: number;
  openFindings: number;
  suggestionsGenerated: number;
  suggestionsApproved: number;
  suggestionsRejected: number;
  profit: ProfitSummaryStats;
  opportunitiesOpen: number;
  opportunitiesCompleted: number;
  simulationsSaved: number;
}): ReportPayload {
  return {
    sections: [
      {
        heading: 'Catalogue',
        valueKind: 'actual',
        lines: [
          `Products: ${parts.catalogue.totalProducts}`,
          `Feed Doctor audits run: ${parts.auditsRun}`,
          `Open feed findings: ${parts.openFindings}`,
        ],
      },
      {
        heading: 'AI suggestions',
        valueKind: 'actual',
        lines: [
          `Generated: ${parts.suggestionsGenerated}`,
          `Approved: ${parts.suggestionsApproved}`,
          `Rejected: ${parts.suggestionsRejected}`,
        ],
      },
      {
        heading: 'Profitability',
        valueKind: 'calculated',
        lines: [
          `Analysed: ${parts.profit.analysed} of ${parts.profit.total}`,
          `Positive contribution: ${parts.profit.positive}`,
          `Negative contribution: ${parts.profit.negative}`,
        ],
      },
      {
        heading: 'Opportunities & simulations',
        valueKind: 'actual',
        lines: [
          `Open opportunities: ${parts.opportunitiesOpen}`,
          `Completed opportunities: ${parts.opportunitiesCompleted}`,
          `Saved ad scenarios: ${parts.simulationsSaved} (simulated estimates)`,
        ],
      },
    ],
  };
}
