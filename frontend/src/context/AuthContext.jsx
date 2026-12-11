import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, setCsrfToken } from "../api/client";

const AuthContext = createContext(null);

/**
 * Holds the logged-in user (or null), app settings from the server and the auth actions.
 * The session itself is an httpOnly cookie managed by the API; this context only mirrors it.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [appInfo, setAppInfo] = useState({ ai_provider: "AI", education_levels: [] });
  const [loading, setLoading] = useState(true);
  // true right after the user clicked "Log out": protected pages then go to /login without ?next=
  const [loggedOut, setLoggedOut] = useState(false);

  const apply = useCallback((data) => {
    setCsrfToken(data.csrf_token);
    setUser(data.user);
    if (data.app) setAppInfo(data.app);
    return data;
  }, []);

  const refresh = useCallback(async () => {
    try {
      return apply(await api.get("/auth/me"));
    } finally {
      setLoading(false);
    }
  }, [apply]);

  useEffect(() => {
    refresh().catch(() => setUser(null));
    const onUnauthorized = () => { setUser(null); refresh().catch(() => {}); };
    window.addEventListener("careerai:unauthorized", onUnauthorized);
    return () => window.removeEventListener("careerai:unauthorized", onUnauthorized);
  }, [refresh]);

  const value = useMemo(() => ({
    user,
    appInfo,
    loading,
    refresh,
    loggedOut,
    login: async (form) => { const data = apply(await api.post("/auth/login", form)); setLoggedOut(false); return data; },
    register: async (form) => { const data = apply(await api.post("/auth/register", form)); setLoggedOut(false); return data; },
    logout: async () => {
      setLoggedOut(true);
      // the assistant conversation stays private on shared computers
      Object.keys(sessionStorage).filter((k) => k.startsWith("careerai.assistant.")).forEach((k) => sessionStorage.removeItem(k));
      return apply(await api.post("/auth/logout"));
    },
  }), [user, appInfo, loading, loggedOut, refresh, apply]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

/** Where a user lands after logging in. */
export const homeFor = (user) => (user && user.is_admin ? "/admin" : "/dashboard");
