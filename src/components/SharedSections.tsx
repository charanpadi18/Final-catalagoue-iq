import { Link } from 'react-router-dom';
import {
  Upload,
  ShieldCheck,
  Sparkles,
  PieChart,
  Target,
  FlaskConical,
  CheckCircle2,
  CircleCheck,
} from 'lucide-react';

export function DashboardPreview() {
  return (
    <div className="card mx-auto max-w-4xl overflow-hidden p-0 text-left shadow-raised">
      <div className="flex items-center gap-1.5 border-b border-warm-200 bg-warm-100 px-4 py-3">
        <span className="h-2.5 w-2.5 rounded-full bg-warm-300" />
        <span className="h-2.5 w-2.5 rounded-full bg-warm-300" />
        <span className="h-2.5 w-2.5 rounded-full bg-warm-300" />
      </div>
      <div className="grid gap-4 p-6 sm:grid-cols-3">
        <div className="rounded-xl border border-warm-200 bg-warm-50 p-4">
          <p className="text-xs font-medium text-warm-500">Catalogue health</p>
          <p className="mt-1 text-2xl font-semibold text-warm-900">87%</p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-warm-200">
            <div className="h-full w-[87%] rounded-full bg-sage-500" />
          </div>
        </div>
        <div className="rounded-xl border border-warm-200 bg-warm-50 p-4">
          <p className="text-xs font-medium text-warm-500">Feed errors</p>
          <p className="mt-1 text-2xl font-semibold text-coral-600">23</p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-warm-200">
            <div className="h-full w-[23%] rounded-full bg-coral-500" />
          </div>
        </div>
        <div className="rounded-xl border border-warm-200 bg-warm-50 p-4">
          <p className="text-xs font-medium text-warm-500">Pending approvals</p>
          <p className="mt-1 text-2xl font-semibold text-amber-600">41</p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-warm-200">
            <div className="h-full w-[41%] rounded-full bg-amber-500" />
          </div>
        </div>
        <div className="rounded-xl border border-warm-200 bg-warm-50 p-4 sm:col-span-2">
          <p className="text-xs font-medium text-warm-500">Priority opportunities</p>
          <div className="mt-3 space-y-2.5">
            {[
              { label: 'Missing GTIN on 18 products', w: 'w-3/4', c: 'bg-coral-400' },
              { label: 'Thin descriptions on 27 products', w: 'w-1/2', c: 'bg-amber-400' },
              { label: 'Cost data missing for 12 products', w: 'w-1/3', c: 'bg-aubergine-400' },
            ].map((r) => (
              <div key={r.label} className="flex items-center gap-3">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-warm-200">
                  <div className={`h-full ${r.w} ${r.c} rounded-full`} />
                </div>
                <span className="w-56 shrink-0 text-right text-xs text-warm-600">{r.label}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-xl border border-warm-200 bg-warm-50 p-4">
          <p className="text-xs font-medium text-warm-500">Next best action</p>
          <p className="mt-2 text-sm font-medium text-warm-900">Run Feed Doctor</p>
          <p className="mt-1 text-xs text-warm-500">Review 23 products with feed errors.</p>
          <span className="mt-3 inline-flex items-center gap-1 rounded-lg bg-aubergine-700 px-3 py-1.5 text-xs font-medium text-white">
            Start <CheckCircle2 className="h-3 w-3" />
          </span>
        </div>
      </div>
    </div>
  );
}

const ENGINES = [
  {
    icon: Upload,
    name: 'Product Data Intelligence',
    text: 'Import CSV or XLSX catalogues, map columns intelligently and keep every product organised and searchable.',
  },
  {
    icon: ShieldCheck,
    name: 'Feed Doctor & Compliance',
    text: 'A versioned Google Merchant Center rule system explains every error and warning in plain language.',
  },
  {
    icon: Sparkles,
    name: 'AI Repair & Optimization',
    text: 'Safe, reviewable AI suggestions for titles, descriptions and attributes. You approve every change.',
  },
  {
    icon: PieChart,
    name: 'Profit Intelligence',
    text: 'Per-product contribution profit, break-even CPA and ROAS — with every assumption visible.',
  },
  {
    icon: Target,
    name: 'Product Opportunity Intelligence',
    text: 'A prioritised, evidence-backed list of the product fixes and actions worth doing next.',
  },
  {
    icon: FlaskConical,
    name: 'Ads Waste & Profit Simulator',
    text: 'Test advertising scenarios against your real contribution numbers before committing budget.',
  },
];

export function SixEngineGrid() {
  return (
    <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {ENGINES.map((e, i) => (
        <div key={e.name} className="card p-6 transition-shadow hover:shadow-raised">
          <div className="flex items-center justify-between">
            <e.icon className="h-6 w-6 text-aubergine-700" strokeWidth={1.8} />
            <span className="text-xs font-medium text-warm-400">0{i + 1}</span>
          </div>
          <h3 className="mt-4 font-semibold text-warm-900">{e.name}</h3>
          <p className="mt-2 text-sm text-warm-600">{e.text}</p>
        </div>
      ))}
    </div>
  );
}

const STEPS = [
  { n: 1, title: 'Upload your catalogue', text: 'Bring in a CSV or XLSX product feed. Column mapping is automatic and correctable.' },
  { n: 2, title: 'Run the Feed Doctor', text: 'Every product is checked against versioned Google Merchant Center rules with clear explanations.' },
  { n: 3, title: 'Repair with AI, safely', text: 'Review AI-suggested improvements in a sandbox. Approve, edit or reject each one.' },
  { n: 4, title: 'Understand profit', text: 'Add your costs to see true contribution profit and break-even numbers per product.' },
  { n: 5, title: 'Act on opportunities', text: 'A prioritised list tells you exactly which products to fix next and why.' },
  { n: 6, title: 'Simulate before you spend', text: 'Model ad scenarios against real contribution economics, then export your corrected catalogue.' },
];

export function HowItWorksSteps() {
  return (
    <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {STEPS.map((s) => (
        <div key={s.n} className="card p-6">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-aubergine-100 text-sm font-semibold text-aubergine-800">
            {s.n}
          </span>
          <h3 className="mt-4 font-semibold text-warm-900">{s.title}</h3>
          <p className="mt-2 text-sm text-warm-600">{s.text}</p>
        </div>
      ))}
    </div>
  );
}

export function CtaSection() {
  return (
    <section className="border-t border-warm-200 bg-aubergine-950 py-20">
      <div className="mx-auto max-w-3xl px-4 text-center sm:px-6">
        <h2 className="text-3xl font-semibold text-white">
          Ready to see your catalogue clearly?
        </h2>
        <p className="mt-3 text-aubergine-200">
          Try the interactive demo — no signup required. It walks through the full six-engine
          workflow with a sample catalogue.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            to="/demo"
            className="btn-primary bg-white px-7 py-3 text-base text-aubergine-900 hover:bg-warm-100"
          >
            Try Interactive Demo
          </Link>
          <Link
            to="/signup"
            className="btn-secondary border-aubergine-700 bg-transparent px-7 py-3 text-base text-white hover:bg-aubergine-900"
          >
            Get Started
          </Link>
        </div>
        <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-aubergine-300">
          <CircleCheck className="h-3.5 w-3.5" /> No credit card required to try the demo
        </p>
      </div>
    </section>
  );
}
