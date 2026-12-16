import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { Organization, Profile, Workspace } from './types';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  organizations: Organization[];
  activeOrganization: Organization | null;
  workspaces: Workspace[];
  activeWorkspace: Workspace | null;
  loading: boolean;
  refreshOrganizations: () => Promise<void>;
  setActiveOrganization: (org: Organization) => void;
  setActiveWorkspace: (ws: Workspace) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const ACTIVE_ORG_KEY = 'active_org_id';
const ACTIVE_WS_KEY = 'active_workspace_id';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [activeOrganization, setActiveOrg] = useState<Organization | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspace, setActiveWs] = useState<Workspace | null>(null);
  const [loading, setLoading] = useState(true);

  const loadUserData = useCallback(async (userId: string) => {
    const { data: profileData, error: profileError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();
    if (!profileError) setProfile(profileData);
    else setProfile(null);

    const { data: orgData, error: orgError } = await supabase
      .from('organizations')
      .select('*')
      .order('created_at', { ascending: true });
    if (!orgError) setOrganizations(orgData ?? []);
    else setOrganizations([]);

    const storedOrgId = localStorage.getItem(ACTIVE_ORG_KEY);
    const nextOrg =
      (orgData ?? []).find((o) => o.id === storedOrgId) ?? (orgData ?? [])[0] ?? null;
    setActiveOrg(nextOrg);

    if (nextOrg) {
      const { data: wsData, error: wsError } = await supabase
        .from('workspaces')
        .select('*')
        .eq('organization_id', nextOrg.id)
        .order('created_at', { ascending: true });
      if (!wsError) setWorkspaces(wsData ?? []);
      else setWorkspaces([]);

      const storedWsId = localStorage.getItem(ACTIVE_WS_KEY);
      const nextWs =
        (wsData ?? []).find((w) => w.id === storedWsId) ?? (wsData ?? [])[0] ?? null;
      setActiveWs(nextWs);
    } else {
      setWorkspaces([]);
      setActiveWs(null);
    }
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (data.session?.user) {
        loadUserData(data.session.user.id).finally(() => setLoading(false));
      } else {
        setLoading(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      if (nextSession?.user) {
        (async () => {
          await loadUserData(nextSession.user.id);
        })();
      } else {
        setProfile(null);
        setOrganizations([]);
        setActiveOrg(null);
        setWorkspaces([]);
        setActiveWs(null);
      }
    });

    return () => subscription.unsubscribe();
  }, [loadUserData]);

  const refreshOrganizations = useCallback(async () => {
    const { data } = await supabase
      .from('organizations')
      .select('*')
      .order('created_at', { ascending: true });
    setOrganizations(data ?? []);
    if (!activeOrganization && data && data.length > 0) {
      setActiveOrg(data[0]);
      const { data: wsData } = await supabase
        .from('workspaces')
        .select('*')
        .eq('organization_id', data[0].id)
        .order('created_at', { ascending: true });
      setWorkspaces(wsData ?? []);
      setActiveWs((wsData ?? [])[0] ?? null);
    }
  }, [activeOrganization]);

  const setActiveOrganization = useCallback(
    (org: Organization) => {
      setActiveOrg(org);
      localStorage.setItem(ACTIVE_ORG_KEY, org.id);
      // Load workspaces for the newly selected organization
      (async () => {
        const { data } = await supabase
          .from('workspaces')
          .select('*')
          .eq('organization_id', org.id)
          .order('created_at', { ascending: true });
        setWorkspaces(data ?? []);
        setActiveWs((data ?? [])[0] ?? null);
        if (data && data[0]) localStorage.setItem(ACTIVE_WS_KEY, data[0].id);
      })();
    },
    []
  );

  const setActiveWorkspace = useCallback((ws: Workspace) => {
    setActiveWs(ws);
    localStorage.setItem(ACTIVE_WS_KEY, ws.id);
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    localStorage.removeItem(ACTIVE_ORG_KEY);
    localStorage.removeItem(ACTIVE_WS_KEY);
  }, []);

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      organizations,
      activeOrganization,
      workspaces,
      activeWorkspace,
      loading,
      refreshOrganizations,
      setActiveOrganization,
      setActiveWorkspace,
      signOut,
    }),
    [
      session,
      profile,
      organizations,
      activeOrganization,
      workspaces,
      activeWorkspace,
      loading,
      refreshOrganizations,
      setActiveOrganization,
      setActiveWorkspace,
      signOut,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
