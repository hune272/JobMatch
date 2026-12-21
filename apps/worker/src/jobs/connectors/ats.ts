import { parseLocation, type JobWorkMode, type Salary } from '@jobmatch/shared';
import { HttpError } from '../http/http-client';
import { decodeEntities, htmlToText } from '../http/html';
import { toDate, type AtsConnector, type ConnectorContext, type RawJob } from './types';

const enc = encodeURIComponent;

/** 404 / 400 / 410 mean "no such board"; anything else is a real error. */
async function exists(fn: () => Promise<boolean>): Promise<boolean> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof HttpError && [400, 404, 410].includes(err.status)) return false;
    throw err;
  }
}

function joinText(...parts: Array<string | undefined | null>): string {
  return parts
    .map((p) => p?.trim())
    .filter(Boolean)
    .join('\n\n');
}

// ---------------------------------------------------------------------------------------------
// Greenhouse: https://developers.greenhouse.io/job-board.html
// ---------------------------------------------------------------------------------------------

interface GreenhouseJob {
  id: number;
  title: string;
  absolute_url: string;
  updated_at?: string;
  first_published?: string;
  location?: { name?: string };
  content?: string;
  company_name?: string;
}

export const greenhouse: AtsConnector = {
  kind: 'greenhouse',
  async fetchJobs(token, ctx) {
    const data = await ctx.http.getJson<{ jobs: GreenhouseJob[] }>(
      `https://boards-api.greenhouse.io/v1/boards/${enc(token)}/jobs?content=true`,
      { ttlSec: ctx.ttlSec, kind: 'api' },
    );
    return data.jobs.map((j): RawJob => ({
      sourceId: String(j.id),
      url: j.absolute_url,
      company: j.company_name,
      title: j.title.trim(),
      location: parseLocation(j.location?.name ?? ''),
      // content is HTML escaped once more.
      description: htmlToText(decodeEntities(j.content ?? '')),
      postedAt: toDate(j.first_published ?? j.updated_at),
    }));
  },
  probe: (token, ctx) =>
    exists(async () => {
      await ctx.http.getJson(`https://boards-api.greenhouse.io/v1/boards/${enc(token)}`, {
        kind: 'api',
      });
      return true;
    }),
};

// ---------------------------------------------------------------------------------------------
// Lever: https://github.com/lever/postings-api
// ---------------------------------------------------------------------------------------------

interface LeverPosting {
  id: string;
  text: string;
  hostedUrl: string;
  createdAt?: number;
  country?: string;
  workplaceType?: string;
  categories?: { location?: string; allLocations?: string[]; commitment?: string };
  descriptionPlain?: string;
  lists?: Array<{ text?: string; content?: string }>;
  additionalPlain?: string;
  salaryRange?: { min?: number; max?: number; currency?: string; interval?: string };
}

const LEVER_MODES: Record<string, JobWorkMode> = {
  remote: 'remote',
  hybrid: 'hybrid',
  'on-site': 'onsite',
  onsite: 'onsite',
};

function leverJobs(base: string) {
  return async (token: string, ctx: ConnectorContext): Promise<RawJob[]> => {
    const data = await ctx.http.getJson<LeverPosting[]>(
      `${base}/v0/postings/${enc(token)}?mode=json`,
      { ttlSec: ctx.ttlSec, kind: 'api' },
    );
    return data.map((p): RawJob => {
      const location = parseLocation(p.categories?.location ?? '', {
        mode: LEVER_MODES[p.workplaceType ?? ''],
      });
      if (!location.country && p.country === 'RO') location.country = 'Romania';
      const lists = (p.lists ?? [])
        .map((l) => joinText(l.text, htmlToText(l.content ?? '')))
        .join('\n\n');
      return {
        sourceId: p.id,
        url: p.hostedUrl,
        title: p.text.trim(),
        location,
        description: joinText(p.descriptionPlain, lists, p.additionalPlain),
        postedAt: toDate(p.createdAt),
        salary: p.salaryRange
          ? {
              min: p.salaryRange.min,
              max: p.salaryRange.max,
              currency: p.salaryRange.currency,
              period: p.salaryRange.interval,
            }
          : undefined,
      };
    });
  };
}

const LEVER_HOSTS = ['https://api.lever.co', 'https://api.eu.lever.co'];

