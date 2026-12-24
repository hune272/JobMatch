import { z } from 'zod';
import { SENIORITIES, WORK_MODES } from './resume';
import { MatchBriefSchema } from './match-schema';

// ---------------------------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------------------------

/** Applicant tracking systems with public job board endpoints, read per followed company. */
export const ATS_KINDS = ['greenhouse', 'lever', 'ashby', 'smartrecruiters', 'recruitee'] as const;
export type AtsKind = (typeof ATS_KINDS)[number];

/** Aggregators read as one feed. */
export const FEED_SOURCES = ['arbeitnow', 'remotive', 'jooble'] as const;
export type FeedSource = (typeof FEED_SOURCES)[number];

export const JOB_SOURCES = [...ATS_KINDS, ...FEED_SOURCES, 'manual'] as const;
export type JobSource = (typeof JOB_SOURCES)[number];

/** Sources that can be run (everything except manual import). */
export const RUNNABLE_SOURCES = [...ATS_KINDS, ...FEED_SOURCES] as const;
export type RunnableSource = (typeof RUNNABLE_SOURCES)[number];

/**
 * Sources whose robots.txt disallows their public API for crawlers, although their docs invite
 * developers to use it. Off by default; STRICT_ROBOTS=false turns them on.
 */
export const ROBOTS_BLOCKED_SOURCES: readonly RunnableSource[] = ['remotive', 'smartrecruiters'];

export function isStrictRobots(env: Record<string, string | undefined>): boolean {
  return env.STRICT_ROBOTS?.trim().toLowerCase() !== 'false';
}

/** Why a source is off because of robots.txt, or undefined. */
export function robotsDisabledReason(
  source: string,
  env: Record<string, string | undefined>,
): string | undefined {
  return isStrictRobots(env) && (ROBOTS_BLOCKED_SOURCES as readonly string[]).includes(source)
    ? 'robots.txt-ul sursei interzice API-ul; STRICT_ROBOTS=false în .env o activează'
    : undefined;
}

export interface SourceMeta {
  name: JobSource;
  label: string;
  kind: 'ats' | 'feed' | 'manual';
  /** Sources whose terms ask for a visible link back and their name next to each job. */
  attribution?: { name: string; url: string };
}

export const SOURCE_META: Record<JobSource, SourceMeta> = {
  greenhouse: { name: 'greenhouse', label: 'Greenhouse', kind: 'ats' },
  lever: { name: 'lever', label: 'Lever', kind: 'ats' },
  ashby: { name: 'ashby', label: 'Ashby', kind: 'ats' },
  smartrecruiters: { name: 'smartrecruiters', label: 'SmartRecruiters', kind: 'ats' },
  recruitee: { name: 'recruitee', label: 'Recruitee', kind: 'ats' },
  arbeitnow: {
    name: 'arbeitnow',
    label: 'Arbeitnow',
    kind: 'feed',
    attribution: { name: 'Arbeitnow', url: 'https://www.arbeitnow.com' },
  },
  remotive: {
    name: 'remotive',
    label: 'Remotive',
    kind: 'feed',
    attribution: { name: 'Remotive', url: 'https://remotive.com' },
  },
  jooble: {
    name: 'jooble',
    label: 'Jooble',
    kind: 'feed',
    attribution: { name: 'Jooble', url: 'https://jooble.org' },
  },
  manual: { name: 'manual', label: 'Import manual', kind: 'manual' },
};

// ---------------------------------------------------------------------------------------------
// Jobs
// ---------------------------------------------------------------------------------------------

/** Seniority of a job: the preference levels plus "lead" (lead, head, principal, manager). */
export const JOB_SENIORITIES = [...SENIORITIES, 'lead'] as const;
export type JobSeniority = (typeof JOB_SENIORITIES)[number];

export const JOB_WORK_MODES = [...WORK_MODES, 'unknown'] as const;
export type JobWorkMode = (typeof JOB_WORK_MODES)[number];

export const JobLocationSchema = z.object({
  /** As the source wrote it, e.g. "Cluj-Napoca, Romania" or "Remote - Europe". */
  raw: z.string(),
  city: z.string().optional(),
  country: z.string().optional(),
  mode: z.enum(JOB_WORK_MODES),
});
export type JobLocation = z.infer<typeof JobLocationSchema>;

export const JobRequirementsSchema = z.object({
  /** Canonical skill names (see the skill taxonomy). */
  must: z.array(z.string()),
  nice: z.array(z.string()),
  minYears: z.number().min(0).max(30).optional(),
  seniority: z.enum(JOB_SENIORITIES).optional(),
  /** Spoken languages the job asks for. */
  languages: z.array(z.string()),
  /** "keywords": found in the text with the taxonomy; "llm": extracted by the local model. */
  source: z.enum(['keywords', 'llm']),
});
export type JobRequirements = z.infer<typeof JobRequirementsSchema>;

