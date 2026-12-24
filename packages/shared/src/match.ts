import { z } from 'zod';
import type { MatchBreakdown, PartialSkill } from './match-schema';
import type { Experience, Language, ParsedSkill, Preferences } from './resume';
import type { JobLocation, JobRequirements, JobSeniority, Salary } from './jobs';
import { flatText } from './job-text';
import { SkillNormalizer } from './skills/normalize';

const normalizer = new SkillNormalizer();

// ---------------------------------------------------------------------------------------------
// Configuration

/** Weights of the score parts (spec: 0.45 / 0.15 / 0.20 / 0.10 / 0.05 / 0.05). */
export const DEFAULT_MATCH_WEIGHTS = {
  must: 0.45,
  nice: 0.15,
  semantic: 0.2,
  level: 0.1,
  location: 0.05,
  language: 0.05,
};
export type MatchWeights = typeof DEFAULT_MATCH_WEIGHTS;
export type MatchPart = keyof MatchWeights;
export const MATCH_PARTS = Object.keys(DEFAULT_MATCH_WEIGHTS) as MatchPart[];

/** The score never goes above this when a blocking requirement (language, years) is missing. */
export const BLOCKER_CAP = 60;

/**
 * Partial credit for a skill you don't have but a close one (bge-m3 cosine of the two names):
 * React Native for React, PostgreSQL for MySQL.
 */
export const PARTIAL_CREDIT = [
  { minSimilarity: 0.85, credit: 0.7 },
  { minSimilarity: 0.75, credit: 0.4 },
] as const;

/** bge-m3 cosine between a profile and a job lands mostly in 0.35–0.75; mapped to 0–1. */
export const SEMANTIC_RANGE = { low: 0.35, high: 0.75 };

/**
 * Few known requirements say little: 1 of 1 matched is weaker evidence than 5 of 5. The share is
 * pulled toward a prior as if the job had k more requirements, each worth the prior. Keyword
 * skills (no LLM requirements) are weaker evidence still, so they get a larger k.
 */
export const SKILL_EVIDENCE = { prior: 0.3, kLlm: 1, kKeywords: 2 };

/**
 * "must=0.5,nice=0.1,…" → weights. Unknown or invalid parts are ignored; the result is
 * re-normalized to sum to 1.
 */
export function parseMatchWeights(text: string | undefined): MatchWeights {
  const weights = { ...DEFAULT_MATCH_WEIGHTS };
  for (const pair of (text ?? '').split(',')) {
    const [key, value] = pair.split('=').map((s) => s.trim());
    const n = Number(value);
    if (key in weights && Number.isFinite(n) && n >= 0) weights[key as MatchPart] = n;
  }
  const sum = MATCH_PARTS.reduce((s, k) => s + weights[k], 0);
  if (sum <= 0) return { ...DEFAULT_MATCH_WEIGHTS };
  for (const k of MATCH_PARTS) weights[k] = weights[k] / sum;
  return weights;
}

// ---------------------------------------------------------------------------------------------
// Queue

/** Scoring: embeddings of the profile and skills, then the math. One job at a time. */
export const MATCH_QUEUE = 'match';
/** Recompute every job: after a confirmed profile or changed preferences. */
export const MATCH_ALL_JOB = 'match.all';
/** Score these jobs: new ones from an ingest, or a job whose requirements changed. */
export const MATCH_JOBS_JOB = 'match.jobs';
/** Explanation with the LLM (runs on the LLM queue, ENRICH_QUEUE). */
export const MATCH_EXPLAIN_JOB = 'match.explain';

export const MatchAllJobSchema = z.object({
  reason: z.enum(['profile', 'preferences', 'manual']),
});
export type MatchAllJob = z.infer<typeof MatchAllJobSchema>;
export const MatchJobsJobSchema = z.object({ jobIds: z.array(z.string()).min(1) });
export type MatchJobsJob = z.infer<typeof MatchJobsJobSchema>;
export const MatchExplainJobSchema = z.object({ userId: z.string(), jobId: z.string() });
export type MatchExplainJob = z.infer<typeof MatchExplainJobSchema>;

// ---------------------------------------------------------------------------------------------
// Profile facts

