import { Link } from 'react-router-dom';
import { Check, CircleAlert, CircleCheck } from 'lucide-react';
import { useState } from 'react';
import { PublicFooter, PublicHeader } from '@/components/PublicLayout';
import { CtaSection } from '@/components/SharedSections';
import { PLANS, priceLabel, type PlanDefinition, type PlanRegion } from '@/lib/plans';

const FAQS = [
  {
    q: 'Does a passing audit guarantee Google approval?',
    a: 'No. The Feed Doctor checks your products against a versioned set of Google Merchant Center rules and explains what it finds. It significantly improves data quality, but no tool can guarantee approval.',
  },
  {
    q: 'Will the AI change my product data automatically?',
    a: 'Never. AI suggestions are proposals only. You review each one in the Sandbox and decide whether to approve, edit or reject it. Originals are preserved.',
  },
  {
    q: 'Does the AI invent product information?',
    a: 'No. The system is designed not to invent GTINs, MPNs, prices, materials or certifications. When source information is insufficient, it says so instead of guessing.',
  },
  {
    q: 'Is contribution profit the same as net profit?',
    a: 'No. Contribution profit is selling price minus variable costs, which is useful for product and advertising decisions but is not a full profit-and-loss calculation.',
  },
  {
    q: 'What file formats can I import?',
    a: 'CSV and XLSX files. The import includes validation, preview, column mapping and a row-level error report. Your original file is preserved unchanged.',
  },
  {
    q: 'Can my agency manage multiple clients?',
    a: 'Yes. Agency accounts create independent client workspaces, each with its own data, members and reports. Access is enforced at the database level.',
  },
  {
    q: 'Can I pay in Indian Rupees?',
    a: 'Yes. Every plan has a separate Indian price in ₹ (not a converted dollar price) and an international price in $. Choose the region that matches where your business is billed. Note that online payment itself is not enabled yet.',
  },
  {
    q: 'What happens to my data if I upgrade or downgrade?',
    a: 'Upgrading raises your limits immediately. Downgrading never deletes your data: if you drop below a new plan limit, you keep everything but cannot add more until you are within the limit again.',
  },
];

// The eight catalogue problems the product addresses, in the order shown.
const PROBLEMS = [
  {
    title: 'Product disapprovals and feed errors',
    text: 'Missing GTINs, broken images, wrong categories — the Feed Doctor finds them, explains the rule behind each finding, and tracks which issues are fixed.',
  },
  {
    title: 'Weak or inconsistent titles and descriptions',
    text: 'The AI Repair Lab proposes improved titles and descriptions from your own product data. You review every suggestion in the Sandbox before anything changes.',
  },
  {
    title: 'Repeated manual catalogue corrections',
    text: 'Bulk AI suggestions, batched generation and bulk cost imports let you fix hundreds of products in one reviewed pass instead of editing row by row.',
  },
  {
    title: 'Unknown contribution margins',
    text: 'Profit Intelligence calculates what each product actually contributes after variable costs — clearly labelled as calculated values, with every formula explained.',
  },
  {
    title: 'Advertised products losing money',
    text: 'The Ads Simulator shows break-even CPA and break-even ROAS per product before you spend, and demonstrates what happens after an ad cost per order.',
  },
  {
    title: 'Difficulty prioritizing improvements',
    text: 'The Opportunity Centre scans your catalogue and ranks fixes by impact, severity, effort and confidence — with stated reasons, not a mystery score.',
  },
  {
    title: 'Selling internationally in several currencies',
    text: 'Workspaces report in INR, USD, EUR, GBP, JPY or CNY with correct symbols and precision. Amounts are never silently converted between currencies.',
  },
  {
    title: 'Managing several stores at once',
    text: 'Organizations hold multiple client workspaces with roles, permissions and per-workspace reporting, all isolated at the database level.',
  },
];

const LIMIT_ROWS: { label: string; get: (l: PlanDefinition['limits']) => string }[] = [
  { label: 'Products', get: (l) => l.maxProducts.toLocaleString() },
  { label: 'Workspaces', get: (l) => String(l.maxWorkspaces) },
  { label: 'Imports / month', get: (l) => String(l.maxImportsPerMonth) },
  { label: 'Feed Doctor audits / month', get: (l) => String(l.maxAuditsPerMonth) },
  { label: 'AI suggestions / month', get: (l) => l.maxAiSuggestionsPerMonth.toLocaleString() },
  { label: 'Reports', get: (l) => l.maxReports.toLocaleString() },
  { label: 'Exports / month', get: (l) => l.maxExportsPerMonth.toLocaleString() },
  { label: 'Team members', get: (l) => String(l.maxTeamMembers) },
  { label: 'History window', get: (l) => `${l.historyMonths} month${l.historyMonths > 1 ? 's' : ''}` },
  {
    label: 'Export formats',
    get: (l) => (l.pdfExport ? 'CSV, XLSX, PDF' : l.xlsxExport ? 'CSV, XLSX' : 'CSV'),
  },
];

const PLAN_ORDER: PlanDefinition['id'][] = ['free', 'starter', 'growth', 'agency'];

