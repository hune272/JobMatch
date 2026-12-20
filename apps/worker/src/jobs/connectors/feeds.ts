import { parseLocation } from '@jobmatch/shared';
import { htmlToText } from '../http/html';
import { toDate, type FeedConnector, type RawJob } from './types';

// ---------------------------------------------------------------------------------------------
// Arbeitnow: https://www.arbeitnow.com/blog/job-board-api (free, link back appreciated)
// ---------------------------------------------------------------------------------------------

interface ArbeitnowJob {
  slug: string;
  company_name: string;
  title: string;
  description: string;
  remote: boolean;
  url: string;
  location: string;
  created_at: number;
}

export const arbeitnow: FeedConnector = {
  name: 'arbeitnow',
  disabledReason: () => undefined,
  async fetchJobs(ctx, _input, env) {
    const pages = Math.max(1, Number(env.ARBEITNOW_PAGES ?? 1));
    const out: RawJob[] = [];
    for (let page = 1; page <= pages; page++) {
      const data = await ctx.http.getJson<{
        data: ArbeitnowJob[];
        links?: { next?: string | null };
      }>(`https://www.arbeitnow.com/api/job-board-api?page=${page}`, {
        ttlSec: ctx.ttlSec,
        kind: 'api',
      });
      for (const j of data.data) {
        out.push({
          sourceId: j.slug,
          url: j.url,
          company: j.company_name,
          title: j.title.trim(),
          location: parseLocation(j.location ?? '', { remote: j.remote }),
          description: htmlToText(j.description ?? ''),
          postedAt: toDate(j.created_at * 1000),
        });
      }
      if (!data.links?.next) break;
    }
    return out;
  },
};

// ---------------------------------------------------------------------------------------------
// Remotive: https://remotive.com/api-documentation
// Terms: link back to the Remotive URL and name Remotive as the source; jobs come 24h delayed;
// no more than ~4 requests a day (the cache keeps responses at least 6h).
// ---------------------------------------------------------------------------------------------

interface RemotiveJob {
  id: number;
  url: string;
  title: string;
  company_name: string;
  publication_date?: string;
  candidate_required_location?: string;
  salary?: string;
  description?: string;
}

export const remotive: FeedConnector = {
  name: 'remotive',
  disabledReason: () => undefined,
  minTtlSec: 6 * 3600,
  async fetchJobs(ctx, _input, env) {
    const categories = (env.REMOTIVE_CATEGORIES ?? 'software-dev')
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);
    const out: RawJob[] = [];
    for (const category of categories) {
      const data = await ctx.http.getJson<{ jobs: RemotiveJob[] }>(
        `https://remotive.com/api/remote-jobs?category=${encodeURIComponent(category)}`,
        { ttlSec: ctx.ttlSec, kind: 'api' },
      );
      for (const j of data.jobs) {
        out.push({
          sourceId: String(j.id),
          url: j.url,
          company: j.company_name,
          title: j.title.trim(),
          // "USA, Canada, Europe" is who may apply, not where the office is.
          location: { raw: j.candidate_required_location ?? 'Remote', mode: 'remote' },
          description: htmlToText(j.description ?? ''),
          postedAt: toDate(j.publication_date ? `${j.publication_date}Z` : undefined),
          salary: j.salary ? { text: j.salary } : undefined,
        });
      }
    }
    return out;
  },
};

// ---------------------------------------------------------------------------------------------
// Jooble: https://jooble.org/api/about (needs a key; disabled without JOOBLE_API_KEY)
// ---------------------------------------------------------------------------------------------

interface JoobleJob {
  id: number | string;
  title: string;
  location?: string;
  snippet?: string;
  salary?: string;
  link: string;
  company?: string;
  updated?: string;
}

export const jooble: FeedConnector = {
  name: 'jooble',
  disabledReason: (env) => (env.JOOBLE_API_KEY ? undefined : 'Lipsește JOOBLE_API_KEY în .env'),
  async fetchJobs(ctx, input, env) {
    const key = env.JOOBLE_API_KEY!;
    const keywords = input.keywords.length ? input.keywords : ['junior developer', 'internship'];
    const cities = input.cities.length ? input.cities : ['Cluj-Napoca'];
    const out: RawJob[] = [];
    for (const location of cities) {
      for (const kw of keywords) {
        const data = await ctx.http.postJson<{ jobs?: JoobleJob[] }>(
          `https://jooble.org/api/${encodeURIComponent(key)}`,
          { keywords: kw, location, page: 1 },
          { ttlSec: ctx.ttlSec, kind: 'api' },
        );
        for (const j of data.jobs ?? []) {
          out.push({
            sourceId: String(j.id),
            url: j.link,
            company: j.company || 'Necunoscut',
            title: htmlToText(j.title),
            location: parseLocation(j.location ?? location),
            description: htmlToText(j.snippet ?? ''),
            postedAt: toDate(j.updated),
            salary: j.salary ? { text: j.salary } : undefined,
          });
        }
      }
    }
    return out;
  },
};

export const FEED_CONNECTORS: FeedConnector[] = [arbeitnow, remotive, jooble];
