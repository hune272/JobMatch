import type { ParsedSkill, SkillCategory, SkillLevel } from '../resume';
import { SKILL_TAXONOMY, type TaxonomySkill } from './taxonomy';

/**
 * Matching key: case-insensitive, ignores spaces and punctuation, but keeps the characters
 * that make a skill different ("C#" vs "C", "C++" vs "C", ".NET" vs "NET" all stay distinct
 * where it matters through explicit aliases).
 */
export function skillKey(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/c\s*#/g, 'csharp')
    .replace(/c\s*\+\s*\+/g, 'cplusplus')
    .replace(/f\s*#/g, 'fsharp')
    .replace(/[^a-z0-9]+/g, '');
}

/** Trims, collapses whitespace and strips wrapping quotes/bullets. */
export function cleanSkillName(name: string): string {
  return name
    .replace(/^[\s•\-*–"'`]+|[\s"'`.,;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface SkillMatch {
  canonical: string;
  category: SkillCategory;
  known: boolean;
}

export class SkillNormalizer {
  private readonly index = new Map<string, TaxonomySkill>();

  constructor(taxonomy: TaxonomySkill[] = SKILL_TAXONOMY) {
    for (const skill of taxonomy) {
      for (const name of [skill.canonical, ...skill.aliases]) {
        const key = skillKey(name);
        if (key && !this.index.has(key)) this.index.set(key, skill);
      }
    }
  }

  /** Maps a raw name to its canonical skill; unknown names are kept (cleaned) and flagged. */
  match(rawName: string, fallbackCategory: SkillCategory = 'other'): SkillMatch {
    const cleaned = cleanSkillName(rawName);
    const hit = this.index.get(skillKey(cleaned));
    if (hit) return { canonical: hit.canonical, category: hit.category, known: true };
    return { canonical: cleaned, category: fallbackCategory, known: false };
  }

  /**
   * Normalizes a list of skills and merges duplicates (same canonical): keeps the first
   * evidence, the highest level and the most years.
   */
  normalizeAll(
    skills: Array<{
      name: string;
      category?: SkillCategory;
      level?: SkillLevel;
      years?: number;
      evidence: string;
    }>,
  ): ParsedSkill[] {
    const order: SkillLevel[] = ['beginner', 'intermediate', 'advanced'];
    const byCanonical = new Map<string, ParsedSkill>();
    for (const s of skills) {
      const name = cleanSkillName(s.name);
      if (!name) continue;
      const m = this.match(name, s.category);
      const key = skillKey(m.canonical);
      const prev = byCanonical.get(key);
      if (!prev) {
        byCanonical.set(key, {
          name,
          canonical: m.canonical,
          category: m.category,
          level: s.level,
          years: s.years,
          evidence: s.evidence.trim(),
          known: m.known,
        });
        continue;
      }
      if (s.level && (!prev.level || order.indexOf(s.level) > order.indexOf(prev.level))) {
        prev.level = s.level;
      }
      if (s.years !== undefined && (prev.years === undefined || s.years > prev.years)) {
        prev.years = s.years;
      }
      if (!prev.evidence && s.evidence) prev.evidence = s.evidence.trim();
    }
    return [...byCanonical.values()];
  }
}
