import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '../services/api.js';
import { useAuth } from './AuthContext.jsx';

const FREE_LIMIT = 5;

const DEFAULT_SECTION = (authenticated) => ({
  authenticated,
  freeLimit: FREE_LIMIT,
  used: 0,
  remaining: authenticated ? null : FREE_LIMIT
});

const UsageCtx = createContext(null);
export const useUsage = () => useContext(UsageCtx);

export function UsageProvider({ children }) {
  const { user, loading: authLoading } = useAuth();
  const [usage, setUsage] = useState({
    authenticated: false,
    freeLimit: FREE_LIMIT,
    ats: DEFAULT_SECTION(false),
    candidates: DEFAULT_SECTION(false)
  });
  const [loadingUsage, setLoadingUsage] = useState(true);

  const refreshUsage = useCallback(async () => {
    setLoadingUsage(true);
    try {
      const r = await api.get('/api/auth/usage');
      if (r.data?.data) {
        setUsage(r.data.data);
      }
    } catch {
      // Fall back cleanly if offline
    } finally {
      setLoadingUsage(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading) {
      refreshUsage();
    }
  }, [authLoading, user, refreshUsage]);

  const syncUsage = useCallback((section, nextSectionUsage) => {
    if (!nextSectionUsage) return;
    setUsage((prev) => ({
      ...prev,
      authenticated: nextSectionUsage.authenticated ?? prev.authenticated,
      [section]: {
        ...prev[section],
        ...nextSectionUsage
      }
    }));
  }, []);

  return (
    <UsageCtx.Provider value={{ usage, loadingUsage, refreshUsage, syncUsage }}>
      {children}
    </UsageCtx.Provider>
  );
}
