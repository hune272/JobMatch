import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { MeSchema, type LoginRequest, type Me, type TokenPair } from '@jobmatch/shared';
import { API_URL, ApiError, json, login as apiLogin, refresh as apiRefresh } from '@/lib/api';

const STORAGE_KEY = 'jobmatch.auth';

export type AuthFetch = (path: string, init?: RequestInit) => Promise<Response>;

interface AuthState {
  tokens: TokenPair | null;
  isAuthenticated: boolean;
  login: (body: LoginRequest) => Promise<void>;
  logout: () => void;
  /** fetch() to the API with the access token; on 401 refreshes once and retries. */
  authFetch: AuthFetch;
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
  const tokensRef = useRef(tokens);
  const refreshing = useRef<Promise<TokenPair> | null>(null);

  const setTokens = useCallback((next: TokenPair | null) => {
    if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else localStorage.removeItem(STORAGE_KEY);
    tokensRef.current = next;
    setTokensState(next);
  }, []);

  const login = useCallback(
    async (body: LoginRequest) => setTokens(await apiLogin(body)),
    [setTokens],
  );
  const logout = useCallback(() => setTokens(null), [setTokens]);

  const authFetch = useCallback<AuthFetch>(
    async (path, init = {}) => {
      const send = (access: string) =>
        fetch(`${API_URL}${path}`, {
          ...init,
          headers: { ...init.headers, Authorization: `Bearer ${access}` },
        });
      const current = tokensRef.current;
      if (!current) throw new ApiError(401, 'Neautentificat');
      const res = await send(current.accessToken);
      if (res.status !== 401) return res;
      try {
        // Several requests may hit 401 together: refresh only once.
        refreshing.current ??= apiRefresh(current.refreshToken).finally(() => {
          refreshing.current = null;
        });
        const next = await refreshing.current;
        setTokens(next);
        return await send(next.accessToken);
      } catch (err) {
        setTokens(null);
        throw err;
      }
    },
    [setTokens],
  );

  const getMe = useCallback(
    async () => MeSchema.parse(await json(await authFetch('/me'))),
    [authFetch],
  );

  const value = useMemo(
    () => ({ tokens, isAuthenticated: tokens !== null, login, logout, authFetch, getMe }),
    [tokens, login, logout, authFetch, getMe],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
