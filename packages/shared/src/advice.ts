import { z } from 'zod';
import { JobSummarySchema } from './jobs';
import { EXPLANATION_STATUSES, type MatchBreakdown } from './match-schema';
import type { ParsedResume } from './resume';
import { extractSkillsFromText } from './skills/extract';
import { SKILL_DOCS } from './skills/docs';

/** M4: recommendations, skill gaps, learning plans, the application tracker, saved searches. */

// ---------------------------------------------------------------------------------------------
// Rules

export const RECOMMENDATION_RULES = {
  /** "Aplică acum": high score, recent, no required skill missing, at most 2 nice-to-have. */
  applyNow: { minScore: 60, maxMissingNice: 2, maxAgeDays: 30 },
  /** "Aproape": a good fit (semantic part) where 1–2 required skills are missing. */
  almost: { minScore: 45, minSemantic: 0.5, maxMissing: 2 },
  /** "Companii de urmărit": several good jobs at a company you don't follow. */
  companies: { minScore: 50, minJobs: 2 },
  /** Skill gap: jobs "in your area" (semantic part at least this). */
  gaps: { minSemantic: 0.5 },
  sectionLimit: 20,
} as const;
export type RecommendationRules = typeof RECOMMENDATION_RULES;

/** What the rules need about one scored job. */
export interface ScoredJobFacts {
  jobId: string;
  title: string;
  company: string;
  companyKey: string;
  postedAt?: Date | string;
  firstSeenAt?: Date | string;
  expired?: boolean;
  score: number;
  breakdown: MatchBreakdown;
  missing: string[];
  missingNice: string[];
  capped: boolean;
}

const DAY = 86_400_000;

export function isRecent(job: ScoredJobFacts, now: Date, days: number): boolean {
  const when = job.postedAt ?? job.firstSeenAt;
  if (!when) return false;
  return now.getTime() - new Date(when).getTime() <= days * DAY;
}

export type RecommendationKind = 'applyNow' | 'almost';

export function classifyRecommendation(
  job: ScoredJobFacts,
  now = new Date(),
  rules: RecommendationRules = RECOMMENDATION_RULES,
): RecommendationKind | null {
  if (job.expired || job.capped) return null;
  const a = rules.applyNow;
  if (
    job.score >= a.minScore &&
    job.missing.length === 0 &&
    job.missingNice.length <= a.maxMissingNice &&
    isRecent(job, now, a.maxAgeDays)
  ) {
    return 'applyNow';
  }
  const b = rules.almost;
  if (
    job.missing.length >= 1 &&
    job.missing.length <= b.maxMissing &&
    job.score >= b.minScore &&
    job.breakdown.semantic >= b.minSemantic
  ) {
    return 'almost';
  }
  return null;
}

export interface CompanyToWatch {
  company: string;
  companyKey: string;
  jobs: number;
  bestScore: number;
  topJobs: Array<{ id: string; title: string; score: number }>;
}

/** Companies with several good jobs that you don't follow yet, most jobs first. */
export function companiesToWatch(
  jobs: ScoredJobFacts[],
  followedKeys: Set<string>,
  rules: RecommendationRules = RECOMMENDATION_RULES,
): CompanyToWatch[] {
  const byCompany = new Map<string, ScoredJobFacts[]>();
  for (const j of jobs) {
    if (j.expired || j.score < rules.companies.minScore || !j.companyKey) continue;
    if (followedKeys.has(j.companyKey)) continue;
    byCompany.set(j.companyKey, [...(byCompany.get(j.companyKey) ?? []), j]);
  }
  return [...byCompany.entries()]
    .filter(([, list]) => list.length >= rules.companies.minJobs)
    .map(([companyKey, list]) => {
      const sorted = [...list].sort((x, y) => y.score - x.score);
      return {
        company: sorted[0].company,
        companyKey,
        jobs: list.length,
        bestScore: sorted[0].score,
        topJobs: sorted.slice(0, 3).map((j) => ({ id: j.jobId, title: j.title, score: j.score })),
      };
    })
    .sort((x, y) => y.jobs - x.jobs || y.bestScore - x.bestScore)
    .slice(0, rules.sectionLimit);
}

export interface SkillGapCount {
  skill: string;
  /** Relevant jobs that require it. */
  jobs: number;
  /** Jobs where it is the only missing required skill: learning it removes every gap. */
  unlocks: number;
  /** Sum of the scores of those jobs / 100: a gap in good jobs counts more. */
  weight: number;
  sampleJobs: Array<{ id: string; title: string; company: string; score: number }>;
}