const MONTHS: Record<string, number> = {
  ian: 1, jan: 1, feb: 2, mar: 3, apr: 4, mai: 5, may: 5, iun: 6, jun: 6, iul: 7, jul: 7,
  aug: 8, sep: 9, oct: 10, noi: 11, nov: 11, dec: 12,
}; // prettier-ignore

const ONGOING = /prezent|present|current|curent|now|azi|today|ongoing/i;

/** "2024-06", "06/2024", "iun. 2024", "2024" → months since year 0; undefined if no year. */
export function parseMonth(text: string | undefined, now = new Date()): number | undefined {
  if (!text) return undefined;
  if (ONGOING.test(text)) return now.getFullYear() * 12 + now.getMonth() + 1;
  const year = text.match(/\b(19|20)\d{2}\b/);
  if (!year) return undefined;
  const y = Number(year[0]);
  const numeric = text.match(/\b(\d{4})[-./](\d{1,2})\b|\b(\d{1,2})[-./](\d{4})\b/);
  let m = numeric ? Number(numeric[2] ?? numeric[3]) : undefined;
  if (!m) {
    const word = flatText(text)
      .match(/[a-z]{3,}/g)
      ?.find((w) => MONTHS[w.slice(0, 3)]);
    m = word ? MONTHS[word.slice(0, 3)] : 1;
  }
  return y * 12 + Math.min(Math.max(m, 1), 12);
}

/** Years of work (internships included) from the CV; overlapping periods count once. */
export function experienceYears(experience: Experience[], now = new Date()): number {
  const ranges = experience
    .map((e) => {
      const start = parseMonth(e.start, now);
      if (start === undefined) return undefined;
      const end = parseMonth(e.end, now) ?? (e.end ? start : parseMonth('present', now)!);
      return [start, Math.max(start, end) + 1] as const;
    })
    .filter((r): r is readonly [number, number] => !!r)
    .sort((a, b) => a[0] - b[0]);
  let months = 0;
  let reached = -Infinity;
  for (const [start, end] of ranges) {
    const from = Math.max(start, reached);
    if (end > from) months += end - from;
    reached = Math.max(reached, end);
  }
  return Math.round((months / 12) * 10) / 10;
}

const LANGUAGE_KEYS: Record<string, string[]> = {
  romanian: ['romanian', 'romana', 'roman', 'ro'],
  english: ['english', 'engleza', 'en'],
  german: ['german', 'germana', 'deutsch', 'de'],
  french: ['french', 'franceza', 'francais', 'fr'],
  hungarian: ['hungarian', 'maghiara', 'magyar', 'hu'],
  spanish: ['spanish', 'spaniola', 'espanol', 'es'],
  italian: ['italian', 'italiana', 'it'],
  dutch: ['dutch', 'olandeza', 'nederlands', 'nl'],
  polish: ['polish', 'poloneza', 'polski', 'pl'],
};

/** "Engleză (B2)", "English", "EN" → "english". */
export function languageKey(name: string): string {
  const words = flatText(name)
    .split(/[^a-z]+/)
    .filter(Boolean);
  for (const [key, aliases] of Object.entries(LANGUAGE_KEYS)) {
    if (words.some((w) => aliases.includes(w))) return key;
  }
  return words[0] ?? '';
}

const LANGUAGE_RO: Record<string, string> = {
  romanian: 'română',
  english: 'engleză',
  german: 'germană',
  french: 'franceză',
  hungarian: 'maghiară',
  spanish: 'spaniolă',
  italian: 'italiană',
  dutch: 'olandeză',
  polish: 'poloneză',
};

// ---------------------------------------------------------------------------------------------
// The score

export interface MatchProfile {
  skills: Pick<ParsedSkill, 'canonical'>[];
  experience: Experience[];
  languages: Language[];
  preferences: Preferences;
  embedding?: number[];
}

export interface MatchJob {
  title: string;
  seniority?: JobSeniority;
  location: JobLocation;
  requirements?: JobRequirements;
  /** Canonical skills found in the text (used when there are no LLM requirements). */
  skills: string[];
  salary?: Salary;
  embedding?: number[];
}

/** Your closest skill to a job skill, with its similarity (0–1), if any. */
export type SimilarSkill = (jobSkill: string) => { skill: string; similarity: number } | undefined;

