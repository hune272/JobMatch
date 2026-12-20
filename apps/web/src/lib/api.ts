import {
  HealthSchema,
  TokenPairSchema,
  type Health,
  type LoginRequest,
  type TokenPair,
} from '@jobmatch/shared';

/** Base of every API route: origin from VITE_API_URL, then the /api/v1 prefix. */
export const API_URL = `${import.meta.env.VITE_API_URL ?? 'http://localhost:3000'}/api/v1`;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Parses a JSON response, turning error statuses into ApiError with the API's message. */
export async function json(res: Response) {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const message = Array.isArray(body?.message) ? body.message.join(', ') : body?.message;
    throw new ApiError(res.status, message ?? `HTTP ${res.status}`);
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
