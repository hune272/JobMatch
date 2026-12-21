import { HttpClient, MemoryCache, RobotsDisallowedError } from '../src/jobs/http/http-client';
import { htmlToText, pageMainText } from '../src/jobs/http/html';
import { isAllowed, parseRobots } from '../src/jobs/http/robots';
import { slugCandidates } from '../src/jobs/company-detector';

describe('robots.txt', () => {
  const text = `
User-agent: LinkedInBot
Allow: /v1/companies/

User-agent: *
Disallow: /private/
Disallow: /*?search=
Allow: /private/open$
Crawl-delay: 2
`;

  it('uses the * group and longest match', () => {
    const rules = parseRobots(text, 'JobMatch');
    expect(rules.crawlDelaySec).toBe(2);
    expect(isAllowed(rules, '/jobs')).toBe(true);
    expect(isAllowed(rules, '/private/x')).toBe(false);
    expect(isAllowed(rules, '/private/open')).toBe(true);
    expect(isAllowed(rules, '/list?search=dev')).toBe(false);
  });

  it('Disallow: / blocks everything; an empty Disallow blocks nothing', () => {
    expect(isAllowed(parseRobots('User-agent: *\nDisallow: /', 'JobMatch'), '/v1/x')).toBe(false);
    expect(isAllowed(parseRobots('User-agent: *\nDisallow:', 'JobMatch'), '/v1/x')).toBe(true);
  });
});

describe('HttpClient', () => {
  function client(robots: string, opts: { minIntervalMs?: number } = {}) {
    const calls: Array<{ url: string; ua: string | null; at: number }> = [];
    const fetchFn = (async (url: string | URL, init?: RequestInit) => {
      const u = String(url);
      calls.push({ url: u, ua: new Headers(init?.headers).get('User-Agent'), at: Date.now() });
      if (u.endsWith('/robots.txt')) return new Response(robots);
      return new Response('{"ok":true}');
    }) as typeof fetch;
    return { http: new HttpClient({ fetchFn, cache: new MemoryCache(), ...opts }), calls };
  }

  it('identifies the app, caches responses and respects robots.txt', async () => {
    const { http, calls } = client('User-agent: *\nDisallow: /secret');
    expect(await http.getJson('https://ex.test/a', { ttlSec: 60 })).toEqual({ ok: true });
    await http.getJson('https://ex.test/a', { ttlSec: 60 });
    expect(calls.filter((c) => c.url === 'https://ex.test/a')).toHaveLength(1);
    expect(calls[0].ua).toMatch(/^JobMatch\//);
    await expect(http.getJson('https://ex.test/secret/1')).rejects.toBeInstanceOf(
      RobotsDisallowedError,
    );
  });

  it('documented APIs follow their own terms unless strictRobots is on', async () => {
    const robots = 'User-agent: *\nDisallow: /api/';
    const { http } = client(robots);
    await expect(http.getJson('https://ex.test/api/jobs', { kind: 'api' })).resolves.toEqual({
      ok: true,
    });
    await expect(http.getText('https://ex.test/api/jobs')).rejects.toBeInstanceOf(
      RobotsDisallowedError,
    );
    const strict = new HttpClient({
      cache: new MemoryCache(),
      strictRobots: true,
      fetchFn: (async (url: string | URL) =>
        new Response(String(url).endsWith('robots.txt') ? robots : '{}')) as typeof fetch,
    });
    await expect(
      strict.getJson('https://ex.test/api/jobs', { kind: 'api' }),
    ).rejects.toBeInstanceOf(RobotsDisallowedError);
  });

  it('waits between requests to the same host', async () => {
    const { http, calls } = client('', { minIntervalMs: 120 });
    await Promise.all([http.getText('https://ex.test/1'), http.getText('https://ex.test/2')]);
    const pages = calls.filter((c) => !c.url.endsWith('robots.txt'));
    expect(pages[1].at - pages[0].at).toBeGreaterThanOrEqual(100);
  });
});

describe('html', () => {
  it('turns HTML into readable text', () => {
    expect(
      htmlToText('<h2>Role</h2><p>Build &amp; ship</p><ul><li>React</li><li>Node.js</li></ul>'),
    ).toBe('Role\n\nBuild & ship\n\n- React\n- Node.js');
  });

  it('keeps the main part of a page', () => {
    const html =
      '<nav>Menu</nav><main><h1>Junior Dev</h1><p>Text</p></main><footer>Cookies</footer>';
    expect(pageMainText(html)).toBe('Junior Dev\n\nText');
  });
});

describe('company slugs', () => {
  it('builds board token candidates from the name', () => {
    expect(slugCandidates('Bit Defender S.R.L.')).toEqual([
      'bitdefender',
      'bit-defender',
      'BitDefender',
    ]);
    expect(slugCandidates('Acme')).toEqual(['acme', 'Acme']);
  });
});
