import type { ResumeStatus, SkillCategory, SkillLevel } from '@jobmatch/shared';

export const CATEGORY_LABELS: Record<SkillCategory, string> = {
  language: 'Limbaje',
  framework: 'Framework-uri',
  library: 'Biblioteci',
  database: 'Baze de date',
  cloud: 'Cloud',
  devops: 'DevOps',
  tool: 'Unelte',
  concept: 'Concepte',
  domain: 'Domeniu',
  other: 'Altele',
};

export const LEVEL_LABELS: Record<SkillLevel, string> = {
  beginner: 'Începător',
  intermediate: 'Intermediar',
  advanced: 'Avansat',
};

export const STATUS_LABELS: Record<ResumeStatus, string> = {
  uploaded: 'Încărcat, în coadă',
  parsing: 'Se analizează…',
  parsed: 'Analizat – de verificat',
  confirmed: 'Confirmat',
  failed: 'Eșuat',
};

export const WORK_MODE_LABELS = { remote: 'Remote', hybrid: 'Hibrid', onsite: 'La birou' } as const;
export const SENIORITY_LABELS = {
  internship: 'Internship',
  junior: 'Junior',
  mid: 'Mid-level',
  senior: 'Senior',
} as const;
