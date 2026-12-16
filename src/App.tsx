import { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from '@/lib/auth-context';
import { supabase } from '@/lib/supabase';
import { CURRENCIES, SUPPORTED_CURRENCIES, normalizeCurrency, type CurrencyCode } from '@/lib/currency';
import { AppShell, ComingSoonScreen } from '@/components/AppShell';
import HomePage from '@/pages/HomePage';
import FeaturesPage from '@/pages/FeaturesPage';
import HowItWorksPage from '@/pages/HowItWorksPage';
import { SolutionsBrandsPage, SolutionsAgenciesPage } from '@/pages/SolutionsPages';
import PricingPage from '@/pages/PricingPage';
import { PrivacyPage, TermsPage } from '@/pages/LegalPages';
import SignUpPage from '@/pages/SignUpPage';
import LoginPage from '@/pages/LoginPage';
import ResetPasswordPage from '@/pages/ResetPasswordPage';
import UpdatePasswordPage from '@/pages/UpdatePasswordPage';
import OnboardingPage from '@/pages/OnboardingPage';
import DashboardPage from '@/pages/DashboardPage';
import DemoPage from '@/pages/DemoPage';
import CataloguePage from '@/pages/CataloguePage';
import FeedDoctorPage from '@/pages/FeedDoctorPage';
import AiRepairPage from '@/pages/AiRepairPage';
import SandboxPage from '@/pages/SandboxPage';
import ProfitPage from '@/pages/ProfitPage';
import OpportunitiesPage from '@/pages/OpportunitiesPage';
import SimulatorPage from '@/pages/SimulatorPage';
import ReportsPage from '@/pages/ReportsPage';
import BillingPage from '@/pages/BillingPage';

function FullPageLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-warm-50">
      <Loader2 className="h-8 w-8 animate-spin text-aubergine-600" />
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { session, loading } = useAuth();
  const location = useLocation();

  if (loading) return <FullPageLoader />;
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}

function RedirectIfAuthed({ children }: { children: React.ReactNode }) {
  const { session, loading, organizations } = useAuth();
  if (loading) return <FullPageLoader />;
  if (session) {
    if (organizations.length === 0) return <Navigate to="/onboarding" replace />;
    return <Navigate to="/app" replace />;
  }
  return <>{children}</>;
}

