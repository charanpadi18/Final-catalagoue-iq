import { Link } from 'react-router-dom';
import {
  Upload,
  ShieldCheck,
  Sparkles,
  PieChart,
  Target,
  Calculator,
  CheckCircle2,
  Circle,
  ArrowRight,
  Loader2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth-context';

export const WORKFLOW_STEPS = [
  { key: 'upload', label: 'Upload Catalogue', icon: Upload, engine: 'Engine 1' },
  { key: 'feed_doctor', label: 'Run Feed Doctor', icon: ShieldCheck, engine: 'Engine 2' },
  { key: 'ai_repair', label: 'Review AI Repairs', icon: Sparkles, engine: 'Engine 3' },
  { key: 'profit', label: 'Set Up Profit Analysis', icon: PieChart, engine: 'Engine 4' },
  { key: 'opportunities', label: 'Review Opportunities', icon: Target, engine: 'Engine 5' },
  { key: 'simulator', label: 'Simulate Ad Scenarios', icon: Calculator, engine: 'Engine 6' },
] as const;

export interface WorkflowStats {
  productCount: number;
  latestAudit: { score: number; created_at: string } | null;
  totalSuggestions: number;
  pendingSuggestions: number;
  approvedChanges: number;
  costRecords: number;
  opportunityScans: number;
  completedOpportunities: number;
  savedScenarios: number;
}

const STEP_ROUTES: Record<string, string> = {
  upload: '/app/catalogue',
  feed_doctor: '/app/feed-doctor',
  ai_repair: '/app/ai-repair',
  profit: '/app/profit',
  opportunities: '/app/opportunities',
  simulator: '/app/simulator',
};

function computeCompletion(stats: WorkflowStats): Record<string, boolean> {
  // Every completion flag derives from real workspace data — never page visits.
  const suggestionsReviewed =
    stats.totalSuggestions > 0 && stats.pendingSuggestions === 0;
  return {
    upload: stats.productCount > 0,
    feed_doctor: stats.latestAudit !== null,
    ai_repair: stats.approvedChanges > 0 || suggestionsReviewed,
    profit: stats.costRecords > 0,
    opportunities: stats.opportunityScans > 0 && stats.completedOpportunities > 0,
    simulator: stats.savedScenarios > 0,
  };
}

export function GuidedWorkflowPanel({
  workspaceId,
  stats,
  loading,
  className,
}: {
  workspaceId: string;
  stats: WorkflowStats | null;
  loading: boolean;
  className?: string;
}) {
  const { user } = useAuth();
  const [dbSteps, setDbSteps] = useState<string[]>([]);

  // Persisted progress (completed steps the user has explicitly finished) is
  // merged with live data-derived completion — data always wins.
  useEffect(() => {
    if (!user || !workspaceId) return;
    supabase
      .from('workflow_progress')
      .select('completed_steps')
      .eq('user_id', user.id)
      .eq('workspace_id', workspaceId)
      .maybeSingle()
      .then(({ data }) => setDbSteps(data?.completed_steps ?? []));
  }, [user, workspaceId]);

  if (loading || !stats) {
    return (
      <div className={`card p-6 ${className ?? ''}`}>
        <Loader2 className="h-5 w-5 animate-spin text-warm-400" />
      </div>
    );
  }

  const completion = computeCompletion(stats);
  const doneSteps = new Set<string>(
    WORKFLOW_STEPS.filter((s) => completion[s.key]).map((s) => s.key)
  );
  for (const s of dbSteps) doneSteps.add(s);
  const currentStep = WORKFLOW_STEPS.find((s) => !doneSteps.has(s.key)) ?? null;
  const pct = Math.round((doneSteps.size / WORKFLOW_STEPS.length) * 100);

  const REASONS: Record<string, string> = {
    upload: 'Import a CSV or XLSX catalogue to begin. Everything else builds on this.',
    feed_doctor: stats.productCount > 0
      ? `${stats.productCount.toLocaleString()} products are imported — audit them for feed issues.`
      : 'Run the audit to see errors and warnings across your catalogue.',
    ai_repair: stats.latestAudit
      ? `The last audit found issues — generate reviewable AI corrections.`
      : 'Run the Feed Doctor first; suggestions come from its findings.',
    profit: stats.productCount > 0
      ? 'Enter or import product costs (COGS, shipping, fees) to unlock contribution margins.'
      : 'Import a catalogue first, then record product costs.',
    opportunities: stats.costRecords > 0
      ? 'Scan for the highest-impact improvements across catalogue, audit and profit data.'
      : 'Scan your catalogue and cost data for prioritized improvements.',
    simulator: 'Load product economics and test advertising scenarios before committing spend.',
  };

  return (
    <div className={`card p-6 ${className ?? ''}`}>
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-warm-900">Guided Workflow</h2>
        <span className="text-sm font-medium text-warm-500">{pct}% complete</span>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-warm-200">
        <div
          className="h-full rounded-full bg-aubergine-600 transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>

      <ol className="mt-5 space-y-2">
        {WORKFLOW_STEPS.map((s, i) => {
          const done = doneSteps.has(s.key);
          const isCurrent = currentStep?.key === s.key;
          const isPhase3 = ['profit', 'opportunities', 'simulator'].includes(s.key);
          return (
            <li
              key={s.key}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm ${
                isCurrent ? 'bg-aubergine-50' : ''
              }`}
            >
              {done ? (
                <CheckCircle2 className="h-5 w-5 shrink-0 text-sage-600" />
              ) : (
                <Circle
                  className={`h-5 w-5 shrink-0 ${isCurrent ? 'text-aubergine-600' : 'text-warm-300'}`}
                />
              )}
              <span
                className={`flex-1 ${
                  done
                    ? 'text-warm-400 line-through'
                    : isCurrent
                      ? 'font-medium text-warm-900'
                      : 'text-warm-600'
                }`}
              >
                <span className="mr-1.5 text-xs text-warm-400">{i + 1}.</span>
                {s.label}
              </span>
              {isPhase3 ? (
                <span className="badge bg-warm-100 text-[10px] text-warm-500">Phase 3</span>
              ) : (
                <span className="hidden text-xs text-warm-400 sm:block">{s.engine}</span>
              )}
            </li>
          );
        })}
      </ol>

      {currentStep ? (
        <div className="mt-4 rounded-xl border border-warm-200 bg-warm-50 p-4">
          <p className="text-sm font-medium text-warm-900">Next: {currentStep.label}</p>
          <p className="mt-1 text-xs text-warm-500">{REASONS[currentStep.key]}</p>
          <Link to={STEP_ROUTES[currentStep.key]} className="btn-primary mt-3 w-full">
            {currentStep.key === 'upload' ? 'Upload Catalogue' : 'Continue'}{' '}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <div className="mt-4 rounded-xl border border-sage-200 bg-sage-50 p-4 text-sm text-sage-800">
          Workflow complete. You can rerun any stage as your catalogue changes.
        </div>
      )}

      <p className="mt-3 text-[11px] text-warm-400">
        Progress reflects your actual data — imported products, audit runs and reviewed
        suggestions — not page visits.
      </p>
    </div>
  );
}
