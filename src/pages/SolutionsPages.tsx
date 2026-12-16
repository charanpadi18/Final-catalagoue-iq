import { Link } from 'react-router-dom';
import { CircleCheck, Building2, Store } from 'lucide-react';
import { PublicFooter, PublicHeader } from '@/components/PublicLayout';
import { CtaSection } from '@/components/SharedSections';

export function SolutionsBrandsPage() {
  return (
    <div className="min-h-screen bg-warm-50">
      <PublicHeader />
      <main>
        <section className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-6 sm:py-24">
          <span className="badge bg-sage-100 text-sage-800">For e-commerce brands</span>
          <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-semibold text-warm-950 sm:text-5xl">
            Your catalogue, healthy and profitable
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-warm-600">
            Growing brands use CatalogueIQ to keep their Google Shopping feed clean and to
            understand which products deserve more budget — and which quietly lose money.
          </p>
        </section>
        <section className="mx-auto max-w-4xl px-4 pb-20 sm:px-6">
          <div className="card p-8">
            <h2 className="text-xl font-semibold text-warm-900">What you can do</h2>
            <ul className="mt-5 space-y-3 text-sm text-warm-600">
              {[
                'Upload your product catalogue as CSV or XLSX and keep the original untouched',
                'Run a versioned Google Merchant Center audit with plain-language explanations',
                'Review AI-suggested title, description and attribute improvements before anything changes',
                'Enter product costs to see contribution profit, break-even CPA and break-even ROAS per product',
                'Get a prioritised opportunity list backed by evidence, not guesswork',
                'Simulate advertising scenarios before committing budget',
              ].map((item) => (
                <li key={item} className="flex gap-2.5">
                  <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-sage-600" />
                  {item}
                </li>
              ))}
            </ul>
            <div className="mt-8 flex gap-3">
              <Link to="/signup" className="btn-primary">Get Started</Link>
              <Link to="/demo" className="btn-secondary">Try the Demo</Link>
            </div>
          </div>
        </section>
        <CtaSection />
      </main>
      <PublicFooter />
    </div>
  );
}

export function SolutionsAgenciesPage() {
  return (
    <div className="min-h-screen bg-warm-50">
      <PublicHeader />
      <main>
        <section className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-6 sm:py-24">
          <span className="badge bg-aubergine-100 text-aubergine-800">For agencies</span>
          <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-semibold text-warm-950 sm:text-5xl">
            Every client catalogue, one platform
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-warm-600">
            Agencies get isolated client workspaces, team roles and a repeatable audit-and-repair
            workflow they can run across every store they manage.
          </p>
        </section>
        <section className="mx-auto max-w-4xl px-4 pb-20 sm:px-6">
          <div className="card p-8">
            <h2 className="text-xl font-semibold text-warm-900">Built for multi-client work</h2>
            <ul className="mt-5 space-y-3 text-sm text-warm-600">
              {[
                'Create independent client workspaces — each with its own products, audits, suggestions and reports',
                'Workspace switcher keeps client data strictly separated, enforced in the database',
                'Invite teammates as owners, administrators, editors, analysts or viewers',
                'Run the same guided six-engine workflow for every client',
                'Export per-client audit, profit and opportunity reports',
              ].map((item) => (
                <li key={item} className="flex gap-2.5">
                  <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-aubergine-600" />
                  {item}
                </li>
              ))}
            </ul>
            <div className="mt-8 flex gap-3">
              <Link to="/signup" className="btn-primary">Get Started</Link>
              <Link to="/demo" className="btn-secondary">Try the Demo</Link>
            </div>
          </div>
        </section>
        <CtaSection />
      </main>
      <PublicFooter />
    </div>
  );
}