export const SalarySchema = z.object({
  min: z.number().optional(),
  max: z.number().optional(),
  currency: z.string().optional(),
  period: z.string().optional(),
  /** Free text when the source gives no numbers. */
  text: z.string().optional(),
});
export type Salary = z.infer<typeof SalarySchema>;

/** pending: waiting for the LLM; keywords: only taxonomy keywords (not relevant enough for the LLM). */
export const ENRICHMENT_STATES = ['pending', 'keywords', 'llm', 'failed'] as const;
export type EnrichmentState = (typeof ENRICHMENT_STATES)[number];

/** Only for manual imports: the job exists right away, its fields arrive when the worker is done. */
export const IMPORT_STATUSES = ['importing', 'ready', 'failed'] as const;
export type ImportStatus = (typeof IMPORT_STATUSES)[number];

export const JobSummarySchema = z.object({
  id: z.string(),
  source: z.enum(JOB_SOURCES),
  url: z.string(),
  company: z.string(),
  title: z.string(),
  location: JobLocationSchema,
  seniority: z.enum(JOB_SENIORITIES).optional(),
  postedAt: z.string().optional(),
  /** Canonical skills the job mentions (must first). */
  skills: z.array(z.string()),
  expired: z.boolean(),
  importStatus: z.enum(IMPORT_STATUSES).optional(),
  /** Your match score, once computed (M3). */
  match: MatchBriefSchema.optional(),
});
export type JobSummary = z.infer<typeof JobSummarySchema>;

export const JobSchema = JobSummarySchema.extend({
  description: z.string(),
  requirements: JobRequirementsSchema.optional(),
  salary: SalarySchema.optional(),
  enrichment: z.enum(ENRICHMENT_STATES),
  importError: z.string().optional(),
  firstSeenAt: z.string(),
  lastSeenAt: z.string(),
  expiredAt: z.string().optional(),
  /** Set when the same job was already found under another source. */
  duplicateOf: z.string().optional(),
});
export type Job = z.infer<typeof JobSchema>;

const csv = z
  .string()
  .max(500)
  .transform((s) =>
    s
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean),
  );

const boolParam = z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1');

/** GET /jobs query string. */
export const JobListQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  city: z.string().trim().max(80).optional(),
  remote: z.enum(WORK_MODES).optional(),
  seniority: z.enum(JOB_SENIORITIES).optional(),
  skills: csv.optional(),
  source: z.enum(JOB_SOURCES).optional(),
  company: z.string().trim().max(120).optional(),
  /** ISO date (2026-12-01) or date-time. */
  postedAfter: z
    .string()
    .refine((s) => !Number.isNaN(Date.parse(s)), 'Dată invalidă')
    .optional(),
  includeExpired: boolParam.optional(),
  /** Only jobs that show a salary whose top is at least this much (same currency as posted). */
  minSalary: z.coerce.number().int().min(0).max(1_000_000).optional(),
  /** Only jobs scored at least this much (0–100). */
  minScore: z.coerce.number().int().min(0).max(100).optional(),
  sort: z.enum(['date', 'company', 'score']).default('date'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
export type JobListQuery = z.infer<typeof JobListQuerySchema>;
export type JobListQueryInput = z.input<typeof JobListQuerySchema>;

export const JobListResponseSchema = z.object({
  items: z.array(JobSummarySchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});
export type JobListResponse = z.infer<typeof JobListResponseSchema>;

/** POST /jobs/search/semantic: closest jobs first, with the cosine similarity (−1…1). */
export const SemanticSearchResponseSchema = z.object({
  items: z.array(JobSummarySchema.extend({ similarity: z.number() })),
});
export type SemanticSearchResponse = z.infer<typeof SemanticSearchResponseSchema>;

// ---------------------------------------------------------------------------------------------
// Manual import
// ---------------------------------------------------------------------------------------------

/**
 * Sites whose terms forbid automated access: the server never fetches their pages. You open the
 * job yourself and paste the text.
 */
export const BLOCKED_IMPORT_DOMAINS = ['linkedin.com', 'ejobs.ro', 'bestjobs.eu', 'bestjobs.ro'];

export function isBlockedImportUrl(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  return BLOCKED_IMPORT_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
}

export const JOB_IMPORT_TEXT_MIN = 80;
export const JOB_IMPORT_TEXT_MAX = 30_000;

export const JobImportSchema = z
  .object({
    url: z
      .url({ protocol: /^https?$/ })
      .max(2000)
      .optional(),
    text: z.string().trim().min(JOB_IMPORT_TEXT_MIN).max(JOB_IMPORT_TEXT_MAX).optional(),
  })
  .refine((v) => v.url || v.text, { message: 'Dă un link sau lipește textul jobului' })
  .refine((v) => v.text || !v.url || !isBlockedImportUrl(v.url), {
    message:
      'Pentru LinkedIn, eJobs și BestJobs lipește textul jobului (aplicația nu le accesează)',
    path: ['text'],
  });
export type JobImport = z.infer<typeof JobImportSchema>;

// ---------------------------------------------------------------------------------------------
// Companies
// ---------------------------------------------------------------------------------------------

export const DETECT_STATUSES = ['pending', 'detected', 'not_found', 'failed'] as const;
export type DetectStatus = (typeof DETECT_STATUSES)[number];

export const CompanySchema = z.object({
  id: z.string(),
  name: z.string(),
  careersUrl: z.string().optional(),
  ats: z.enum(ATS_KINDS).optional(),
  atsToken: z.string().optional(),
  detectStatus: z.enum(DETECT_STATUSES),
  detectError: z.string().optional(),
  /** Active (not expired) jobs of this company. */
  jobCount: z.number().int(),
  lastRunAt: z.string().optional(),
});
export type Company = z.infer<typeof CompanySchema>;

export const FollowCompanySchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    careersUrl: z
      .url({ protocol: /^https?$/ })
      .max(500)
      .optional(),
  })
  .refine((v) => v.name || v.careersUrl, { message: 'Dă numele firmei sau linkul de cariere' });
