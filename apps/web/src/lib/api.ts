import {
  HealthSchema,
  MeSchema,
  TokenPairSchema,
  type Health,
  type LoginRequest,
  type Me,
  type TokenPair,
} from '@jobmatch/shared';

export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function json(res: Response) {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, body?.message ?? `HTTP ${res.status}`);
  }
  return res.json();
}

const post = (path: string, body: unknown) =>
  fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

export async function fetchHealth(): Promise<Health> {
  return HealthSchema.parse(await json(await fetch(`${API_URL}/health`)));
}

export async function login(body: LoginRequest): Promise<TokenPair> {
  return TokenPairSchema.parse(await json(await post('/auth/login', body)));
}

export async function refresh(refreshToken: string): Promise<TokenPair> {
  return TokenPairSchema.parse(await json(await post('/auth/refresh', { refreshToken })));
}

export async function fetchMe(accessToken: string): Promise<Me> {
  const res = await fetch(`${API_URL}/me`, { headers: { Authorization: `Bearer ${accessToken}` } });
  return MeSchema.parse(await json(res));
}
