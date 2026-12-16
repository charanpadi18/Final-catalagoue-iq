import { Link } from 'react-router-dom';
import { CircleAlert, CircleCheck } from 'lucide-react';
import { PublicFooter, PublicHeader } from '@/components/PublicLayout';

export function PrivacyPage() {
  return (
    <div className="min-h-screen bg-warm-50">
      <PublicHeader />
      <main className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <h1 className="text-3xl font-semibold text-warm-950">Privacy Policy</h1>
        <p className="mt-2 text-sm text-warm-500">Last updated: December 2026</p>
        <div className="mt-8 space-y-6 text-sm text-warm-700">
          <section>
            <h2 className="text-lg font-semibold text-warm-900">What we store</h2>
            <p className="mt-2">
              When you register, we store your email address and the business information you
              provide during onboarding (business name, website, country, currency, product
              category, catalogue size). If you upload product catalogues, we store the uploaded
              files and the product data derived from them, together with audit results,
              suggestions, cost data and reports you generate.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-warm-900">How your data is protected</h2>
            <p className="mt-2">
              Your data is isolated at the database level: users can only access records that
              belong to their own organization and its workspaces. Uploaded files are private.
              Secret keys used by the platform are stored server-side only and are never exposed
              to your browser.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-warm-900">AI processing</h2>
            <p className="mt-2">
              If you enable AI-assisted features, selected product fields (such as titles and
              descriptions) are sent to our AI provider to generate suggestions. Suggestions are
              proposals only and are never applied without your approval. AI processing can be
              left unconfigured, in which case no product data is sent anywhere.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-warm-900">Your rights</h2>
            <p className="mt-2">
              You can update your business information in Settings at any time, and you can
              request deletion of your account and associated data. We retain audit history for
              traceability until deletion is requested.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-warm-900">Contact</h2>
            <p className="mt-2">
              For privacy questions, contact us through the Help &amp; Support section inside the
              application.
            </p>
          </section>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}

export function TermsPage() {
  return (
    <div className="min-h-screen bg-warm-50">
      <PublicHeader />
      <main className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <h1 className="text-3xl font-semibold text-warm-950">Terms of Service</h1>
        <p className="mt-2 text-sm text-warm-500">Last updated: December 2026</p>
        <div className="mt-8 space-y-6 text-sm text-warm-700">
          <section>
            <h2 className="text-lg font-semibold text-warm-900">The service</h2>
            <p className="mt-2">
              CatalogueIQ is a product intelligence platform for e-commerce catalogues. It
              audits product feeds, prepares reviewable AI-assisted corrections, calculates
              product-level contribution economics, prioritises opportunities and simulates
              advertising scenarios.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-warm-900">No guarantees</h2>
            <p className="mt-2 flex gap-2">
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <span>
                The service does not guarantee Google Merchant Center approval, increased sales,
                or profits. Audit results, opportunity lists and simulator outputs are decision
                aids based on the data and assumptions you supply, not predictions.
              </span>
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-warm-900">Your responsibilities</h2>
            <p className="mt-2">
              You are responsible for the accuracy of the data you upload, for the cost
              assumptions you enter, and for reviewing AI suggestions before approving them. You
              must not upload catalogues you have no right to process.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-warm-900">Accounts and workspaces</h2>
            <p className="mt-2">
              You are responsible for the activity in your organization and its workspaces,
              including the teammates you invite. Agency customers are responsible for managing
              client access.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-warm-900">Billing</h2>
            <p className="mt-2 flex gap-2">
              <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-sage-600" />
              <span>
                Paid plans are presented for information only until subscription billing is
                formally enabled. No payment will be taken before then.
              </span>
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-warm-900">Termination</h2>
            <p className="mt-2">
              You can stop using the service and request deletion of your data at any time.
            </p>
          </section>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