export default function PricingPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [region, setRegion] = useState<PlanRegion>('international');
  const [openProblem, setOpenProblem] = useState<number | null>(0);

  return (
    <div className="min-h-screen bg-warm-50">
      <PublicHeader />
      <main>
        <section className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-6 sm:py-20">
          <h1 className="text-4xl font-semibold text-warm-950 sm:text-5xl">Pricing</h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-warm-600">
            Start free and upgrade as your catalogue grows. Every plan lists its exact limits —
            no feature is paywalled mid-month or hidden behind a demo.
          </p>
          <div className="mt-8 inline-flex items-center rounded-full border border-warm-200 bg-white p-1">
            {(['international', 'india'] as PlanRegion[]).map((r) => (
              <button
                key={r}
                onClick={() => setRegion(r)}
                aria-pressed={region === r}
                className={`rounded-full px-5 py-2 text-sm font-medium transition-colors ${
                  region === r
                    ? 'bg-aubergine-600 text-white'
                    : 'text-warm-600 hover:text-warm-900'
                }`}
              >
                {r === 'international' ? 'International ($ USD)' : 'India (₹ INR)'}
              </button>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
            {PLAN_ORDER.map((id) => {
              const p = PLANS[id];
              const highlight = id === 'growth';
              return (
                <div
                  key={id}
                  className={`card relative flex flex-col p-8 ${
                    highlight ? 'ring-2 ring-aubergine-600' : ''
                  }`}
                >
                  {highlight && (
                    <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-aubergine-700 px-3 py-1 text-xs font-medium text-white">
                      Most popular
                    </span>
                  )}
                  <h3 className="text-lg font-semibold text-warm-900">{p.name}</h3>
                  <div className="mt-3 flex items-baseline gap-1">
                    <span className="text-4xl font-semibold text-warm-950">
                      {priceLabel(p, region)}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-warm-500">
                    {region === 'india' ? 'Billed in Indian Rupees' : 'Billed in US Dollars'}
                  </p>
                  <p className="mt-3 text-sm text-warm-600">{p.blurb}</p>
                  <p className="mt-4 rounded-lg bg-warm-100 px-3 py-2 text-xs text-warm-700">
                    <strong className="font-medium">Who it&rsquo;s for:</strong> {p.audience}
                  </p>
                  <ul className="mt-6 flex-1 space-y-2.5">
                    {p.features.map((f) => (
                      <li key={f} className="flex gap-2.5 text-sm text-warm-700">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-sage-600" />
                        {f}
                      </li>
                    ))}
                  </ul>
                  <Link
                    to="/signup"
                    className={`mt-8 ${highlight ? 'btn-primary' : 'btn-secondary'}`}
                  >
                    {id === 'free' ? 'Start Free' : id === 'agency' ? 'Choose Agency' : `Choose ${p.name}`}
                  </Link>
                </div>
              );
            })}
          </div>

          <p className="mt-8 flex items-center justify-center gap-1.5 text-center text-xs text-warm-500">
            <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
            Online payment is not enabled yet: paid plans can be selected and their limits apply,
            but no charges can be made until a payment provider is connected.
          </p>

          <div className="mt-12 overflow-x-auto rounded-2xl border border-warm-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-warm-200">
                  <th className="px-5 py-3 font-medium text-warm-500">Limits</th>
                  {PLAN_ORDER.map((id) => (
                    <th key={id} className="px-5 py-3 font-medium text-warm-900">
                      {PLANS[id].name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {LIMIT_ROWS.map((row) => (
                  <tr key={row.label} className="border-b border-warm-100 last:border-0">
                    <td className="px-5 py-3 text-warm-500">{row.label}</td>
                    {PLAN_ORDER.map((id) => (
                      <td key={id} className="px-5 py-3 text-warm-800">
                        {row.get(PLANS[id].limits)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-warm-500">
            Plan limits are configuration and can be adjusted over time without application changes.
          </p>
        </section>

        <section className="border-t border-warm-200 bg-white py-20">
          <div className="mx-auto max-w-4xl px-4 sm:px-6">
            <h2 className="text-center text-3xl font-semibold text-warm-950">
              Problems this product solves
            </h2>
            <p className="mt-3 text-center text-sm text-warm-600">
              Eight catalogue problems e-commerce teams face, and how each plan addresses them.
            </p>
            <div className="mt-10 space-y-3">
              {PROBLEMS.map((p, i) => (
                <div key={p.title} className="card overflow-hidden">
                  <button
                    className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left"
                    onClick={() => setOpenProblem(openProblem === i ? null : i)}
                    aria-expanded={openProblem === i}
                  >
                    <span className="text-sm font-medium text-warm-900">
                      {i + 1}. {p.title}
                    </span>
                    <span
                      className={`shrink-0 text-warm-400 transition-transform duration-200 ${
                        openProblem === i ? 'rotate-45' : ''
                      }`}
                    >
                      +
                    </span>
                  </button>
                  <div
                    className={`grid transition-all duration-200 ${
                      openProblem === i ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <p className="px-6 pb-5 text-sm text-warm-600">{p.text}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-3xl px-4 py-20 sm:px-6">
          <h2 className="text-center text-3xl font-semibold text-warm-950">
            Frequently asked questions
          </h2>
          <div className="mt-10 space-y-3">
            {FAQS.map((f, i) => (
              <div key={f.q} className="card overflow-hidden">
                <button
                  className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left"
                  onClick={() => setOpenFaq(openFaq === i ? null : i)}
                  aria-expanded={openFaq === i}
                >
                  <span className="text-sm font-medium text-warm-900">{f.q}</span>
                  <span
                    className={`shrink-0 text-warm-400 transition-transform duration-200 ${
                      openFaq === i ? 'rotate-45' : ''
                    }`}
                  >
                    +
                  </span>
                </button>
                <div
                  className={`grid transition-all duration-200 ${
                    openFaq === i ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                  }`}
                >
                  <div className="overflow-hidden">
                    <p className="px-6 pb-5 text-sm text-warm-600">{f.a}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-8 flex items-center justify-center gap-1.5 text-xs text-warm-500">
            <CircleCheck className="h-3.5 w-3.5 text-sage-600" />
            We never promise guaranteed Google approval, increased sales or guaranteed profits.
          </p>
        </section>

        <CtaSection />
      </main>
      <PublicFooter />
    </div>
  );
}
