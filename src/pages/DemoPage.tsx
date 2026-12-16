import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowLeft,
  RotateCcw,
  Play,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  PieChart,
  Target,
  Calculator,
  Upload,
} from 'lucide-react';
import { Logo } from '@/components/Logo';

/*
Try Demo foundation (Phase 1).
The demo is an isolated, clearly-labelled guided tour of the six-engine
journey using a preloaded sample dataset — no AI key or real customer
data involved. Later phases deepen each step with the real engines.
*/

interface DemoStep {
  id: string;
  title: string;
  engine: string;
  body: string;
  detail?: { label: string; value: string }[];
}

const DEMO_STEPS: DemoStep[] = [
  {
    id: 'welcome',
    title: 'Welcome to the interactive demo',
    engine: 'Sample brand: “Northlight Goods”',
    body: 'This guided demo walks through the full CatalogueIQ journey using a sample catalogue of 12 products. Nothing you click here affects real data — the demo uses a clearly isolated sample dataset. In later build phases, each step below becomes fully interactive with the real engines.',
  },
  {
    id: 'upload',
    title: 'Step 1 — Upload your catalogue',
    engine: 'Engine 1 · Product Data Intelligence',
    body: 'You would upload a CSV or XLSX product feed. CatalogueIQ detects the columns automatically, lets you correct the mapping, validates every row and imports products with stable IDs. The original file is preserved untouched.',
    detail: [
      { label: 'Sample file', value: 'northlight_products.csv (12 products)' },
      { label: 'Detected columns', value: 'SKU, Title, Description, Price, Availability, Image link' },
      { label: 'Validation', value: '12 of 12 rows valid — 3 with warnings' },
    ],
  },
  {
    id: 'feed-doctor',
    title: 'Step 2 — Run the Feed Doctor',
    engine: 'Engine 2 · Feed Doctor & Compliance',
    body: 'Every product is checked against versioned Google Merchant Center rules. The audit explains each issue in plain language, classifies it by severity and calculates a catalogue health score. Passing this audit does not guarantee Google approval — it gives you a clear, honest picture of where your feed stands.',
    detail: [
      { label: 'Catalogue health', value: '78 / 100' },
      { label: 'Errors found', value: '4 products with missing GTINs' },
      { label: 'Warnings', value: '5 products with thin descriptions (under 90 characters)' },
    ],
  },
  {
    id: 'ai-repair',
    title: 'Step 3 — Review AI-suggested repairs',
    engine: 'Engine 3 · AI Repair & Optimization',
    body: 'The AI Repair Lab proposes improved titles, descriptions and attributes for eligible products. Each suggestion shows its reasoning and confidence, and clearly flags when source information is insufficient. The AI never invents GTINs, prices, materials or certifications — and nothing changes until you approve it.',
    detail: [
      { label: 'Sample suggestion', value: 'Rewrite title for “Trail Water Bottle 750ml” to include brand and capacity' },
      { label: 'Confidence', value: 'High — based on existing product facts' },
      { label: 'Flagged', value: '2 products with insufficient source information' },
    ],
  },
  {
    id: 'sandbox',
    title: 'Step 4 — Approve changes in the Sandbox',
    engine: 'Engine 3 · Sandbox & approval workflow',
    body: 'In the Sandbox you compare the original value with the suggested value side by side, see why the change was recommended, then approve, edit or reject it. Every decision is recorded in an immutable history, and only approved changes ever reach the corrected export.',
    detail: [
      { label: 'Original', value: '“Water bottle”' },
      { label: 'Suggested', value: '“Northlight Trail Water Bottle 750ml — Insulated Stainless Steel”' },
      { label: 'Your action in the demo', value: 'Approve or reject — try it below' },
    ],
  },
  {
    id: 'profit',
    title: 'Step 5 — Understand product profit',
    engine: 'Engine 4 · Profit Intelligence',
    body: 'Enter per-product costs (goods, shipping, fulfilment, payment fees). CatalogueIQ calculates contribution profit, contribution margin, break-even CPA and break-even ROAS for each product — showing every assumption. With cost data missing, products stay unclassified rather than guessed.',
    detail: [
      { label: 'Example product', value: 'Trail Water Bottle 750ml' },
      { label: 'Selling price', value: '$29.99 · Variable costs $11.40' },
      { label: 'Before-ad contribution', value: '$18.59 → Break-even ROAS 1.61' },
    ],
  },
  {
    id: 'opportunities',
    title: 'Step 6 — Review prioritised opportunities',
    engine: 'Engine 5 · Product Opportunity Intelligence',
    body: 'The Opportunity Centre turns your audit and profit data into a prioritised action list, each with evidence and a recommended next step. Products missing profitability information are flagged rather than silently ranked.',
    detail: [
      { label: 'Top opportunity', value: 'Add missing GTINs to 4 products (blocks Google approval)' },
      { label: 'Second', value: 'Enrich 5 thin descriptions on high-margin products' },
      { label: 'Third', value: 'Add cost data for 3 products to complete profit picture' },
    ],
  },
  {
    id: 'simulator',
    title: 'Step 7 — Simulate advertising scenarios',
    engine: 'Engine 6 · Ads Waste & Profit Simulator',
    body: 'Test what different CPCs, conversion rates and budgets would mean for contribution profit — before spending anything. Every scenario is clearly labelled as an estimate based on your inputs, not a prediction.',
    detail: [
      { label: 'Scenario A', value: 'CPC $0.45 · CVR 2.5% → contribution positive' },
      { label: 'Scenario B', value: 'CPC $0.90 · CVR 1.8% → contribution negative' },
      { label: 'Break-even CPA', value: '$18.59 for this product' },
    ],
  },
  {
    id: 'finish',
    title: 'That is the full journey',
    engine: 'Review & Export',
    body: 'At the end you get a complete workflow report: audit summary, approved changes, profit picture, opportunities and scenarios — plus the corrected catalogue export containing only your approved changes. Create a free account to run this on your own catalogue.',
  },
];

