/*
Load, validate and save per-workspace profitability classification
thresholds. Stored inside user_preferences.profit_thresholds as
{ [workspaceId]: thresholds } because user_preferences is one row per user
(workspace scoping happens in the JSON, not in a column).
*/
import type { ClassificationThresholds } from './profit-calc';

export type ThresholdMap = Record<string, ClassificationThresholds>;

export function validateThresholds(t: ClassificationThresholds): string | null {
  const keys = ['championMinMargin', 'growthMinMargin', 'stableMinMargin', 'riskMinMargin'] as const;
  for (const k of keys) {
    const v = t[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100) {
      return 'All thresholds must be numbers between 0 and 100.';
    }
  }
  if (!(t.championMinMargin >= t.growthMinMargin)) {
    return 'The Champion threshold must be greater than or equal to the Growth threshold.';
  }
  if (!(t.growthMinMargin >= t.stableMinMargin)) {
    return 'The Growth threshold must be greater than or equal to the Stable threshold.';
  }
  if (!(t.stableMinMargin >= t.riskMinMargin)) {
    return 'The Stable threshold must be greater than or equal to the Risk threshold.';
  }
  return null;
}

export function parseThresholds(raw: unknown): ThresholdMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: ThresholdMap = {};
  for (const [wsId, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v && typeof v === 'object') {
      const t = v as Partial<ClassificationThresholds>;
      const candidate: ClassificationThresholds = {
        championMinMargin: Number(t.championMinMargin),
        growthMinMargin: Number(t.growthMinMargin),
        stableMinMargin: Number(t.stableMinMargin),
        riskMinMargin: Number(t.riskMinMargin),
      };
      if (validateThresholds(candidate) === null) out[wsId] = candidate;
    }
  }
  return out;
}
