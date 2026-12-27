import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { authApi, getToken, setToken } from '../lib/api';
import { disconnect } from '../lib/live';
import { disablePush, dropLocalPush, syncPush } from '../lib/push';
import type { Profile } from '../lib/types';

interface AuthCtx {
  /** האם יש משתמש מחובר (טוקן תקף) */
  session: boolean;
  profile: Profile | null;
  loading: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>(null!);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState(Boolean(getToken()));
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async () => {
    if (!getToken()) {
      setProfile(null);
      return;
    }
    const { data, error } = await authApi.me();
    // 401 מנקה את הטוקן (ב-api.ts) ומחזיר למסך ההתחברות
    if (!error) setProfile(data.profile as Profile);
  }, []);

  useEffect(() => {
    loadProfile().finally(() => setLoading(false));
    const onChange = () => {
      const has = Boolean(getToken());
      setSession(has);
      if (has) loadProfile();
      else { setProfile(null); disconnect(); dropLocalPush().catch(() => {}); }
    };
    window.addEventListener('auth-changed', onChange);
    return () => window.removeEventListener('auth-changed', onChange);
  }, [loadProfile]);

  const uid = profile?.id;
  useEffect(() => { if (uid) syncPush(uid).catch(() => {}); }, [uid]);

  const value: AuthCtx = {
    session,
    profile,
    loading,
    refreshProfile: loadProfile,
    signOut: async () => {
      await Promise.race([disablePush().catch(() => {}), new Promise((ok) => setTimeout(ok, 2000))]);
      setToken(null);
      try { localStorage.removeItem('current-apartment'); } catch { /* ignore */ }
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