/**
 * Missing required skills over the jobs "in your area" (semantic part above the threshold),
 * weighted by the job's score, most valuable first.
 */
export function skillGaps(
  jobs: ScoredJobFacts[],
  rules: RecommendationRules = RECOMMENDATION_RULES,
): { items: SkillGapCount[]; considered: number } {
  const relevant = jobs.filter((j) => !j.expired && j.breakdown.semantic >= rules.gaps.minSemantic);
  const bySkill = new Map<string, SkillGapCount & { all: ScoredJobFacts[] }>();
  for (const j of relevant) {
    for (const skill of new Set(j.missing)) {
      const g = bySkill.get(skill) ?? {
        skill,
        jobs: 0,
        unlocks: 0,
        weight: 0,
        sampleJobs: [],
        all: [],
      };
      g.jobs += 1;
      g.weight += j.score / 100;
      if (j.missing.length === 1) g.unlocks += 1;
      g.all.push(j);
      bySkill.set(skill, g);
    }
  }
  const items = [...bySkill.values()]
    .map(({ all, ...g }) => ({
      ...g,
      weight: Math.round(g.weight * 100) / 100,
      sampleJobs: [...all]
        .sort((x, y) => y.score - x.score)
        .slice(0, 3)
        .map((j) => ({ id: j.jobId, title: j.title, company: j.company, score: j.score })),
    }))
    .sort((x, y) => y.weight - x.weight || y.unlocks - x.unlocks || x.skill.localeCompare(y.skill));
  return { items, considered: relevant.length };
}

// ---------------------------------------------------------------------------------------------
// Recommendations API

export const RecommendationJobSchema = JobSummarySchema.extend({
  /** Required skills to learn for this job ("Aproape"). */
  toLearn: z.array(z.string()),
  missingNice: z.array(z.string()),
});
export type RecommendationJob = z.infer<typeof RecommendationJobSchema>;

export const CompanyToWatchSchema = z.object({
  company: z.string(),
  companyKey: z.string(),
  jobs: z.number().int(),
  bestScore: z.number().int(),
  topJobs: z.array(z.object({ id: z.string(), title: z.string(), score: z.number().int() })),
});

export const RecommendationsResponseSchema = z.object({
  applyNow: z.array(RecommendationJobSchema),
  almost: z.array(RecommendationJobSchema),
  companies: z.array(CompanyToWatchSchema),
  /** Scored active jobs these sections come from. */
  scored: z.number().int(),
});
export type RecommendationsResponse = z.infer<typeof RecommendationsResponseSchema>;

// ---------------------------------------------------------------------------------------------
// Skill gaps and learning

export const LEARNING_STATUSES = ['to-learn', 'learning', 'learned'] as const;
export type LearningStatus = (typeof LEARNING_STATUSES)[number];

export const SkillGapSchema = z.object({
  skill: z.string(),
  jobs: z.number().int(),
  unlocks: z.number().int(),
  weight: z.number(),
  sampleJobs: z.array(
    z.object({ id: z.string(), title: z.string(), company: z.string(), score: z.number().int() }),
  ),
  status: z.enum(LEARNING_STATUSES).optional(),
});
export type SkillGap = z.infer<typeof SkillGapSchema>;

export const SkillGapsResponseSchema = z.object({
  items: z.array(SkillGapSchema),
  /** Relevant jobs counted (semantic part above the threshold). */
  considered: z.number().int(),
  /** Skills you marked, also those no longer missing. */
  tracked: z.array(z.object({ skill: z.string(), status: z.enum(LEARNING_STATUSES) })),
});
export type SkillGapsResponse = z.infer<typeof SkillGapsResponseSchema>;

export const LearningPatchSchema = z.object({ status: z.enum(LEARNING_STATUSES) }).strict();
export type LearningPatch = z.infer<typeof LearningPatchSchema>;

export const LearningResourceSchema = z.object({ title: z.string(), url: z.string() });
export type LearningResource = z.infer<typeof LearningResourceSchema>;

/** What the LLM writes for a plan (the resources come from SKILL_DOCS, never from the LLM). */
export const LlmLearningPlanSchema = z.object({
  steps: z.array(z.string().min(10).max(300)).min(3).max(6),
  project: z.object({
    title: z.string().min(5).max(120),
    description: z.string().min(40).max(900),
  }),
});
export type LlmLearningPlan = z.infer<typeof LlmLearningPlanSchema>;

