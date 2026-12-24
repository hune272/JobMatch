import { SkillNormalizer } from './skills/normalize';
import type { JobListQuery } from './jobs';

const normalizer = new SkillNormalizer();

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Matches "cluj" to "Cluj-Napoca" and ignores case / accents written or not. */
function looseRegExp(text: string) {
  const body = escapeRegExp(text.trim())
    .replace(/[aăâ]/gi, '[aăâ]')
    .replace(/[iî]/gi, '[iî]')
    .replace(/[sș]/gi, '[sșş]')
    .replace(/[tț]/gi, '[tțţ]')
    .replace(/\\?[-\s]+/g, '[-\\s]*');
  return new RegExp(body, 'i');
}

/** Mongo filter and sort for GET /jobs (the active, not duplicated jobs by default). */
export function buildJobQuery(q: JobListQuery) {
  const filter: Record<string, unknown> = {
    duplicateOf: { $exists: false },
    importStatus: { $nin: ['importing', 'failed'] },
  };
  if (!q.includeExpired) filter.expired = false;
  if (q.q) filter.$text = { $search: q.q };
  if (q.city) filter['location.city'] = looseRegExp(q.city);
  if (q.remote) filter['location.mode'] = q.remote;
  if (q.seniority) filter.seniority = q.seniority;
  if (q.skills?.length) {
    filter.skills = { $all: [...new Set(q.skills.map((s) => normalizer.match(s).canonical))] };
  }
  if (q.source) filter.source = q.source;
  if (q.company) filter.company = looseRegExp(q.company);
  if (q.postedAfter) filter.postedAt = { $gte: new Date(q.postedAfter) };
  // 'salariu dacă există': jobs without numbers are left out once a minimum is asked for.
  if (q.minSalary !== undefined) {
    filter.$or = [
      { 'salary.max': { $gte: q.minSalary } },
      { 'salary.max': { $exists: false }, 'salary.min': { $gte: q.minSalary } },
    ];
  }

  const sort: Record<string, 1 | -1> =
    q.sort === 'company'
      ? { company: 1, postedAt: -1, _id: -1 }
      : { postedAt: -1, firstSeenAt: -1, _id: -1 };
  return { filter, sort, skip: (q.page - 1) * q.pageSize, limit: q.pageSize };
}
