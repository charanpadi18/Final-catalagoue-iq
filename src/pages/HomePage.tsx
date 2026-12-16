import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Upload,
  ShieldCheck,
  Sparkles,
  PieChart,
  Target,
  FlaskConical,
  CircleAlert,
  CircleCheck,
  FileWarning,
  Search,
  Coins,
  TrendingDown,
  Layers,
} from 'lucide-react';
import { PublicFooter, PublicHeader } from '@/components/PublicLayout';
import {
  DashboardPreview,
  SixEngineGrid,
  HowItWorksSteps,
  CtaSection,
} from '@/components/SharedSections';

const PROBLEMS = [
  {
    icon: FileWarning,
    title: 'Incomplete product data',
    text: 'Missing GTINs, thin descriptions and empty attributes quietly cost you visibility and sales.',
  },
  {
    icon: CircleAlert,
    title: 'Feed errors',
    text: 'Google Merchant Center disapprovals appear without warning and take days to untangle.',
  },
  {
    icon: Layers,
    title: 'Manual product correction',
    text: 'Fixing hundreds or thousands of products by hand in spreadsheets is slow and error-prone.',
  },
  {
    icon: Search,
    title: 'Unknown product profitability',
    text: 'Without per-product costs, you cannot tell which products actually make money.',
  },
  {
    icon: Coins,
    title: 'Poor prioritization',
    text: 'Everything looks urgent, so the fixes that matter most never rise to the top.',
  },
  {
    icon: TrendingDown,
    title: 'Advertising uncertainty',
    text: 'Budget decisions are made on gut feel because break-even numbers are unknown.',
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-warm-50">
      <PublicHeader />

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-16 text-center sm:px-6 sm:pt-24">
          <div className="animate-fade-in">
            <span className="badge border border-aubergine-200 bg-aubergine-50 text-aubergine-800">
              AI Product Intelligence Platform
            </span>
            <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-semibold text-warm-950 sm:text-5xl">
              Turn product catalogues into smarter business decisions.
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-lg text-warm-600">
              CatalogueIQ audits your product feed, finds what is broken or missing, prepares
              safe AI-assisted corrections, and shows you which products actually earn their
              place — all in one guided workflow.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link to="/demo" className="btn-primary px-7 py-3 text-base">
                Try Interactive Demo <ArrowRight className="h-4 w-4" />
              </Link>
              <Link to="/signup" className="btn-secondary px-7 py-3 text-base">
                Get Started
              </Link>
            </div>
          </div>

          {/* Product interface preview */}
          <div className="animate-slide-up mt-16">
            <DashboardPreview />
          </div>
        </section>

        {/* Customer problems */}
        <section className="border-y border-warm-200 bg-white py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-center text-3xl font-semibold text-warm-950">
              Sound familiar?
            </h2>
            <p className="mx-auto mt-3 max-w-2xl text-center text-warm-600">
              The product data problems that quietly drain time and budget from e-commerce
              teams.
            </p>
            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {PROBLEMS.map((p) => (
                <div key={p.title} className="card p-6 transition-shadow hover:shadow-raised">
                  <p.icon className="h-6 w-6 text-coral-600" strokeWidth={1.8} />
                  <h3 className="mt-4 font-semibold text-warm-900">{p.title}</h3>
                  <p className="mt-2 text-sm text-warm-600">{p.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Six engines */}
        <section className="py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-center text-3xl font-semibold text-warm-950">
              Six engines. One connected workflow.
            </h2>
            <p className="mx-auto mt-3 max-w-2xl text-center text-warm-600">
              Each engine feeds the next, so every step builds on the last.
            </p>
            <SixEngineGrid />
          </div>
        </section>

        {/* How it works */}
        <section className="border-y border-warm-200 bg-white py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-center text-3xl font-semibold text-warm-950">How it works</h2>
            <HowItWorksSteps />
          </div>
        </section>

        {/* Use cases */}
        <section className="py-20">
          <div className="mx-auto grid max-w-6xl gap-6 px-4 sm:px-6 lg:grid-cols-2">
            <div className="card p-8">
              <span className="badge bg-sage-100 text-sage-800">For e-commerce brands</span>
              <h3 className="mt-4 text-xl font-semibold text-warm-900">
                Keep your own catalogue healthy and profitable
              </h3>
              <ul className="mt-4 space-y-2.5 text-sm text-warm-600">
                <li className="flex gap-2"><CircleCheck className="h-4 w-4 shrink-0 text-sage-600" /> Catch feed errors before Google does</li>
                <li className="flex gap-2"><CircleCheck className="h-4 w-4 shrink-0 text-sage-600" /> Repair product data safely with AI suggestions you approve</li>
                <li className="flex gap-2"><CircleCheck className="h-4 w-4 shrink-0 text-sage-600" /> Know every product's contribution profit before you scale ads</li>
              </ul>
              <Link to="/solutions/brands" className="mt-6 inline-flex items-center gap-1 text-sm font-medium text-aubergine-700 hover:text-aubergine-800">
                Learn more <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            <div className="card p-8">
              <span className="badge bg-aubergine-100 text-aubergine-800">For agencies</span>
              <h3 className="mt-4 text-xl font-semibold text-warm-900">
                Manage every client catalogue in one place
              </h3>
              <ul className="mt-4 space-y-2.5 text-sm text-warm-600">
                <li className="flex gap-2"><CircleCheck className="h-4 w-4 shrink-0 text-aubergine-600" /> Isolated workspaces per client with their own data and reports</li>
                <li className="flex gap-2"><CircleCheck className="h-4 w-4 shrink-0 text-aubergine-600" /> Team roles: owners, admins, editors, analysts and viewers</li>
                <li className="flex gap-2"><CircleCheck className="h-4 w-4 shrink-0 text-aubergine-600" /> Repeatable audit-and-repair workflow across all stores</li>
              </ul>
              <Link to="/solutions/agencies" className="mt-6 inline-flex items-center gap-1 text-sm font-medium text-aubergine-700 hover:text-aubergine-800">
                Learn more <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>

        {/* Benefits */}
        <section className="border-y border-warm-200 bg-white py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-center text-3xl font-semibold text-warm-950">
              What you get
            </h2>
            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { icon: ShieldCheck, title: 'Trustworthy data', text: 'A clear, versioned audit of every product feed requirement — with honest explanations, never vague scores.' },
                { icon: Sparkles, title: 'Safe AI assistance', text: 'Suggestions you review and approve. Originals are never overwritten, and invented facts are off-limits.' },
                { icon: PieChart, title: 'Real economics', text: 'Contribution profit per product, with assumptions shown — not black-box scores.' },
                { icon: Target, title: 'Clear next actions', text: 'A guided workflow that always points to the one action that matters most right now.' },
              ].map((b) => (
                <div key={b.title} className="card p-6">
                  <b.icon className="h-6 w-6 text-aubergine-700" strokeWidth={1.8} />
                  <h3 className="mt-4 font-semibold text-warm-900">{b.title}</h3>
                  <p className="mt-2 text-sm text-warm-600">{b.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Pricing summary */}
        <section className="py-20">
          <div className="mx-auto max-w-6xl px-4 text-center sm:px-6">
            <h2 className="text-3xl font-semibold text-warm-950">Simple, honest pricing</h2>
            <p className="mx-auto mt-3 max-w-xl text-warm-600">
              Start free. Upgrade when your catalogue grows.
            </p>
            <Link to="/pricing" className="btn-secondary mt-8">
              View pricing <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>

        <CtaSection />
      </main>

      <PublicFooter />
    </div>
  );
}
