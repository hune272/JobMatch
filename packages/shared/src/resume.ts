import { z } from 'zod';

export const SKILL_CATEGORIES = [
  'language',
  'framework',
  'library',
  'database',
  'cloud',
  'devops',
  'tool',
  'concept',
  'domain',
  'other',
] as const;
export const SkillCategorySchema = z.enum(SKILL_CATEGORIES);
export type SkillCategory = z.infer<typeof SkillCategorySchema>;

export const SkillLevelSchema = z.enum(['beginner', 'intermediate', 'advanced']);
export type SkillLevel = z.infer<typeof SkillLevelSchema>;

const text = (max = 300) => z.string().trim().max(max);
const optionalText = (max = 100) => text(max).optional();

/** A skill after normalization: `canonical` comes from the taxonomy (or the cleaned name). */
export const ParsedSkillSchema = z.object({
  name: text(100).min(1),
  canonical: text(100).min(1),
  category: SkillCategorySchema,
  level: SkillLevelSchema.optional(),
  years: z.number().min(0).max(50).optional(),
  /** Short quote from the CV that shows the skill. */
  evidence: text(400),
  /** false when the skill is not in the taxonomy (kept, but flagged). */
  known: z.boolean(),
});
export type ParsedSkill = z.infer<typeof ParsedSkillSchema>;

export const ExperienceSchema = z.object({
  title: text(150).min(1),
  company: text(150),
  start: optionalText(),
  end: optionalText(),
  bullets: z.array(text(500)).max(30).default([]),
});
export type Experience = z.infer<typeof ExperienceSchema>;

export const ProjectSchema = z.object({
  name: text(150).min(1),
  description: text(1000).default(''),
  tech: z.array(text(100)).max(40).default([]),
});
export type Project = z.infer<typeof ProjectSchema>;

export const EducationSchema = z.object({
  institution: text(200).min(1),
  degree: optionalText(150),
  field: optionalText(150),
  start: optionalText(),
  end: optionalText(),
});
export type Education = z.infer<typeof EducationSchema>;

export const LanguageSchema = z.object({
  name: text(60).min(1),
  level: text(60).default(''),
});
export type Language = z.infer<typeof LanguageSchema>;

export const ParsedResumeSchema = z.object({
  skills: z.array(ParsedSkillSchema).max(300).default([]),
  experience: z.array(ExperienceSchema).max(50).default([]),
  projects: z.array(ProjectSchema).max(50).default([]),
  education: z.array(EducationSchema).max(20).default([]),
  languages: z.array(LanguageSchema).max(20).default([]),
  targetRoles: z.array(text(100)).max(20).default([]),
});
export type ParsedResume = z.infer<typeof ParsedResumeSchema>;

/**
 * What the LLM must return. Same shape as ParsedResume, but skills carry no `canonical` / `known`
 * (the normalizer adds them) and every skill must quote its evidence.
 */
export const LlmResumeSchema = z.object({
  skills: z
    .array(
      z.object({
        name: z.string().min(1),
        category: SkillCategorySchema,
        level: SkillLevelSchema.optional(),
        years: z.number().min(0).max(50).optional(),
        evidence: z.string().min(1),
      }),
    )
    .default([]),
  experience: z.array(ExperienceSchema).default([]),
  projects: z.array(ProjectSchema).default([]),
  education: z.array(EducationSchema).default([]),
  languages: z.array(LanguageSchema).default([]),
  targetRoles: z.array(z.string()).default([]),
});
export type LlmResume = z.infer<typeof LlmResumeSchema>;

export const RESUME_STATUSES = ['uploaded', 'parsing', 'parsed', 'confirmed', 'failed'] as const;
export const ResumeStatusSchema = z.enum(RESUME_STATUSES);
export type ResumeStatus = z.infer<typeof ResumeStatusSchema>;

export const RESUME_MAX_BYTES = 5 * 1024 * 1024;
export const RESUME_MIME_TYPES = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
} as const;

export const ResumeSchema = z.object({
  id: z.string(),
  version: z.number().int().positive(),
  fileName: z.string(),
  mimeType: z.string(),
  size: z.number().int(),
  status: ResumeStatusSchema,
  error: z.string().optional(),
  parsed: ParsedResumeSchema.optional(),
  parseMs: z.number().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  confirmedAt: z.string().optional(),
});
export type Resume = z.infer<typeof ResumeSchema>;

export const ResumeStatusResponseSchema = ResumeSchema.pick({
  id: true,
  version: true,
  status: true,
  error: true,
  parseMs: true,
});
export type ResumeStatusResponse = z.infer<typeof ResumeStatusResponseSchema>;

export const WORK_MODES = ['remote', 'hybrid', 'onsite'] as const;
export const SENIORITIES = ['internship', 'junior', 'mid', 'senior'] as const;

export const PreferencesSchema = z.object({
  cities: z.array(text(80).min(1)).max(20),
  workMode: z.array(z.enum(WORK_MODES)).max(3),
  seniority: z.array(z.enum(SENIORITIES)).max(4),
  minSalary: z.number().int().min(0).optional(),
  languages: z.array(text(60).min(1)).max(10),
  excludeSkills: z.array(text(100).min(1)).max(50),
  /** "Mod extins": also mid-level, other cities, remote Europe, related roles, lower score threshold. */
  extendedMode: z.boolean(),
});
export type Preferences = z.infer<typeof PreferencesSchema>;
export const PreferencesPatchSchema = PreferencesSchema.partial();
export type PreferencesPatch = z.infer<typeof PreferencesPatchSchema>;

export const DEFAULT_PREFERENCES: Preferences = {
  cities: ['Cluj-Napoca', 'Remote'],
  workMode: ['remote', 'hybrid', 'onsite'],
  seniority: ['internship', 'junior'],
  languages: ['română', 'engleză'],
  excludeSkills: [],
  extendedMode: false,
};

export const ProfileSchema = z.object({
  resume: ResumeSchema.nullable(),
  preferences: PreferencesSchema,
});
export type Profile = z.infer<typeof ProfileSchema>;

export const RESUME_QUEUE = 'resume';
export const RESUME_PARSE_JOB = 'resume.parse';
export const ResumeParseJobSchema = z.object({ resumeId: z.string().min(1) });
export type ResumeParseJob = z.infer<typeof ResumeParseJobSchema>;

/**
 * Removes null / undefined values recursively. MongoDB stores `undefined` as `null`, which the
 * schemas above reject, so values are compacted before they are written and after they are read.
 */
export function compact<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => compact(v)) as T;
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, v]) => v !== null && v !== undefined)
        .map(([k, v]) => [k, compact(v)]),
    ) as T;
  }
  return value;
}