function AppRoutes() {
  const { activeWorkspace } = useAuth();

  return (
    <Routes>
      {/* Public website */}
      <Route path="/" element={<HomePage />} />
      <Route path="/features" element={<FeaturesPage />} />
      <Route path="/how-it-works" element={<HowItWorksPage />} />
      <Route path="/solutions/brands" element={<SolutionsBrandsPage />} />
      <Route path="/solutions/agencies" element={<SolutionsAgenciesPage />} />
      <Route path="/pricing" element={<PricingPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/terms" element={<TermsPage />} />
      <Route path="/demo" element={<DemoPage />} />

      {/* Auth */}
      <Route path="/signup" element={<RedirectIfAuthed><SignUpPage /></RedirectIfAuthed>} />
      <Route path="/login" element={<RedirectIfAuthed><LoginPage /></RedirectIfAuthed>} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/update-password" element={<UpdatePasswordPage />} />

      {/* App (protected) */}
      <Route
        path="/onboarding"
        element={
          <RequireAuth>
            <OnboardingPage />
          </RequireAuth>
        }
      />
      <Route
        path="/app"
        element={
          <RequireAuth>
            <AppShell>
              <DashboardPage />
            </AppShell>
          </RequireAuth>
        }
      />
      <Route
        path="/app/catalogue"
        element={
          <RequireAuth>
            <AppShell>
              <CataloguePage />
            </AppShell>
          </RequireAuth>
        }
      />
      <Route
        path="/app/feed-doctor"
        element={
          <RequireAuth>
            <AppShell>
              <FeedDoctorPage />
            </AppShell>
          </RequireAuth>
        }
      />
      <Route
        path="/app/ai-repair"
        element={
          <RequireAuth>
            <AppShell>
              <AiRepairPage />
            </AppShell>
          </RequireAuth>
        }
      />
      <Route
        path="/app/sandbox"
        element={
          <RequireAuth>
            <AppShell>
              <SandboxPage />
            </AppShell>
          </RequireAuth>
        }
      />
      <Route
        path="/app/profit"
        element={
          <RequireAuth>
            <AppShell>
              <ProfitPage />
            </AppShell>
          </RequireAuth>
        }
      />
      <Route
        path="/app/opportunities"
        element={
          <RequireAuth>
            <AppShell>
              <OpportunitiesPage />
            </AppShell>
          </RequireAuth>
        }
      />
      <Route
        path="/app/simulator"
        element={
          <RequireAuth>
            <AppShell>
              <SimulatorPage />
            </AppShell>
          </RequireAuth>
        }
      />
      <Route
        path="/app/reports"
        element={
          <RequireAuth>
            <AppShell>
              <ReportsPage />
            </AppShell>
          </RequireAuth>
        }
      />
      <Route
        path="/app/billing"
        element={
          <RequireAuth>
            <AppShell>
              <BillingPage />
            </AppShell>
          </RequireAuth>
        }
      />
      {[ 
        { path: 'team', title: 'Team Management' },
        { path: 'help', title: 'Help & Support' },
      ].map((r) => (
        <Route
          key={r.path}
          path={`/app/${r.path}`}
          element={
            <RequireAuth>
              <AppShell>
                <ComingSoonScreen title={r.title} />
              </AppShell>
            </RequireAuth>
          }
        />
      ))}
      <Route
        path="/app/workspaces"
        element={
          <RequireAuth>
            <AppShell>
              <WorkspacesPage />
            </AppShell>
          </RequireAuth>
        }
      />
      <Route
        path="/app/settings"
        element={
          <RequireAuth>
            <AppShell>
              <SettingsPage />
            </AppShell>
          </RequireAuth>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function WorkspacesPage() {
  const { activeOrganization, workspaces, activeWorkspace, setActiveWorkspace, organizations } =
    useAuth();

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-2xl font-semibold text-warm-950">Client Workspaces</h1>
      <p className="mt-1 text-sm text-warm-500">
        {activeOrganization?.account_type === 'agency'
          ? 'Each client gets an isolated workspace with its own data.'
          : 'Workspaces keep different parts of your catalogue data separate. Agency accounts can create one workspace per client.'}
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {workspaces.map((ws) => (
          <button
            key={ws.id}
            onClick={() => setActiveWorkspace(ws)}
            className={`card p-5 text-left transition-shadow hover:shadow-raised ${
              activeWorkspace?.id === ws.id ? 'ring-2 ring-aubergine-600' : ''
            }`}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-medium text-warm-900">{ws.name}</h2>
              {ws.is_demo && <span className="badge bg-amber-100 text-amber-800">Demo</span>}
            </div>
            <p className="mt-1 text-xs text-warm-500">
              Created {new Date(ws.created_at).toLocaleDateString()}
            </p>
            {activeWorkspace?.id === ws.id && (
              <p className="mt-3 text-xs font-medium text-aubergine-700">Active workspace</p>
            )}
          </button>
        ))}
        {workspaces.length === 0 && (
          <p className="text-sm text-warm-500">No workspaces yet.</p>
        )}
      </div>

      {organizations.length > 1 && (
        <p className="mt-6 text-xs text-warm-500">
          You belong to {organizations.length} organizations. Use the workspace switcher to move
          between them.
        </p>
      )}
    </div>
  );
}

function SettingsPage() {
  const { profile, activeOrganization } = useAuth();
  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [currency, setCurrency] = useState<CurrencyCode | ''>(
    normalizeCurrency(activeOrganization?.currency ?? null) ?? ''
  );
  const [currencySaved, setCurrencySaved] = useState(false);
  const [currencyError, setCurrencyError] = useState<string | null>(null);
  const [savingCurrency, setSavingCurrency] = useState(false);

  async function saveCurrency() {
    if (!activeOrganization || !currency) return;
    setSavingCurrency(true);
    setCurrencyError(null);
    setCurrencySaved(false);
    const res = await supabase
      .from('organizations')
      .update({ currency })
      .eq('id', activeOrganization.id);
    setSavingCurrency(false);
    if (res.error) {
      setCurrencyError(
        'Could not save the reporting currency. Only organization editors can change it.'
      );
    } else {
      setCurrencySaved(true);
    }
  }

  async function saveProfile() {
    setSaving(true);
    setSaved(false);
    await supabase
      .from('profiles')
      .update({ full_name: fullName })
      .eq('id', profile!.id);
    setSaving(false);
    setSaved(true);
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold text-warm-950">Settings</h1>

      <div className="card mt-6 p-6">
        <h2 className="font-semibold text-warm-900">Your profile</h2>
        <div className="mt-4 space-y-4">
          <div>
            <label htmlFor="fullname" className="label">Full name</label>
            <input
              id="fullname"
              className="input"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your name"
            />
          </div>
          <div>
            <label className="label">Email</label>
            <input className="input bg-warm-100" value={profile?.email ?? ''} disabled />
          </div>
          <button onClick={saveProfile} className="btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
          {saved && <p className="text-sm text-sage-700">Profile saved.</p>}
        </div>
      </div>

      <div className="card mt-6 p-6">
        <h2 className="font-semibold text-warm-900">Financial reporting currency</h2>
        <p className="mt-2 text-sm text-warm-600">
          All profit, ad-spend and revenue figures for this organization are displayed in this
          currency, with the correct symbol and decimal precision. Amounts are never converted
          automatically between currencies.
        </p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="reporting-currency" className="label">Currency</label>
            <select
              id="reporting-currency"
              className="input"
              value={currency}
              onChange={(e) => {
                setCurrency(e.target.value as CurrencyCode | '');
                setCurrencySaved(false);
              }}
            >
              <option value="">Choose a currency…</option>
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {CURRENCIES[c].symbol} {c} — {CURRENCIES[c].label}
                </option>
              ))}
            </select>
          </div>
          <button
            className="btn-primary"
            onClick={saveCurrency}
            disabled={savingCurrency || !currency}
          >
            {savingCurrency ? 'Saving…' : 'Save currency'}
          </button>
        </div>
        {currencySaved && (
          <p className="mt-3 text-sm text-sage-700">Reporting currency saved.</p>
        )}
        {currencyError && (
          <p className="mt-3 text-sm text-coral-700">{currencyError}</p>
        )}
      </div>

      <div className="card mt-6 p-6">
        <h2 className="font-semibold text-warm-900">Business information</h2>
        <p className="mt-2 text-sm text-warm-600">
          {activeOrganization
            ? `${activeOrganization.name} — ${activeOrganization.account_type}. Website, country, currency and catalogue details from onboarding are stored here. Editing them will be added alongside team management in a later phase.`
            : 'No organization selected.'}
        </p>
      </div>
    </div>
  );
}

export default App;

export function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}
