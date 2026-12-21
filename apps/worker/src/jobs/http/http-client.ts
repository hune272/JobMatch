import { createHash } from 'node:crypto';
import { isAllowed, parseRobots, type RobotsRules } from './robots';

export const DEFAULT_USER_AGENT =
  'JobMatch/0.1 (personal job search; +https://github.com/hune272/JobMatch)';

export interface HttpCache {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSec: number): Promise<void>;
}

/** For tests and for runs without Redis. */
export class MemoryCache implements HttpCache {
  private readonly map = new Map<string, { value: string; until: number }>();
  async get(key: string) {
    const hit = this.map.get(key);
    if (!hit || hit.until < Date.now()) return null;
    return hit.value;
  }
  async set(key: string, value: string, ttlSec: number) {
    this.map.set(key, { value, until: Date.now() + ttlSec * 1000 });
  }
}

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly url: string,
    body: string,
  ) {
    super(`HTTP ${status} pentru ${url}${body ? `: ${body.slice(0, 200)}` : ''}`);
  }
}

export class RobotsDisallowedError extends Error {
  constructor(public readonly url: string) {
    super(`robots.txt nu permite accesul la ${url}`);
  }
}

export interface HttpClientOptions {
  userAgent?: string;
  cache?: HttpCache;
  /** Minimum time between two requests to the same host. */
  minIntervalMs?: number;
  respectRobots?: boolean;
  /** Also check robots.txt for documented public APIs (kind 'api'); off by default. */
  strictRobots?: boolean;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

export interface RequestOptions {
  /** Seconds to keep the response in the cache; 0 = no cache. */
  ttlSec?: number;
  method?: 'GET' | 'POST';
  body?: unknown;
  headers?: Record<string, string>;
  /**
   * 'page' (default): a web page, robots.txt always applies. 'api': an endpoint the provider
   * documents for programmatic use (job board APIs); their API terms apply, and robots.txt only
   * with strictRobots (Remotive and SmartRecruiters disallow their API paths for crawlers while
   * their documentation invites developers to use them).
   */
  kind?: 'page' | 'api';
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The only way connectors reach the network: identifies the app in User-Agent, waits between
 * requests to the same host (at least the robots.txt Crawl-delay), checks robots.txt and caches
 * responses.
 */
export class HttpClient {
  readonly userAgent: string;
  private readonly cache: HttpCache;
  private readonly minIntervalMs: number;
  private readonly respectRobots: boolean;
  private readonly strictRobots: boolean;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;
  private readonly nextSlot = new Map<string, number>();
  private readonly robots = new Map<string, Promise<RobotsRules | null>>();
  /** Requests that actually went to the network (not served from the cache). */
  requests = 0;

  constructor(opts: HttpClientOptions = {}) {
    this.userAgent = opts.userAgent ?? DEFAULT_USER_AGENT;
    this.cache = opts.cache ?? new MemoryCache();
    this.minIntervalMs = opts.minIntervalMs ?? 1000;
    this.respectRobots = opts.respectRobots ?? true;
    this.strictRobots = opts.strictRobots ?? false;
    this.timeoutMs = opts.timeoutMs ?? 30_000;
    this.fetchFn = opts.fetchFn ?? fetch;
  }

  async getJson<T>(url: string, opts: RequestOptions = {}): Promise<T> {
    return JSON.parse(await this.request(url, opts)) as T;
  }

  async postJson<T>(url: string, body: unknown, opts: RequestOptions = {}): Promise<T> {
    return JSON.parse(await this.request(url, { ...opts, method: 'POST', body })) as T;
  }

  async getText(url: string, opts: RequestOptions = {}): Promise<string> {
    return this.request(url, opts);
  }

  private async request(url: string, opts: RequestOptions): Promise<string> {
    const method = opts.method ?? 'GET';
    const body = opts.body === undefined ? undefined : JSON.stringify(opts.body);
    const ttl = opts.ttlSec ?? 0;
    const key = `http:${createHash('sha1')
      .update(`${method} ${url} ${body ?? ''}`)
      .digest('hex')}`;
    if (ttl > 0) {
      const hit = await this.cache.get(key);
      if (hit !== null) return hit;
    }

    const u = new URL(url);
    let delayMs = this.minIntervalMs;
    const checkRobots = this.respectRobots && (opts.kind !== 'api' || this.strictRobots);
    if (checkRobots) {
      const rules = await this.robotsFor(u);
      if (rules && !isAllowed(rules, u.pathname + u.search)) throw new RobotsDisallowedError(url);
      if (rules?.crawlDelaySec) delayMs = Math.max(delayMs, rules.crawlDelaySec * 1000);
    }

    const res = await this.throttled(u.host, delayMs, () =>
      this.fetchFn(url, {
        method,
        body,
        headers: {
          'User-Agent': this.userAgent,
          Accept: 'application/json, text/html;q=0.9, */*;q=0.5',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...opts.headers,
        },
        signal: AbortSignal.timeout(this.timeoutMs),
      }),
    );
    const text = await res.text();
    if (!res.ok) throw new HttpError(res.status, url, text);
    if (ttl > 0) await this.cache.set(key, text, ttl);
    return text;
  }

  private async throttled<T>(host: string, delayMs: number, fn: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const slot = Math.max(now, this.nextSlot.get(host) ?? 0);
    this.nextSlot.set(host, slot + delayMs);
    if (slot > now) await sleep(slot - now);
    this.requests++;
    return fn();
  }

  /** robots.txt per origin, kept for the life of the client (one run). Unreadable → allowed. */
  private robotsFor(u: URL): Promise<RobotsRules | null> {
    let p = this.robots.get(u.origin);
    if (!p) {
      p = (async () => {
        const key = `robots:${u.origin}`;
        let text = await this.cache.get(key);
        if (text === null) {
          try {
            const res = await this.throttled(u.host, this.minIntervalMs, () =>
              this.fetchFn(`${u.origin}/robots.txt`, {
                headers: { 'User-Agent': this.userAgent },
                signal: AbortSignal.timeout(this.timeoutMs),
              }),
            );
            text = res.ok ? await res.text() : '';
          } catch {
            text = '';
          }
          await this.cache.set(key, text, 24 * 3600);
        }
        return text ? parseRobots(text, 'JobMatch') : null;
      })();
      this.robots.set(u.origin, p);
    }
    return p;
  }
}
