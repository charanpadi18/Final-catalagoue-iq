import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Package,
  ShieldCheck,
  Sparkles,
  FlaskConical,
  PieChart,
  Target,
  Calculator,
  FileText,
  Building2,
  Users,
  CreditCard,
  Settings,
  LifeBuoy,
  ChevronsUpDown,
  Check,
  Plus,
  LogOut,
  Bell,
  Search,
  Construction,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { supabase } from '@/lib/supabase';
import type { Workspace } from '@/lib/types';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  group: 'Main' | 'Workspace' | 'Account';
  soon?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/app', label: 'Dashboard', icon: LayoutDashboard, group: 'Main' },
  { to: '/app/catalogue', label: 'Product Catalogue', icon: Package, group: 'Main' },
  { to: '/app/feed-doctor', label: 'Feed Doctor', icon: ShieldCheck, group: 'Main' },
  { to: '/app/ai-repair', label: 'AI Repair Lab', icon: Sparkles, group: 'Main' },
  { to: '/app/sandbox', label: 'Sandbox', icon: FlaskConical, group: 'Main' },
  { to: '/app/profit', label: 'Profit Intelligence', icon: PieChart, group: 'Main' },
  { to: '/app/opportunities', label: 'Opportunity Centre', icon: Target, group: 'Main' },
  { to: '/app/simulator', label: 'Ads Simulator', icon: Calculator, group: 'Main' },
  { to: '/app/reports', label: 'Reports & History', icon: FileText, group: 'Main' },
  { to: '/app/workspaces', label: 'Client Workspaces', icon: Building2, group: 'Workspace' },
  { to: '/app/team', label: 'Team Management', icon: Users, group: 'Workspace', soon: true },
  { to: '/app/billing', label: 'Subscription & Billing', icon: CreditCard, group: 'Account' },
  { to: '/app/settings', label: 'Settings', icon: Settings, group: 'Account' },
  { to: '/app/help', label: 'Help & Support', icon: LifeBuoy, group: 'Account', soon: true },
];

const GROUP_LABELS: Record<string, string> = {
  Main: 'Main',
  Workspace: 'Workspace',
  Account: 'Account',
};