export const lever: AtsConnector = {
  kind: 'lever',
  async fetchJobs(token, ctx) {
    // EU accounts live on another host; the US host answers 404 for them.
    for (const base of LEVER_HOSTS) {
      try {
        return await leverJobs(base)(token, ctx);
      } catch (err) {
        if (!(err instanceof HttpError && err.status === 404) || base === LEVER_HOSTS.at(-1)) {
          throw err;
        }
      }
    }
    return [];
  },
  async probe(token, ctx) {
    for (const base of LEVER_HOSTS) {
      const ok = await exists(async () => {
        await ctx.http.getJson(`${base}/v0/postings/${enc(token)}?mode=json&limit=1`, {
          kind: 'api',
        });
        return true;
      });
      if (ok) return true;
    }
    return false;
  },
};

// ---------------------------------------------------------------------------------------------
// Ashby: https://developers.ashbyhq.com/docs/public-job-posting-api
// ---------------------------------------------------------------------------------------------

interface AshbyJob {
  id: string;
  title: string;
  location?: string;
  isListed?: boolean;
  isRemote?: boolean;
  workplaceType?: string;
  publishedAt?: string;
  jobUrl: string;
  descriptionPlain?: string;
  address?: { postalAddress?: { addressLocality?: string; addressCountry?: string } };
  compensation?: { scrapeableCompensationSalarySummary?: string; compensationTierSummary?: string };
}

const ASHBY_MODES: Record<string, JobWorkMode> = {
  Remote: 'remote',
  Hybrid: 'hybrid',
  OnSite: 'onsite',
};

export const ashby: AtsConnector = {
  kind: 'ashby',
  async fetchJobs(token, ctx) {
    const data = await ctx.http.getJson<{ jobs: AshbyJob[] }>(
      `https://api.ashbyhq.com/posting-api/job-board/${enc(token)}?includeCompensation=true`,
      { ttlSec: ctx.ttlSec, kind: 'api' },
    );
    return data.jobs
      .filter((j) => j.isListed !== false)
      .map((j): RawJob => {
        const addr = j.address?.postalAddress;
        const location = parseLocation(j.location ?? '', {
          mode: ASHBY_MODES[j.workplaceType ?? ''] ?? (j.isRemote ? 'remote' : undefined),
        });
        if (addr?.addressLocality && !location.city) location.city = addr.addressLocality;
        if (addr?.addressCountry && !location.country) location.country = addr.addressCountry;
        const salaryText =
          j.compensation?.scrapeableCompensationSalarySummary ??
          j.compensation?.compensationTierSummary;
        return {
          sourceId: j.id,
          url: j.jobUrl,
          title: j.title.trim(),
          location,
          description: j.descriptionPlain ?? '',
          postedAt: toDate(j.publishedAt),
          salary: salaryText ? { text: salaryText } : undefined,
        };
      });
  },
  probe: (token, ctx) =>
    exists(async () => {
      const data = await ctx.http.getJson<{ jobs?: unknown[] }>(
        `https://api.ashbyhq.com/posting-api/job-board/${enc(token)}`,
        { kind: 'api' },
      );
      return Array.isArray(data.jobs);
    }),
};

// ---------------------------------------------------------------------------------------------
// SmartRecruiters: https://developers.smartrecruiters.com/docs/posting-api
// ---------------------------------------------------------------------------------------------

interface SrPosting {
  id: string;
  name: string;
  releasedDate?: string;
  company?: { name?: string };
  location?: {
    city?: string;
    country?: string;
    remote?: boolean;
    hybrid?: boolean;
    fullLocation?: string;
  };
}

interface SrDetail extends SrPosting {
  postingUrl?: string;
  jobAd?: { sections?: Record<string, { title?: string; text?: string } | undefined> };
}

const SR_PAGE = 100;
const SR_MAX = 500;

