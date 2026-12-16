import { PublicFooter, PublicHeader } from '@/components/PublicLayout';
import {
  DashboardPreview,
  SixEngineGrid,
  HowItWorksSteps,
  CtaSection,
} from '@/components/SharedSections';

export default function FeaturesPage() {
  return (
    <div className="min-h-screen bg-warm-50">
      <PublicHeader />
      <main>
        <section className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-6 sm:py-24">
          <h1 className="text-4xl font-semibold text-warm-950 sm:text-5xl">
            Everything your product data needs
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-warm-600">
            Six connected engines that take your catalogue from messy to decision-ready.
          </p>
        </section>
        <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
          <SixEngineGrid />
        </section>
        <section className="border-y border-warm-200 bg-white py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-center text-3xl font-semibold text-warm-950">
              The guided workflow
            </h2>
            <HowItWorksSteps />
          </div>
        </section>
        <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <DashboardPreview />
        </section>
        <CtaSection />
      </main>
      <PublicFooter />
    </div>
  );
}