export type FollowCompany = z.infer<typeof FollowCompanySchema>;

/** Recognizes a careers / job board URL of a known ATS and returns its board token. */
export function detectAtsFromUrl(url: string): { ats: AtsKind; token: string } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase();
  const seg = u.pathname.split('/').filter(Boolean);
  const first = seg[0];
  if (/(^|\.)greenhouse\.io$/.test(host)) {
    const token = u.searchParams.get('for') ?? (first === 'embed' ? undefined : first);
    if (token && host !== 'boards-api.greenhouse.io') return { ats: 'greenhouse', token };
    if (host === 'boards-api.greenhouse.io' && seg[1] === 'boards' && seg[2])
      return { ats: 'greenhouse', token: seg[2] };
  }
  if (/^jobs(\.eu)?\.lever\.co$/.test(host) && first) return { ats: 'lever', token: first };
  if (host === 'jobs.ashbyhq.com' && first) return { ats: 'ashby', token: first };
  if (/^(jobs|careers)\.smartrecruiters\.com$/.test(host) && first)
    return { ats: 'smartrecruiters', token: first };
  const rec = /^([a-z0-9-]+)\.recruitee\.com$/.exec(host);
  if (rec && rec[1] !== 'www' && rec[1] !== 'api') return { ats: 'recruitee', token: rec[1] };
  return null;
}

// ---------------------------------------------------------------------------------------------
// Source runs
// ---------------------------------------------------------------------------------------------

export const RUN_STATUSES = ['running', 'ok', 'partial', 'failed', 'skipped'] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

export const SourceRunSchema = z.object({
  id: z.string(),
  source: z.enum(RUNNABLE_SOURCES),
  company: z.string().optional(),
  trigger: z.enum(['schedule', 'manual', 'follow']),
  status: z.enum(RUN_STATUSES),
  startedAt: z.string(),
  finishedAt: z.string().optional(),
  fetched: z.number().int(),
  inserted: z.number().int(),
  updated: z.number().int(),
  expired: z.number().int(),
  duplicates: z.number().int(),
  errors: z.array(z.string()),
});
export type SourceRun = z.infer<typeof SourceRunSchema>;

export const SourceInfoSchema = z.object({
  name: z.enum(RUNNABLE_SOURCES),
  label: z.string(),
  kind: z.enum(['ats', 'feed']),
  enabled: z.boolean(),
  disabledReason: z.string().optional(),
  /** ATS sources: followed companies that use it. */
  companies: z.number().int().optional(),
  lastRun: SourceRunSchema.optional(),
});
export type SourceInfo = z.infer<typeof SourceInfoSchema>;

// ---------------------------------------------------------------------------------------------
// Queues
// ---------------------------------------------------------------------------------------------

/** Network work: running sources, detecting a company's ATS. */
export const JOBS_QUEUE = 'jobs';
export const INGEST_ALL_JOB = 'ingest.all';
export const SOURCE_RUN_JOB = 'source.run';
export const COMPANY_DETECT_JOB = 'company.detect';

/** LLM work, one at a time: requirement extraction and manual imports. */
export const ENRICH_QUEUE = 'enrich';
export const JOB_ENRICH_JOB = 'job.enrich';
export const JOB_IMPORT_JOB = 'job.import';

export const SourceRunJobSchema = z.object({
  source: z.enum(RUNNABLE_SOURCES),
  trigger: z.enum(['schedule', 'manual', 'follow']),
  /** Only this company (ATS sources). */
  companyId: z.string().optional(),
});
export type SourceRunJob = z.infer<typeof SourceRunJobSchema>;

export const CompanyDetectJobSchema = z.object({ companyId: z.string() });
export const JobRefSchema = z.object({ jobId: z.string() });
