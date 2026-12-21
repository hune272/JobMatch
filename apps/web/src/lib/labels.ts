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

export const JOB_SENIORITY_LABELS = { ...SENIORITY_LABELS, lead: 'Lead' } as const;
export const JOB_WORK_MODE_LABELS = { ...WORK_MODE_LABELS, unknown: 'Nespecificat' } as const;

export const DETECT_LABELS = {
  pending: 'Se caută ATS-ul…',
  detected: 'Detectat',
  not_found: 'ATS negăsit',
  failed: 'Eroare',
} as const;

export const RUN_STATUS_LABELS = {
  running: 'Rulează',
  ok: 'OK',
  partial: 'Parțial',
  failed: 'Eșuat',
  skipped: 'Sărit',
} as const;

/** "acum 3 zile" style relative date. */
export function relativeDate(iso?: string): string {
  if (!iso) return '';
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return 'azi';
  if (days === 1) return 'ieri';
  if (days < 30) return `acum ${days} zile`;
  return new Date(iso).toLocaleDateString('ro-RO');
}

/** "1 an", "2 ani", "20 de ani"; 0 → "fără". */
export function yearsText(n: number) {
  if (n === 0) return 'fără';
  if (n === 1) return '1 an';
  const rest = Math.floor(n) % 100;
  return Number.isInteger(n) && (rest === 0 || rest >= 20) ? `${n} de ani` : `${n} ani`;
}
