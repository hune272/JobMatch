import { SKILL_TAXONOMY, type TaxonomySkill } from './taxonomy';

/** Names too ambiguous to look for in free text ("C", "R", "Next", "Testing", …). */
const SKIP_IN_TEXT = new Set([
  'C',
  'R',
  'Next',
  'Shell',
  'sh',
  'Containers',
  'Testing',
  'Embedded',
  'Bull',
  'Elastic',
  'NET',
  'EF',
  'TF',
  'DL',
  'Py',
  'TS',
  'RTK',
  'ASM',
  'Torch',
  'Transformers',
  'Algorithms',
  'Kanban',
  'Oracle',
  'Excel',
  'Unity',
  'Spring',
  'Agile',
]);

/** Common words that count only when written with the capitals of a name ("Go", "Rust"). */
const CASE_SENSITIVE = new Set([
  'Go',
  'Rust',
  'Swift',
  'Ruby',
  'Express',
  'Node',
  'Nest',
  'Dart',
  'Scala',
  'Helm',
  'Flask',
  'Spark',
  'Git',
  'Vite',
  'Zod',
  'Keras',
  'Rails',
  'Scrum',
  'Jest',
  'Jira',
  'Figma',
  // Also ordinary English words: only the product / acronym spelling counts.
  'REST',
  'SOLID',
  'JS',
  'ML',
  'RAG',
  'YOLO',
  'Bootstrap',
  'Postman',
  'Flutter',
  'Celery',
  'Pandas',
  'Bash',
  'Sass',
  'Assembly',
  'Cypress',
  'Playwright',
  'Prisma',
  'Hibernate',
]);

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface Pattern {
  skill: TaxonomySkill;
  re: RegExp;
}

function buildPatterns(taxonomy: TaxonomySkill[]): Pattern[] {
  const out: Pattern[] = [];
  for (const skill of taxonomy) {
    for (const name of [skill.canonical, ...skill.aliases]) {
      if (
        SKIP_IN_TEXT.has(name) ||
        (name.length <= 2 && !['JS', 'ML', 'C#', 'Go'].includes(name))
      ) {
        continue;
      }
      const body = escapeRegExp(name).replace(/\s+/g, '[\\s-]?');
      const flags = CASE_SENSITIVE.has(name) ? 'u' : 'iu';
      out.push({
        skill,
        re: new RegExp(`(?<![\\p{L}\\p{N}+#])${body}(?![\\p{L}\\p{N}+#])`, flags),
      });
    }
  }
  return out;
}

const DEFAULT_PATTERNS = buildPatterns(SKILL_TAXONOMY);

/**
 * Canonical taxonomy skills mentioned in a text (job description), in taxonomy order. Fast and
 * deterministic: used for every job; the LLM later splits them into must / nice.
 */
export function extractSkillsFromText(text: string, taxonomy?: TaxonomySkill[]): string[] {
  const patterns = taxonomy ? buildPatterns(taxonomy) : DEFAULT_PATTERNS;
  const found = new Set<string>();
  for (const { skill, re } of patterns) {
    if (!found.has(skill.canonical) && re.test(text)) found.add(skill.canonical);
  }
  return [...found];
}
