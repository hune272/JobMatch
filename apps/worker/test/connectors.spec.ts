import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ashby, greenhouse, lever, recruitee, smartrecruiters } from '../src/jobs/connectors/ats';
import { arbeitnow, jooble, remotive } from '../src/jobs/connectors/feeds';
import type { ConnectorContext } from '../src/jobs/connectors/types';
import { HttpClient, MemoryCache } from '../src/jobs/http/http-client';

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');

/** Recorded-style fixtures (synthetic companies): no network in tests. */
function fakeHttp(routes: Record<string, string | number>) {
  const calls: string[] = [];
  const fetchFn = (async (url: string | URL) => {
    const u = String(url);
    calls.push(u);
    if (u.endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /\n');
    const key = Object.keys(routes).find((k) => u.startsWith(k));
    if (key === undefined) return new Response('not found', { status: 404 });
    const value = routes[key];
    if (typeof value === 'number') return new Response('', { status: value });
    return new Response(fixture(value));
  }) as typeof fetch;
  const http = new HttpClient({ fetchFn, minIntervalMs: 0, cache: new MemoryCache() });
  return { http, calls };
}

const ctx = (http: HttpClient, extra: Partial<ConnectorContext> = {}): ConnectorContext => ({
  http,
  ttlSec: 60,
  ...extra,
});

describe('ATS connectors', () => {
  it('greenhouse: decodes the escaped HTML content', async () => {
    const { http } = fakeHttp({
      'https://boards-api.greenhouse.io/v1/boards/acmecluj/jobs': 'greenhouse.json',
    });
    const [job] = await greenhouse.fetchJobs('acmecluj', ctx(http));
    expect(job).toMatchObject({
      sourceId: '4001',
      title: 'Junior Backend Engineer (m/w/d)',
      company: 'Acme Cluj',
      location: { city: 'Cluj-Napoca', country: 'Romania' },
      url: 'https://job-boards.greenhouse.io/acmecluj/jobs/4001',
    });
    expect(job.description).toContain('We build APIs with Node.js and NestJS.');
    expect(job.description).toContain('- Docker is a plus');
    expect(job.description).not.toContain('<');
    expect(job.postedAt?.toISOString()).toBe('2026-12-10T14:00:00.000Z');
  });

  it('lever: workplace type, lists and country code', async () => {
    const { http } = fakeHttp({ 'https://api.lever.co/v0/postings/acmecluj': 'lever.json' });
    const [job] = await lever.fetchJobs('acmecluj', ctx(http));
    expect(job.location).toEqual({
      raw: 'Cluj-Napoca',
      city: 'Cluj-Napoca',
      country: 'Romania',
      mode: 'hybrid',
    });
    expect(job.description).toContain('What you bring');
    expect(job.description).toContain('- Python or TypeScript');
  });

  it('lever: falls back to the EU host', async () => {
    const { http } = fakeHttp({ 'https://api.eu.lever.co/v0/postings/acmecluj': 'lever.json' });
    expect(await lever.fetchJobs('acmecluj', ctx(http))).toHaveLength(1);
  });

  it('ashby: skips unlisted jobs, keeps the salary text', async () => {
    const { http } = fakeHttp({
      'https://api.ashbyhq.com/posting-api/job-board/acme': 'ashby.json',
    });
    const jobs = await ashby.fetchJobs('acme', ctx(http));
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      location: { mode: 'remote' },
      salary: { text: '€40K - €55K' },
    });
  });

  it('smartrecruiters: fetches details only for unknown jobs', async () => {
    const routes = {
      'https://api.smartrecruiters.com/v1/companies/AcmeCluj/postings?':
        'smartrecruiters-list.json',
      'https://api.smartrecruiters.com/v1/companies/AcmeCluj/postings/744000100':
        'smartrecruiters-detail.json',
    };
    const fresh = fakeHttp(routes);
    const [job] = await smartrecruiters.fetchJobs(
      'AcmeCluj',
      ctx(fresh.http, { isKnown: async () => false }),
    );
    expect(job.description).toContain('Automate tests with Playwright and Cypress.');
    expect(job.url).toBe('https://jobs.smartrecruiters.com/AcmeCluj/744000100-junior-qa');
    expect(job.location).toMatchObject({ city: 'Cluj-Napoca', country: 'Romania', mode: 'hybrid' });

    const known = fakeHttp(routes);
    const [again] = await smartrecruiters.fetchJobs(
      'AcmeCluj',
      ctx(known.http, { isKnown: async () => true }),
    );
    expect(again.description).toBeUndefined();
    expect(known.calls.some((c) => c.endsWith('/744000100'))).toBe(false);
  });

  it('recruitee: published offers, salary and on-site mode', async () => {
    const { http } = fakeHttp({ 'https://acme.recruitee.com/api/offers/': 'recruitee.json' });
    const jobs = await recruitee.fetchJobs('acme', ctx(http));
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      sourceId: '99001',
      location: { city: 'Bucharest', country: 'Romania', mode: 'onsite' },
      salary: { min: 6000, max: 9000, currency: 'RON', period: 'month' },
    });
    expect(jobs[0].postedAt?.toISOString()).toBe('2026-12-14T10:26:39.000Z');
  });

  it('probe: 404 means no board; SmartRecruiters needs postings', async () => {
    const { http } = fakeHttp({
      'https://boards-api.greenhouse.io/v1/boards/acmecluj': 'greenhouse.json',
    });
    expect(await greenhouse.probe('acmecluj', ctx(http))).toBe(true);
    expect(await greenhouse.probe('nobody', ctx(http))).toBe(false);
    expect(await lever.probe('nobody', ctx(http))).toBe(false);
  });
});

describe('feed connectors', () => {
  it('arbeitnow', async () => {
    const { http } = fakeHttp({ 'https://www.arbeitnow.com/api/job-board-api': 'arbeitnow.json' });
    const jobs = await arbeitnow.fetchJobs(ctx(http), { cities: [], keywords: [] }, {});
    expect(jobs).toHaveLength(2);
    expect(jobs[0]).toMatchObject({
      company: 'Beispiel GmbH',
      location: { city: 'Berlin', mode: 'remote' },
    });
  });

  it('remotive: location is who may apply, mode remote', async () => {
    const { http, calls } = fakeHttp({ 'https://remotive.com/api/remote-jobs': 'remotive.json' });
    const [job] = await remotive.fetchJobs(ctx(http), { cities: [], keywords: [] }, {});
    expect(job.location).toEqual({ raw: 'Europe', mode: 'remote' });
    expect(job.url).toContain('remotive.com');
    expect(calls).toContain('https://remotive.com/api/remote-jobs?category=software-dev');
    expect(remotive.minTtlSec).toBeGreaterThanOrEqual(6 * 3600);
  });

  it('jooble: disabled without a key, one request per city and keyword', async () => {
    expect(jooble.disabledReason({})).toMatch(/JOOBLE_API_KEY/);
    expect(jooble.disabledReason({ JOOBLE_API_KEY: 'k' })).toBeUndefined();
    const { http, calls } = fakeHttp({ 'https://jooble.org/api/test-key': 'jooble.json' });
    const jobs = await jooble.fetchJobs(
      ctx(http),
      { cities: ['Cluj-Napoca'], keywords: ['junior developer', 'internship'] },
      { JOOBLE_API_KEY: 'test-key' },
    );
    expect(calls.filter((c) => c.includes('jooble.org/api'))).toHaveLength(2);
    expect(jobs[0]).toMatchObject({ title: 'Junior Developer .NET', company: 'Exemplu SRL' });
  });
});
