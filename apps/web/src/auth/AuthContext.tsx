import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { LoginRequest, Me, TokenPair } from '@jobmatch/shared';
import { ApiError, fetchMe, login as apiLogin, refresh as apiRefresh } from '@/lib/api';

const STORAGE_KEY = 'jobmatch.auth';

interface AuthState {
  tokens: TokenPair | null;
  isAuthenticated: boolean;
  login: (body: LoginRequest) => Promise<void>;
  logout: () => void;
  /** GET /me, refreshing the access token once if it has expired. */
  getMe: () => Promise<Me>;
}

const AuthContext = createContext<AuthState | null>(null);

function readStored(): TokenPair | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as TokenPair) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [tokens, setTokensState] = useState<TokenPair | null>(readStored);

  const setTokens = useCallback((next: TokenPair | null) => {
    if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else localStorage.removeItem(STORAGE_KEY);
    setTokensState(next);
  }, []);

  const login = useCallback(
    async (body: LoginRequest) => setTokens(await apiLogin(body)),
    [setTokens],
  );
  const logout = useCallback(() => setTokens(null), [setTokens]);

  const getMe = useCallback(async () => {
    if (!tokens) throw new ApiError(401, 'Neautentificat');
    try {
      return await fetchMe(tokens.accessToken);
    } catch (err) {
      if (!(err instanceof ApiError) || err.status !== 401) throw err;
      try {
        const next = await apiRefresh(tokens.refreshToken);
        setTokens(next);
        return await fetchMe(next.accessToken);
      } catch (refreshErr) {
        setTokens(null);
        throw refreshErr;
      }
    }
  }, [tokens, setTokens]);

  const value = useMemo(
    () => ({ tokens, isAuthenticated: tokens !== null, login, logout, getMe }),
    [tokens, login, logout, getMe],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