function WorkspaceSwitcher() {
  const { organizations, activeOrganization, workspaces, activeWorkspace, setActiveWorkspace } =
    useAuth();
  const [open, setOpen] = useState(false);

  async function handleSwitch(ws: Workspace) {
    setActiveWorkspace(ws);
    setOpen(false);
  }

  async function handleCreateWorkspace() {
    if (!activeOrganization) return;
    const name = window.prompt('Name the new client workspace:');
    if (!name?.trim()) return;
    const { data, error } = await supabase
      .from('workspaces')
      .insert({ organization_id: activeOrganization.id, name: name.trim() })
      .select()
      .single();
    if (!error && data) {
      await supabase
        .from('workspace_members')
        .insert({ workspace_id: data.id, role: 'org_owner' });
      handleSwitch(data);
    }
  }

  return (
    <div className="relative px-3">
      <button
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-warm-200 bg-white px-3 py-2.5 text-left transition-colors hover:bg-warm-50"
        aria-expanded={open}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-aubergine-100 text-xs font-semibold text-aubergine-800">
            {(activeWorkspace?.name ?? activeOrganization?.name ?? '?').slice(0, 2).toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-warm-900">
              {activeWorkspace?.name ?? 'No workspace'}
            </span>
            <span className="block truncate text-xs text-warm-500">
              {activeOrganization?.name ?? ''}
            </span>
          </span>
        </span>
        <ChevronsUpDown className="h-4 w-4 shrink-0 text-warm-400" />
      </button>

      {open && (
        <div className="absolute left-3 right-3 z-20 mt-2 rounded-xl border border-warm-200 bg-white p-2 shadow-raised">
          <p className="px-2 pb-1 pt-1 text-xs font-medium text-warm-500">Workspaces</p>
          {workspaces.map((ws) => (
            <button
              key={ws.id}
              onClick={() => handleSwitch(ws)}
              className="flex w-full items-center justify-between rounded-lg px-2 py-2 text-sm text-warm-800 hover:bg-warm-100"
            >
              <span className="flex items-center gap-2 truncate">
                {ws.name}
                {ws.is_demo && (
                  <span className="badge bg-amber-100 text-amber-800">Demo</span>
                )}
              </span>
              {activeWorkspace?.id === ws.id && <Check className="h-4 w-4 text-aubergine-700" />}
            </button>
          ))}
          <div className="my-1 border-t border-warm-200" />
          {activeOrganization?.account_type === 'agency' && (
            <button
              onClick={handleCreateWorkspace}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium text-aubergine-700 hover:bg-aubergine-50"
            >
              <Plus className="h-4 w-4" /> New client workspace
            </button>
          )}
          <p className="px-2 py-1.5 text-xs text-warm-500">
            {organizations.length} organization{organizations.length === 1 ? '' : 's'}
          </p>
        </div>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { activeWorkspace, profile, signOut } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
    setUserMenuOpen(false);
  }, [location.pathname]);

  const groups: NavItem['group'][] = ['Main', 'Workspace', 'Account'];

  return (
    <div className="flex min-h-screen bg-warm-50">
      {/* Sidebar - desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-warm-200 bg-white lg:flex">
        <div className="flex h-16 items-center px-4">
          <Link to="/app" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-aubergine-700 text-sm font-bold text-white">
              C
            </span>
            <span className="text-base font-semibold tracking-tight text-warm-900">
              CatalogueIQ
            </span>
          </Link>
        </div>

        <div className="pb-3 pt-2">
          <WorkspaceSwitcher />
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto px-3 pb-4">
          {groups.map((group) => (
            <div key={group}>
              <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-warm-400">
                {GROUP_LABELS[group]}
              </p>
              <div className="space-y-0.5">
                {NAV_ITEMS.filter((i) => i.group === group).map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/app'}
                    className={({ isActive }) =>
                      `flex items-center justify-between rounded-lg px-2.5 py-2 text-sm transition-colors ${
                        isActive
                          ? 'bg-aubergine-50 font-medium text-aubergine-800'
                          : 'text-warm-700 hover:bg-warm-100'
                      }`
                    }
                  >
                    <span className="flex items-center gap-2.5">
                      <item.icon className="h-4 w-4" strokeWidth={1.8} />
                      {item.label}
                    </span>
                    {item.soon && (
                      <span className="badge bg-warm-100 text-[10px] text-warm-500">Soon</span>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="relative border-t border-warm-200 p-3">
          <button
            onClick={() => setUserMenuOpen(!userMenuOpen)}
            className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left hover:bg-warm-100"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-aubergine-100 text-sm font-semibold text-aubergine-800">
              {(profile?.email ?? '?')[0].toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-warm-900">
                {profile?.full_name || profile?.email || 'Account'}
              </span>
            </span>
          </button>
          {userMenuOpen && (
            <div className="absolute bottom-16 left-3 right-3 z-20 rounded-xl border border-warm-200 bg-white p-2 shadow-raised">
              <Link
                to="/app/settings"
                className="block rounded-lg px-2 py-2 text-sm text-warm-800 hover:bg-warm-100"
              >
                Settings
              </Link>
              <button
                onClick={signOut}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-coral-700 hover:bg-coral-50"
              >
                <LogOut className="h-4 w-4" /> Log out
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile top bar */}
      <div className="fixed inset-x-0 top-0 z-30 flex h-14 items-center justify-between border-b border-warm-200 bg-white px-4 lg:hidden">
        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label="Toggle navigation"
          className="rounded-lg p-2 text-warm-700 hover:bg-warm-100"
        >
          <ChevronsUpDown className="h-5 w-5" />
        </button>
        <span className="text-sm font-semibold text-warm-900">CatalogueIQ</span>
        <button className="rounded-lg p-2 text-warm-700 hover:bg-warm-100" aria-label="Notifications">
          <Bell className="h-5 w-5" />
        </button>
      </div>

      {/* Mobile sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-warm-950/40" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 overflow-y-auto bg-white p-3 shadow-raised">
            <WorkspaceSwitcher />
            <nav className="mt-4 space-y-3 pb-6">
              {groups.map((group) => (
                <div key={group}>
                  <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-warm-400">
                    {GROUP_LABELS[group]}
                  </p>
                  {NAV_ITEMS.filter((i) => i.group === group).map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/app'}
                      className={({ isActive }) =>
                        `flex items-center justify-between rounded-lg px-2.5 py-2 text-sm ${
                          isActive
                            ? 'bg-aubergine-50 font-medium text-aubergine-800'
                            : 'text-warm-700 hover:bg-warm-100'
                        }`
                      }
                    >
                      <span className="flex items-center gap-2.5">
                        <item.icon className="h-4 w-4" />
                        {item.label}
                      </span>
                      {item.soon && (
                        <span className="badge bg-warm-100 text-[10px] text-warm-500">Soon</span>
                      )}
                    </NavLink>
                  ))}
                </div>
              ))}
              <button
                onClick={signOut}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-coral-700 hover:bg-coral-50"
              >
                <LogOut className="h-4 w-4" /> Log out
              </button>
            </nav>
          </aside>
        </div>
      )}

      {/* Main content */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <main className="flex-1 px-4 pb-16 pt-20 sm:px-6 lg:pt-8">{children}</main>
      </div>
    </div>
  );
}

export function ComingSoonScreen({ title }: { title: string }) {
  return (
    <div className="mx-auto max-w-2xl">
      <div className="card flex flex-col items-center p-12 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100">
          <Construction className="h-7 w-7 text-amber-700" />
        </span>
        <h1 className="mt-5 text-xl font-semibold text-warm-950">{title}</h1>
        <p className="mt-2 max-w-md text-sm text-warm-600">
          This screen is part of Phase 2 and later of the build plan. It is navigable now, but
          the underlying engine is not yet implemented — rather than show you placeholder data,
          we are being upfront that this feature is still awaiting implementation.
        </p>
        <Link to="/app" className="btn-secondary mt-6">
          Back to Dashboard
        </Link>
      </div>
    </div>
  );
}
