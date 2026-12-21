import { z } from 'zod';

/** Match schemas only (no imports from jobs.ts, which uses MatchBriefSchema). */

const unit = z.number().min(0).max(1);

export const MatchBreakdownSchema = z.object({
  must: unit,
  nice: unit,
  semantic: unit,
  level: unit,
  location: unit,
  language: unit,
});
export type MatchBreakdown = z.infer<typeof MatchBreakdownSchema>;

export const PartialSkillSchema = z.object({
  /** The job's skill. */
  skill: z.string(),
  /** Your closest skill. */
  via: z.string(),
  similarity: z.number(),
});
export type PartialSkill = z.infer<typeof PartialSkillSchema>;

export const EXPLANATION_STATUSES = ['none', 'pending', 'ready', 'failed'] as const;
export type ExplanationStatus = (typeof EXPLANATION_STATUSES)[number];

export const MatchSchema = z.object({
  jobId: z.string(),
  resumeVersion: z.number().int(),
  score: z.number().int().min(0).max(100),
  breakdown: MatchBreakdownSchema,
  weights: MatchBreakdownSchema,
  /** Required (must) skills you have. */
  matched: z.array(z.string()),
  /** Job skills you don't have but have something close to. */
  partial: z.array(PartialSkillSchema),
  /** Required skills you don't have. */
  missing: z.array(z.string()),
  matchedNice: z.array(z.string()),
  missingNice: z.array(z.string()),
  /** Why the score is capped (language, years). */
  blockers: z.array(z.string()),
  capped: z.boolean(),
  explanation: z.string().optional(),
  explanationStatus: z.enum(EXPLANATION_STATUSES),
  computedAt: z.string(),
});
export type Match = z.infer<typeof MatchSchema>;

/** What a job card shows. */
export const MatchBriefSchema = MatchSchema.pick({
  score: true,
  matched: true,
  missing: true,
  capped: true,
});
export type MatchBrief = z.infer<typeof MatchBriefSchema>;

export const SemanticSearchSchema = z
  .object({
    /** Free text ("backend node junior"); without it the search uses your profile. */
    query: z.string().trim().min(2).max(500).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    includeExpired: z.boolean().optional(),
  })
  .strict();
export type SemanticSearch = z.infer<typeof SemanticSearchSchema>;
export type SemanticSearchInput = z.input<typeof SemanticSearchSchema>;