const STEP_ICONS: Record<string, typeof Upload> = {
  upload: Upload,
  'feed-doctor': ShieldCheck,
  'ai-repair': Sparkles,
  sandbox: CheckCircle2,
  profit: PieChart,
  opportunities: Target,
  simulator: Calculator,
};

export default function DemoPage() {
  const [stepIndex, setStepIndex] = useState(0);
  const [sandboxChoice, setSandboxChoice] = useState<'approved' | 'rejected' | null>(null);
  const [completed, setCompleted] = useState(false);

  const step = DEMO_STEPS[stepIndex];
  const isLast = stepIndex === DEMO_STEPS.length - 1;
  const Icon = STEP_ICONS[step.id] ?? Play;

  function restart() {
    setStepIndex(0);
    setSandboxChoice(null);
    setCompleted(false);
  }

  function next() {
    if (isLast) {
      setCompleted(true);
    } else {
      setStepIndex((i) => Math.min(i + 1, DEMO_STEPS.length - 1));
    }
  }

  function back() {
    setStepIndex((i) => Math.max(i - 1, 0));
  }

  return (
    <div className="flex min-h-screen flex-col bg-warm-50">
      <header className="border-b border-warm-200 bg-white">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <div className="flex items-center gap-3">
            <span className="badge bg-amber-100 text-amber-800">Demo mode — sample data only</span>
            <Link to="/" className="btn-ghost">Exit Demo</Link>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 py-10 sm:px-6">
        {completed ? (
          <div className="card animate-fade-in mx-auto max-w-2xl p-10 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-sage-600" />
            <h1 className="mt-5 text-2xl font-semibold text-warm-950">Demo complete</h1>
            <p className="mx-auto mt-3 max-w-md text-sm text-warm-600">
              You have walked through the full six-engine journey: upload, feed audit, AI-assisted
              repair, sandbox approval, profit analysis, opportunities and ad simulation. In the
              real application each step works on your own catalogue and all results are stored
              in your workspace.
            </p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <Link to="/signup" className="btn-primary px-7 py-3">
                Get Started — Create Account
              </Link>
              <button onClick={restart} className="btn-secondary px-7 py-3">
                <RotateCcw className="h-4 w-4" /> Restart Demo
              </button>
            </div>
          </div>
        ) : (
          <div className="grid gap-8 lg:grid-cols-3">
            {/* Progress rail */}
            <div className="lg:col-span-1">
              <div className="card p-5 lg:sticky lg:top-6">
                <p className="text-xs font-medium uppercase tracking-wider text-warm-400">
                  Demo progress
                </p>
                <ol className="mt-3 space-y-1.5">
                  {DEMO_STEPS.map((s, i) => (
                    <li key={s.id}>
                      <button
                        onClick={() => setStepIndex(i)}
                        disabled={i > stepIndex}
                        className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${
                          i === stepIndex
                            ? 'bg-aubergine-50 font-medium text-aubergine-800'
                            : i < stepIndex
                              ? 'text-warm-500 hover:bg-warm-100'
                              : 'text-warm-300'
                        }`}
                      >
                        {i < stepIndex ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-sage-600" />
                        ) : (
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              i === stepIndex ? 'bg-aubergine-600' : 'bg-warm-300'
                            }`}
                          />
                        )}
                        <span className="truncate">{s.title}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            {/* Step content */}
            <div className="animate-fade-in lg:col-span-2">
              <div className="card p-8">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-aubergine-100">
                    <Icon className="h-5 w-5 text-aubergine-700" />
                  </span>
                  <span className="text-xs font-medium text-warm-500">{step.engine}</span>
                </div>
                <h1 className="mt-4 text-xl font-semibold text-warm-950">{step.title}</h1>
                <p className="mt-3 text-sm text-warm-600">{step.body}</p>

                {step.detail && (
                  <dl className="mt-6 space-y-2.5 rounded-xl border border-warm-200 bg-warm-50 p-4">
                    {step.detail.map((d) => (
                      <div key={d.label} className="text-sm">
                        <dt className="text-xs font-medium text-warm-500">{d.label}</dt>
                        <dd className="mt-0.5 text-warm-800">{d.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}

                {step.id === 'sandbox' && (
                  <div className="mt-6 rounded-xl border border-warm-200 p-4">
                    <p className="text-sm font-medium text-warm-900">Try it: approve or reject</p>
                    <div className="mt-3 flex flex-wrap gap-3">
                      <button
                        onClick={() => setSandboxChoice('approved')}
                        className={`btn-secondary ${sandboxChoice === 'approved' ? 'ring-2 ring-sage-500' : ''}`}
                      >
                        <CheckCircle2 className="h-4 w-4 text-sage-600" /> Approve
                      </button>
                      <button
                        onClick={() => setSandboxChoice('rejected')}
                        className={`btn-secondary ${sandboxChoice === 'rejected' ? 'ring-2 ring-coral-400' : ''}`}
                      >
                        Reject
                      </button>
                    </div>
                    {sandboxChoice && (
                      <p className="mt-3 animate-fade-in text-sm text-warm-600">
                        {sandboxChoice === 'approved'
                          ? 'Recorded. In the real app, this change would now be queued for the corrected export — with a full audit trail.'
                          : 'Recorded. In the real app, the original value stays untouched and the suggestion is marked rejected.'}
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-8 flex items-center justify-between">
                  <button onClick={back} className="btn-ghost" disabled={stepIndex === 0}>
                    <ArrowLeft className="h-4 w-4" /> Back
                  </button>
                  <button onClick={next} className="btn-primary">
                    {isLast ? 'Finish Demo' : 'Continue'} <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <button
                onClick={restart}
                className="mt-4 inline-flex items-center gap-1.5 text-sm text-warm-500 hover:text-warm-700"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Restart demo
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
