import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

type SessionUser = { id: string; email: string; role: string };

type SessionState = {
  user: SessionUser | null;
  features: Record<string, boolean>;
  loading: boolean;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [features, setFeatures] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const sessionResp = await fetch("/api/auth/get-session", { credentials: "include" });
    if (!sessionResp.ok) {
      setUser(null);
      setFeatures({});
      return;
    }
    const body = (await sessionResp.json()) as { user?: SessionUser };
    if (!body.user) {
      setUser(null);
      setFeatures({});
      return;
    }
    setUser(body.user);
    const featResp = await fetch("/api/me/features", { credentials: "include" });
    if (featResp.ok) {
      const feat = (await featResp.json()) as { features: Record<string, boolean> };
      setFeatures(feat.features ?? {});
    }
  }, []);

  useEffect(() => {
    refresh().finally(() => setLoading(false));
  }, [refresh]);

  const signOut = useCallback(async () => {
    await fetch("/api/auth/sign-out", { method: "POST", credentials: "include" });
    setUser(null);
    setFeatures({});
  }, []);

  const value = useMemo(() => ({ user, features, loading, refresh, signOut }), [user, features, loading, refresh, signOut]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession outside provider");
  return ctx;
}