export const smartrecruiters: AtsConnector = {
  kind: 'smartrecruiters',
  async fetchJobs(token, ctx) {
    const base = `https://api.smartrecruiters.com/v1/companies/${enc(token)}/postings`;
    const postings: SrPosting[] = [];
    for (let offset = 0; offset < SR_MAX; offset += SR_PAGE) {
      const page = await ctx.http.getJson<{ totalFound: number; content: SrPosting[] }>(
        `${base}?limit=${SR_PAGE}&offset=${offset}`,
        { ttlSec: ctx.ttlSec, kind: 'api' },
      );
      postings.push(...page.content);
      if (offset + SR_PAGE >= page.totalFound || !page.content.length) break;
    }
    const out: RawJob[] = [];
    for (const p of postings) {
      // The description needs one request per job: only for jobs not stored yet.
      let description: string | undefined;
      let url = `https://jobs.smartrecruiters.com/${enc(token)}/${enc(p.id)}`;
      if (!(await ctx.isKnown?.(p.id))) {
        const d = await ctx.http.getJson<SrDetail>(`${base}/${enc(p.id)}`, {
          ttlSec: ctx.ttlSec,
          kind: 'api',
        });
        const sections = d.jobAd?.sections ?? {};
        description = [
          'jobDescription',
          'qualifications',
          'additionalInformation',
          'companyDescription',
        ]
          .map((k) => sections[k])
          .filter((s) => s?.text)
          .map((s) => joinText(s!.title, htmlToText(s!.text!)))
          .join('\n\n');
        url = d.postingUrl ?? url;
      }
      const loc = p.location ?? {};
      const location = parseLocation(
        loc.fullLocation ?? [loc.city, loc.country].filter(Boolean).join(', '),
        {
          mode: loc.remote ? 'remote' : loc.hybrid ? 'hybrid' : undefined,
        },
      );
      if (loc.city && !location.city) location.city = loc.city;
      if (loc.country?.toLowerCase() === 'ro') location.country = 'Romania';
      out.push({
        sourceId: p.id,
        url,
        company: p.company?.name,
        title: p.name.trim(),
        location,
        description,
        postedAt: toDate(p.releasedDate),
      });
    }
    return out;
  },
  // Unknown companies get 200 with no postings, so "exists" means "has postings".
  probe: (token, ctx) =>
    exists(async () => {
      const data = await ctx.http.getJson<{ totalFound?: number }>(
        `https://api.smartrecruiters.com/v1/companies/${enc(token)}/postings?limit=1`,
        { kind: 'api' },
      );
      return (data.totalFound ?? 0) > 0;
    }),
};

// ---------------------------------------------------------------------------------------------
// Recruitee: https://docs.recruitee.com/reference/offers
// ---------------------------------------------------------------------------------------------

interface RecruiteeOffer {
  id: number;
  title: string;
  status?: string;
  careers_url: string;
  company_name?: string;
  description?: string;
  requirements?: string;
  location?: string;
  city?: string;
  country?: string;
  remote?: boolean;
  hybrid?: boolean;
  on_site?: boolean;
  published_at?: string;
  created_at?: string;
  salary?: {
    min?: number | null;
    max?: number | null;
    currency?: string | null;
    period?: string | null;
  };
}

export const recruitee: AtsConnector = {
  kind: 'recruitee',
  async fetchJobs(token, ctx) {
    const data = await ctx.http.getJson<{ offers: RecruiteeOffer[] }>(
      `https://${enc(token)}.recruitee.com/api/offers/`,
      { ttlSec: ctx.ttlSec, kind: 'api' },
    );
    return data.offers
      .filter((o) => !o.status || o.status === 'published')
      .map((o): RawJob => {
        const location = parseLocation(
          o.location ?? [o.city, o.country].filter(Boolean).join(', '),
          {
            mode: o.remote ? 'remote' : o.hybrid ? 'hybrid' : o.on_site ? 'onsite' : undefined,
          },
        );
        if (o.city && !location.city) location.city = o.city;
        if (o.country && !location.country) location.country = o.country;
        const s = o.salary;
        const salary: Salary | undefined =
          s && (s.min || s.max)
            ? {
                min: s.min ?? undefined,
                max: s.max ?? undefined,
                currency: s.currency ?? undefined,
                period: s.period ?? undefined,
              }
            : undefined;
        return {
          sourceId: String(o.id),
          url: o.careers_url,
          company: o.company_name,
          title: o.title.trim(),
          location,
          description: joinText(htmlToText(o.description ?? ''), htmlToText(o.requirements ?? '')),
          postedAt: toDate(o.published_at ?? o.created_at),
          salary,
        };
      });
  },
  probe: (token, ctx) =>
    exists(async () => {
      const data = await ctx.http.getJson<{ offers?: unknown[] }>(
        `https://${enc(token)}.recruitee.com/api/offers/`,
        { kind: 'api' },
      );
      return Array.isArray(data.offers);
    }),
};

export const ATS_CONNECTORS: AtsConnector[] = [
  greenhouse,
  lever,
  ashby,
  smartrecruiters,
  recruitee,
];