export const LearningPlanSchema = z.object({
  skill: z.string(),
  status: z.enum(LEARNING_STATUSES).optional(),
  resources: z.array(LearningResourceSchema),
  steps: z.array(z.string()).optional(),
  project: z
    .object({ title: z.string(), description: z.string(), buildsOn: z.array(z.string()) })
    .optional(),
  planStatus: z.enum(EXPLANATION_STATUSES),
  planSource: z.enum(['llm', 'template']).optional(),
  /** True when the skill is already in your profile. */
  inProfile: z.boolean(),
});
export type LearningPlan = z.infer<typeof LearningPlanSchema>;

export function skillResources(skill: string): LearningResource[] {
  const doc = SKILL_DOCS[skill];
  return doc ? [doc] : [];
}

/** Profile projects and experience that use skills close to this one: the plan builds on them. */
export function buildsOn(profile: ParsedResume, limit = 2): string[] {
  const own = new Set(profile.skills.map((s) => s.canonical));
  return profile.projects
    .map((p) => ({
      name: p.name,
      n: [...p.tech, ...extractSkillsFromText(p.description)].filter((t) => own.has(t)).length,
    }))
    .sort((a, b) => b.n - a.n)
    .slice(0, limit)
    .map((p) => p.name);
}

/** Without the LLM (or when its answer is rejected). */
export function templateLearningPlan(skill: string, profile: ParsedResume): LlmLearningPlan {
  const base = buildsOn(profile, 1)[0];
  return {
    steps: [
      `Parcurge ghidul de început din documentația oficială ${skill} și notează conceptele de bază.`,
      `Fă exemplele din documentație într-un repo nou, cu commituri mici.`,
      `Folosește ${skill} într-o funcționalitate mică dintr-un proiect pe care îl ai deja.`,
      `Scrie un README scurt cu ce ai făcut și ce ai învățat, apoi adaugă proiectul în CV.`,
    ],
    project: {
      title: base ? `${base} + ${skill}` : `Proiect demonstrativ cu ${skill}`,
      description: base
        ? `Extinde proiectul „${base}” cu o funcționalitate construită cu ${skill}, cu teste și un README care explică alegerile.`
        : `O aplicație mică, publicată pe GitHub, care folosește ${skill} pentru o problemă concretă, cu teste și un README.`,
    },
  };
}

export const LEARNING_PLAN_JOB = 'learning.plan';
export const LearningPlanJobSchema = z.object({ userId: z.string(), skill: z.string().min(1) });
export type LearningPlanJob = z.infer<typeof LearningPlanJobSchema>;

// ---------------------------------------------------------------------------------------------
// Applications (tracker)

export const APPLICATION_STATUSES = ['saved', 'applied', 'interview', 'offer', 'rejected'] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

const isoDate = z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'Dată invalidă');

export const ApplicationCreateSchema = z
  .object({
    jobId: z.string().min(1),
    status: z.enum(APPLICATION_STATUSES).default('saved'),
    notes: z.string().max(5000).optional(),
  })
  .strict();
export type ApplicationCreate = z.infer<typeof ApplicationCreateSchema>;
export type ApplicationCreateInput = z.input<typeof ApplicationCreateSchema>;

export const ApplicationPatchSchema = z
  .object({
    status: z.enum(APPLICATION_STATUSES).optional(),
    notes: z.string().max(5000).optional(),
    appliedAt: isoDate.nullable().optional(),
    /** Next step (interview date, follow-up). */
    nextAt: isoDate.nullable().optional(),
  })
  .strict()
  .refine((p) => Object.keys(p).length > 0, 'Nimic de schimbat');
export type ApplicationPatch = z.infer<typeof ApplicationPatchSchema>;

export const TailorHighlightSchema = z.object({
  kind: z.enum(['experience', 'project']),
  name: z.string(),
  /** Job skills it shows. */
  skills: z.array(z.string()),
});
export type TailorHighlight = z.infer<typeof TailorHighlightSchema>;

export const TailorSchema = z.object({
  /** Skills you have that the job asks for: put them first. */
  skillsFirst: z.array(z.string()),
  /** Experience and projects to put in front. */
  highlights: z.array(TailorHighlightSchema),
  /** Short advice (LLM, checked; or a template). */
  tips: z.array(z.string()),
  /** Required skills you don't have: never claim them. */
  doNotClaim: z.array(z.string()),
});
export type Tailor = z.infer<typeof TailorSchema>;