export interface MatchResult {
  score: number;
  breakdown: MatchBreakdown;
  matched: string[];
  partial: PartialSkill[];
  missing: string[];
  matchedNice: string[];
  missingNice: string[];
  blockers: string[];
  capped: boolean;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

const round2 = (n: number) => Math.round(Math.min(Math.max(n, 0), 1) * 100) / 100;

function partialCredit(similarity: number): number {
  return PARTIAL_CREDIT.find((p) => similarity >= p.minSimilarity)?.credit ?? 0;
}

function skillCoverage(required: string[], have: Set<string>, similar?: SimilarSkill) {
  const matched: string[] = [];
  const partial: PartialSkill[] = [];
  const missing: string[] = [];
  let credit = 0;
  for (const skill of required) {
    if (have.has(skill.toLowerCase())) {
      matched.push(skill);
      credit += 1;
      continue;
    }
    const near = similar?.(skill);
    const c = near ? partialCredit(near.similarity) : 0;
    if (near && c > 0) {
      partial.push({ skill, via: near.skill, similarity: round2(near.similarity) });
      credit += c;
    } else {
      missing.push(skill);
    }
  }
  return {
    matched,
    partial,
    missing,
    credit,
    ratio: required.length ? credit / required.length : 0,
  };
}

const LEVEL_ORDER: JobSeniority[] = ['internship', 'junior', 'mid', 'senior', 'lead'];

function levelScore(seniority: JobSeniority | undefined, prefs: Preferences): number {
  if (!seniority) return 0.7;
  if ((prefs.seniority as string[]).includes(seniority)) return 1;
  const wanted = prefs.seniority.map((s) => LEVEL_ORDER.indexOf(s)).filter((i) => i >= 0);
  if (!wanted.length) return 0.7;
  const gap = LEVEL_ORDER.indexOf(seniority) - Math.max(...wanted);
  if (gap < 0) return 0.8; // below what you look for (e.g. internship when you want junior)
  if (gap === 1) return prefs.extendedMode ? 0.6 : 0.3;
  return 0;
}

function locationScore(location: JobLocation, prefs: Preferences): number {
  const wantsRemote =
    prefs.workMode.includes('remote') || prefs.cities.some((c) => /^remote$/i.test(c.trim()));
  const cities = prefs.cities.filter((c) => !/^remote$/i.test(c.trim())).map(flatText);
  const city = location.city ? flatText(location.city) : '';
  const inCity =
    !!city && cities.some((c) => c === city || c.startsWith(city) || city.startsWith(c));
  const mode = location.mode;
  if (mode === 'remote') return wantsRemote ? 1 : 0.5;
  if (inCity) return mode === 'unknown' || prefs.workMode.includes(mode) ? 1 : 0.7;
  const inRomania = flatText(location.country ?? '') === 'romania';
  if (inRomania) return prefs.extendedMode ? 0.6 : 0.4;
  if (!city && !location.country) return 0.5;
  return prefs.extendedMode ? 0.3 : 0.1;
}

/**
 * The posted top of the range, when it is in RON per month and below your minimum (net). Postings
 * usually give gross pay, so a gross maximum under your net minimum is surely too low; other
 * currencies or periods are not compared.
 */
export function salaryBelowMinimum(salary: Salary | undefined, min: number | undefined) {
  if (!min || !salary) return undefined;
  if (!/^(ron|lei)$/i.test(salary.currency?.trim() ?? '')) return undefined;
  if (salary.period && !/month|lun|monthly/i.test(salary.period)) return undefined;
  const top = salary.max ?? salary.min;
  return top !== undefined && top < min ? top : undefined;
}

/**
 * Score 0–100 = 100 · Σ weight · part. Parts are 0–1:
 * must / nice (share of required skills you have, partial credit for close ones), semantic
 * (profile ↔ job embedding), level, location and language. A missing blocking requirement
 * (language, years) caps the score at 60.
 */
export function computeMatch(
  profile: MatchProfile,
  job: MatchJob,
  opts: { weights?: MatchWeights; similar?: SimilarSkill; now?: Date } = {},
): MatchResult {
  const weights = opts.weights ?? DEFAULT_MATCH_WEIGHTS;
  const have = new Set(profile.skills.map((s) => s.canonical.toLowerCase()));
  const req = job.requirements;
  const must = [...new Set(req?.must.length ? req.must : job.skills)];
  const nice = [...new Set(req?.nice ?? [])].filter((s) => !must.includes(s));

  const mustCov = skillCoverage(must, have, opts.similar);
  const niceCov = skillCoverage(nice, have, opts.similar);

  const k = req?.must.length ? SKILL_EVIDENCE.kLlm : SKILL_EVIDENCE.kKeywords;
  const tempered = must.length
    ? (mustCov.credit + k * SKILL_EVIDENCE.prior) / (must.length + k)
    : undefined;

  const cos =
    profile.embedding?.length && job.embedding?.length
      ? cosineSimilarity(profile.embedding, job.embedding)
      : NaN;
  // Without embeddings: the skills share, else the prior (never a full mark by default).
  const semantic = Number.isNaN(cos)
    ? (tempered ?? SKILL_EVIDENCE.prior)
    : (cos - SEMANTIC_RANGE.low) / (SEMANTIC_RANGE.high - SEMANTIC_RANGE.low);
  const mustScore = tempered ?? semantic;
  // No nice-to-have list: how close the job is overall stands in for it.
  const niceScore = nice.length ? niceCov.ratio : semantic;

  const blockers: string[] = [];
  const spoken = new Set(profile.languages.map((l) => languageKey(l.name)));
  const required = [...new Set((req?.languages ?? []).map(languageKey).filter(Boolean))];
  const missingLanguages = required.filter((l) => !spoken.has(l));
  for (const l of missingLanguages) blockers.push(`Cere limba ${LANGUAGE_RO[l] ?? l}`);
  const language = required.length ? 1 - missingLanguages.length / required.length : 1;

  const years = experienceYears(profile.experience, opts.now);
  if (req?.minYears && req.minYears >= 1 && years + 0.5 < req.minYears) {
    blockers.push(
      `Cere minim ${req.minYears} ${req.minYears === 1 ? 'an' : 'ani'} de experiență (ai ~${years})`,
    );
  }

  // Technologies you chose to avoid (Preferences.excludeSkills): a required one caps the score.
  const avoid = new Set(
    (profile.preferences.excludeSkills ?? []).map((x) =>
      normalizer.match(x).canonical.toLowerCase(),
    ),
  );
  const avoided = must.filter((x) => avoid.has(x.toLowerCase()));
  if (avoided.length) blockers.push(`Cere ${avoided.join(', ')}, pe care ai ales să le eviți`);

  const below = salaryBelowMinimum(job.salary, profile.preferences.minSalary);
  if (below) blockers.push(`Salariul afișat (până la ${below} RON/lună) e sub minimul tău`);

  const breakdown: MatchBreakdown = {
    must: round2(mustScore),
    nice: round2(niceScore),
    semantic: round2(semantic),
    level: round2(levelScore(job.seniority ?? req?.seniority, profile.preferences)),
    location: round2(locationScore(job.location, profile.preferences)),
    language: round2(language),
  };
  const raw = 100 * MATCH_PARTS.reduce((s, k) => s + weights[k] * breakdown[k], 0);
  const capped = blockers.length > 0 && raw > BLOCKER_CAP;
  const score = Math.round(Math.min(Math.max(capped ? BLOCKER_CAP : raw, 0), 100));

  return {
    score,
    breakdown,
    matched: mustCov.matched,
    partial: [...mustCov.partial, ...niceCov.partial],
    missing: mustCov.missing,
    matchedNice: niceCov.matched,
    missingNice: niceCov.missing,
    blockers,
    capped,
  };
}

/** Plain explanation without the LLM: used when it fails or invents a skill. */
export function templateExplanation(m: MatchResult): string {
  const lines: string[] = [];
  if (m.matched.length)
    lines.push(`Ai ${m.matched.length} din cerințele obligatorii: ${m.matched.join(', ')}.`);
  else lines.push('Nu ai încă niciuna dintre tehnologiile obligatorii cerute explicit.');
  if (m.partial.length) {
    lines.push(`Apropiate: ${m.partial.map((p) => `${p.skill} (ai ${p.via})`).join(', ')}.`);
  }
  if (m.missing.length) lines.push(`Îți lipsesc: ${m.missing.join(', ')}.`);
  if (m.blockers.length)
    lines.push(`${m.blockers.join('; ')}, de aceea scorul e limitat la ${BLOCKER_CAP}.`);
  return lines.join(' ');
}
