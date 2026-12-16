import { Link } from 'react-router-dom';
import { PublicFooter, PublicHeader } from '@/components/PublicLayout';
import { SixEngineGrid, HowItWorksSteps, CtaSection } from '@/components/SharedSections';

export default function HowItWorksPage() {
  return (
    <div className="min-h-screen bg-warm-50">
      <PublicHeader />
      <main>
        <section className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-6 sm:py-24">
          <h1 className="text-4xl font-semibold text-warm-950 sm:text-5xl">How it works</h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-warm-600">
            A guided, six-step workflow that takes your catalogue from raw import to
            decision-ready product intelligence.
          </p>
        </section>
        <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
          <HowItWorksSteps />
        </section>
        <section className="border-y border-warm-200 bg-white py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-center text-3xl font-semibold text-warm-950">
              Six engines behind the workflow
            </h2>
            <SixEngineGrid />
          </div>
        </section>
        <CtaSection />
      </main>
      <PublicFooter />
    </div>
  );
}