export const ApplicationSchema = z.object({
  id: z.string(),
  jobId: z.string(),
  /** Null when the job was removed. */
  job: JobSummarySchema.nullable(),
  status: z.enum(APPLICATION_STATUSES),
  notes: z.string(),
  appliedAt: z.string().optional(),
  nextAt: z.string().optional(),
  history: z.array(z.object({ status: z.enum(APPLICATION_STATUSES), at: z.string() })),
  tailor: TailorSchema.optional(),
  tailorStatus: z.enum(EXPLANATION_STATUSES),
  tailorSource: z.enum(['llm', 'template']).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Application = z.infer<typeof ApplicationSchema>;

export const APPLICATION_TAILOR_JOB = 'application.tailor';
export const ApplicationTailorJobSchema = z.object({
  userId: z.string(),
  applicationId: z.string(),
});
export type ApplicationTailorJob = z.infer<typeof ApplicationTailorJobSchema>;

/**
 * The part of the CV advice that needs no LLM: which of your skills to put first and which
 * experience / projects show the job's skills. Only things already in the profile.
 */
export function tailorBase(
  profile: ParsedResume,
  job: { must: string[]; nice: string[]; skills: string[] },
  limit = 3,
): Omit<Tailor, 'tips'> {
  const own = new Map(profile.skills.map((s) => [s.canonical.toLowerCase(), s.canonical]));
  const wanted = [...new Set([...job.must, ...job.nice, ...job.skills])];
  const skillsFirst = wanted.map((s) => own.get(s.toLowerCase())).filter((s): s is string => !!s);
  const wantedSet = new Set(wanted.map((s) => s.toLowerCase()));
  const shows = (text: string, tech: string[] = []) =>
    [...new Set([...tech, ...extractSkillsFromText(text)])].filter(
      (s) => wantedSet.has(s.toLowerCase()) && own.has(s.toLowerCase()),
    );
  const candidates: TailorHighlight[] = [
    ...profile.experience.map((e) => ({
      kind: 'experience' as const,
      name: e.company ? `${e.title} – ${e.company}` : e.title,
      skills: shows(e.bullets.join('\n')),
    })),
    ...profile.projects.map((p) => ({
      kind: 'project' as const,
      name: p.name,
      skills: shows(p.description, p.tech),
    })),
  ];
  const highlights = candidates
    .filter((c) => c.skills.length > 0)
    .sort((a, b) => b.skills.length - a.skills.length)
    .slice(0, limit);
  const doNotClaim = job.must.filter((s) => !own.has(s.toLowerCase()));
  return { skillsFirst, highlights, doNotClaim };
}

export function templateTips(base: Omit<Tailor, 'tips'>): string[] {
  const tips: string[] = [];
  if (base.skillsFirst.length) {
    tips.push(`Pune primele în lista de skilluri: ${base.skillsFirst.slice(0, 6).join(', ')}.`);
  }
  for (const h of base.highlights.slice(0, 2)) {
    tips.push(`Mută „${h.name}” mai sus și scrie explicit că ai folosit ${h.skills.join(', ')}.`);
  }
  if (base.doNotClaim.length) {
    tips.push(
      `Nu trece în CV ${base.doNotClaim.join(', ')}; poți spune în scrisoare că înveți acum.`,
    );
  }
  return tips;
}

// ---------------------------------------------------------------------------------------------
// Saved searches

export const ALERT_FREQUENCIES = ['none', 'daily', 'weekly'] as const;
export type AlertFrequency = (typeof ALERT_FREQUENCIES)[number];

/** The /joburi filters as they are in the URL (strings), validated again when used. */
const FiltersSchema = z.record(z.string().max(40), z.string().max(500));

export const SavedSearchCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    filters: FiltersSchema,
    alertFrequency: z.enum(ALERT_FREQUENCIES).default('none'),
  })
  .strict();
export type SavedSearchCreate = z.infer<typeof SavedSearchCreateSchema>;
export type SavedSearchCreateInput = z.input<typeof SavedSearchCreateSchema>;

export const SavedSearchPatchSchema = z
  .object({ alertFrequency: z.enum(ALERT_FREQUENCIES), name: z.string().trim().min(1).max(80) })
  .partial()
  .strict();
export type SavedSearchPatch = z.infer<typeof SavedSearchPatchSchema>;

export const SavedSearchSchema = z.object({
  id: z.string(),
  name: z.string(),
  filters: FiltersSchema,
  alertFrequency: z.enum(ALERT_FREQUENCIES),
  lastRunAt: z.string().optional(),
  /** Jobs found since you last opened it. */
  newCount: z.number().int(),
  createdAt: z.string(),
});
export type SavedSearch = z.infer<typeof SavedSearchSchema>;

export const ALERTS_QUEUE = 'alerts';
export const ALERTS_RUN_JOB = 'alerts.run';
