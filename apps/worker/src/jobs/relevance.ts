import {
  DEFAULT_PREFERENCES,
  flatText,
  type JobLocation,
  type JobSeniority,
  type Preferences,
} from '@jobmatch/shared';

/** Titles of tech roles (English, German, Romanian). Others need several tech skills to count. */
const TECH_TITLE =
  /\b(develop|engineer|programm|software|data|devops|sre|qa|test|automation|frontend|front-end|backend|back-end|full[ -]?stack|web|mobile|ios|android|cloud|platform|machine learning|ml|ai|security|cyber|it|intern|trainee|entwickler|informatik|dezvoltator|programator|inginer)/i;

export interface RelevanceInput {
  title?: string;
  seniority?: JobSeniority;
  location: JobLocation;
  skills: string[];
}

/**
 * Is a job worth the LLM (about a minute on CPU)? Only jobs that could suit you: not senior or
 * lead (mid only in extended mode), remote, in Romania or in one of your cities (any location in
 * extended mode), with a tech title (or at least 4 tech skills).
 */
export function isRelevant(
  job: RelevanceInput,
  prefs: Partial<Preferences> = DEFAULT_PREFERENCES,
): boolean {
  const extended = prefs.extendedMode ?? false;
  if (!job.skills.length) return false;
  if (job.title !== undefined && !TECH_TITLE.test(job.title) && job.skills.length < 4) return false;
  if (job.seniority === 'senior' || job.seniority === 'lead') return false;
  if (job.seniority === 'mid' && !extended) return false;
  if (extended) return true;
  const { mode, city, country } = job.location;
  if (mode === 'remote') return true;
  if (country && flatText(country) === 'romania') return true;
  const cities = (prefs.cities ?? DEFAULT_PREFERENCES.cities).map(flatText);
  return !!city && cities.includes(flatText(city));
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** The text a job is embedded from (also used for dedup of reposts). */
export function jobEmbeddingText(job: {
  title: string;
  company: string;
  skills: string[];
  description: string;
}) {
  return [job.title, job.company, job.skills.join(', '), job.description.slice(0, 2000)]
    .filter(Boolean)
    .join('\n');
}
