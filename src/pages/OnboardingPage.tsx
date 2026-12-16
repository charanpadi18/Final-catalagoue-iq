import { useState, type FormEvent } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { CircleAlert, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { CURRENCIES, SUPPORTED_CURRENCIES, normalizeCurrency, type CurrencyCode } from '@/lib/currency';
import type { AccountType } from '@/lib/types';

const CATALOGUE_SIZES = ['Under 500', '500 – 2,000', '2,000 – 10,000', '10,000 – 20,000', '20,000+'];

const ACCOUNT_TYPES: { value: AccountType; label: string; desc: string }[] = [
  { value: 'brand', label: 'E-commerce brand', desc: 'I run my own online store' },
  { value: 'agency', label: 'E-commerce agency', desc: 'I manage catalogues for clients' },
  { value: 'retailer', label: 'Multi-store retailer', desc: 'I manage several stores' },
];

export default function OnboardingPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [accountType, setAccountType] = useState<AccountType | null>(null);
  const [businessName, setBusinessName] = useState('');
  const [website, setWebsite] = useState('');
  const [country, setCountry] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode | ''>('');
  const [productCategory, setProductCategory] = useState('');
  const [catalogueSize, setCatalogueSize] = useState('');
  const [usesGmc, setUsesGmc] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function createOrganization(finalType: AccountType) {
    setError(null);
    if (!businessName.trim()) {
      setError('Please enter a business name.');
      setStep(2);
      return;
    }
    setLoading(true);
    const user = (await supabase.auth.getUser()).data.user;
    if (!user) {
      setError('Your session expired. Please log in again.');
      setLoading(false);
      return;
    }

    const { data: org, error: orgError } = await supabase
      .from('organizations')
      .insert({
        name: businessName.trim(),
        account_type: finalType,
        owner_id: user.id,
        website: website.trim() || null,
        country: country.trim() || null,
        currency: currency ? normalizeCurrency(currency) : null,
        product_category: productCategory.trim() || null,
        catalogue_size: catalogueSize || null,
        uses_google_merchant_center: usesGmc,
        onboarding_completed: true,
      })
      .select()
      .single();

    if (orgError || !org) {
      setError(orgError?.message ?? 'Could not create your workspace. Please try again.');
      setLoading(false);
      return;
    }

    const ownerRow = await supabase
      .from('organization_members')
      .insert({ organization_id: org.id, user_id: user.id, role: 'org_owner' })
      .select()
      .single();

    if (ownerRow.error) {
      setError('Your organization was created but membership setup failed. Contact support.');
      setLoading(false);
      return;
    }

    const { data: ws, error: wsError } = await supabase
      .from('workspaces')
      .insert({ organization_id: org.id, name: `${org.name} — Main` })
      .select()
      .single();

    if (wsError || !ws) {
      setError('Organization created but the first workspace could not be created. Contact support.');
      setLoading(false);
      return;
    }

    await supabase
      .from('workspace_members')
      .insert({ workspace_id: ws.id, user_id: user.id, role: 'org_owner' });

    localStorage.setItem('active_org_id', org.id);
    localStorage.setItem('active_workspace_id', ws.id);
    navigate('/app');
  }

  function canAdvanceFromStep2() {
    return businessName.trim().length > 0;
  }

  const totalSteps = 4;

  return (
    <div className="flex min-h-screen flex-col bg-warm-50 px-4 py-10">
      <div className="mx-auto w-full max-w-xl">
        <div className="mb-8 text-center">
          <Link to="/" className="text-lg font-semibold tracking-tight text-warm-900">
            CatalogueIQ
          </Link>
          <div className="mx-auto mt-6 h-1.5 max-w-xs overflow-hidden rounded-full bg-warm-200">
            <div
              className="h-full rounded-full bg-aubergine-600 transition-all duration-300"
              style={{ width: `${(step / totalSteps) * 100}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-warm-500">
            Step {step} of {totalSteps}
          </p>
        </div>

        <div className="card animate-fade-in p-8">
          {error && (
            <div className="mb-5 flex items-start gap-2 rounded-xl border border-coral-200 bg-coral-50 px-4 py-3 text-sm text-coral-800">
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          {step === 1 && (
            <div>
              <h1 className="text-xl font-semibold text-warm-950">
                What best describes your business?
              </h1>
              <p className="mt-2 text-sm text-warm-600">
                This shapes how we set up your workspaces.
              </p>
              <div className="mt-6 space-y-3">
                {ACCOUNT_TYPES.map((t) => (
                  <button
                    key={t.value}
                    onClick={() => setAccountType(t.value)}
                    className={`w-full rounded-xl border px-4 py-4 text-left transition-colors ${
                      accountType === t.value
                        ? 'border-aubergine-600 bg-aubergine-50 ring-1 ring-aubergine-600'
                        : 'border-warm-200 bg-white hover:border-warm-300 hover:bg-warm-50'
                    }`}
                  >
                    <span className="block text-sm font-medium text-warm-900">{t.label}</span>
                    <span className="mt-0.5 block text-xs text-warm-500">{t.desc}</span>
                  </button>
                ))}
              </div>
              <button
                className="btn-primary mt-6 w-full"
                disabled={!accountType}
                onClick={() => setStep(2)}
              >
                Continue
              </button>
            </div>
          )}

          {step === 2 && (
            <div>
              <h1 className="text-xl font-semibold text-warm-950">Tell us about your business</h1>
              <div className="mt-6 space-y-4">
                <div>
                  <label htmlFor="bizname" className="label">Business name *</label>
                  <input
                    id="bizname"
                    className="input"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="Acme Outdoors"
                  />
                </div>
                <div>
                  <label htmlFor="website" className="label">Website (optional)</label>
                  <input
                    id="website"
                    type="url"
                    className="input"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    placeholder="https://acme.com"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="country" className="label">Country (optional)</label>
                    <input
                      id="country"
                      className="input"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      placeholder="United States"
                    />
                  </div>
                  <div>
                    <label htmlFor="currency" className="label">Reporting currency</label>
                    <select
                      id="currency"
                      className="input"
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value as CurrencyCode | '')}
                    >
                      <option value="">Choose a currency…</option>
                      {SUPPORTED_CURRENCIES.map((c) => (
                        <option key={c} value={c}>
                          {CURRENCIES[c].symbol} {c} — {CURRENCIES[c].label}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-xs text-warm-500">
                      Used for financial reporting. Amounts are shown in this currency and are
                      never converted automatically.
                    </p>
                  </div>
                </div>
              </div>
              <div className="mt-6 flex gap-3">
                <button className="btn-secondary flex-1" onClick={() => setStep(1)}>
                  Back
                </button>
                <button
                  className="btn-primary flex-1"
                  disabled={!canAdvanceFromStep2()}
                  onClick={() => setStep(3)}
                >
                  Continue
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div>
              <h1 className="text-xl font-semibold text-warm-950">About your catalogue</h1>
              <p className="mt-2 text-sm text-warm-600">
                All optional — you can complete this later in Settings.
              </p>
              <div className="mt-6 space-y-4">
                <div>
                  <label htmlFor="category" className="label">Main product category (optional)</label>
                  <input
                    id="category"
                    className="input"
                    value={productCategory}
                    onChange={(e) => setProductCategory(e.target.value)}
                    placeholder="e.g. Apparel, Electronics, Home & Garden"
                  />
                </div>
                <div>
                  <label className="label">Approximate catalogue size (optional)</label>
                  <div className="flex flex-wrap gap-2">
                    {CATALOGUE_SIZES.map((s) => (
                      <button
                        key={s}
                        onClick={() => setCatalogueSize(catalogueSize === s ? '' : s)}
                        className={`rounded-full border px-4 py-2 text-sm transition-colors ${
                          catalogueSize === s
                            ? 'border-aubergine-600 bg-aubergine-50 text-aubergine-800'
                            : 'border-warm-200 bg-white text-warm-700 hover:bg-warm-50'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="mt-6 flex gap-3">
                <button className="btn-secondary flex-1" onClick={() => setStep(2)}>
                  Back
                </button>
                <button className="btn-primary flex-1" onClick={() => setStep(4)}>
                  Continue
                </button>
              </div>
            </div>
          )}

          {step === 4 && (
            <div>
              <h1 className="text-xl font-semibold text-warm-950">Google Merchant Center</h1>
              <p className="mt-2 text-sm text-warm-600">
                Do you currently use Google Merchant Center or Google Shopping? This helps us
                tailor the Feed Doctor checks.
              </p>
              <div className="mt-6 space-y-3">
                {[
                  { v: true, label: 'Yes, we use Google Merchant Center' },
                  { v: false, label: 'No, not yet' },
                ].map((o) => (
                  <button
                    key={String(o.v)}
                    onClick={() => setUsesGmc(o.v)}
                    className={`w-full rounded-xl border px-4 py-4 text-left text-sm font-medium transition-colors ${
                      usesGmc === o.v
                        ? 'border-aubergine-600 bg-aubergine-50 ring-1 ring-aubergine-600'
                        : 'border-warm-200 bg-white hover:bg-warm-50'
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              <div className="mt-6 flex gap-3">
                <button className="btn-secondary flex-1" onClick={() => setStep(3)} disabled={loading}>
                  Back
                </button>
                <button
                  className="btn-primary flex-1"
                  disabled={loading || usesGmc === null || !accountType}
                  onClick={() => createOrganization(accountType as AccountType)}
                >
                  {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                  {loading ? 'Setting up…' : 'Finish Setup'}
                </button>
              </div>
            </div>
          )}
        </div>

        {step > 1 && (
          <p className="mt-4 text-center">
            <button
              className="text-sm text-warm-500 underline hover:text-warm-700"
              onClick={() => setStep(step + 1 <= 4 ? step : step)}
            >
              Skip optional questions
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
