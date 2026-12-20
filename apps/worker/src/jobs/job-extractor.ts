import { z } from 'zod';
import {
  JOB_SENIORITIES,
  JOB_WORK_MODES,
  SkillNormalizer,
  extractSkillsFromText,
  flatText,
  type JobRequirements,
  type JobSeniority,
  type JobWorkMode,
} from '@jobmatch/shared';
import type { AiProvider, ChatMessage } from '../ai/ai-provider';

const skillList = z.array(z.string().min(1).max(80)).max(40);

export const LlmRequirementsSchema = z.object({
  must: skillList,
  nice: skillList,
  minYears: z.number().int().min(0).max(30).optional(),
  seniority: z.enum(JOB_SENIORITIES).optional(),
  languages: z.array(z.string().min(1).max(40)).max(10),
});
export type LlmRequirements = z.infer<typeof LlmRequirementsSchema>;

export const LlmPostingSchema = LlmRequirementsSchema.extend({
  title: z.string().min(2).max(200),
  company: z.string().min(1).max(200),
  location: z.string().max(200),
  workMode: z.enum(JOB_WORK_MODES),
});
export type LlmPosting = z.infer<typeof LlmPostingSchema>;

const RULES = `Rules:
- Use only what the text says. Do not invent requirements. Unknown optional fields: leave them out.
- must: technical skills the job requires ("required", "must have", "you have", "cerințe", "necesar").
- nice: skills that are a plus ("nice to have", "bonus", "a plus", "constituie un avantaj").
- Each skill is a short name of one technology, language, framework, tool or concept (e.g. "Node.js", "PostgreSQL", "Docker"), not a sentence. No soft skills.
- minYears: the minimum years of professional experience asked for, if stated.
- seniority: internship | junior | mid | senior | lead, only if the text says it.
- languages: spoken languages required (e.g. "English", "Romanian", "German").`;

const REQUIREMENTS_PROMPT = `You read job descriptions and return ONLY JSON that follows the schema.\n\n${RULES}`;

const POSTING_PROMPT = `You read the text of one job posting (copied from a web page) and return ONLY JSON that follows the schema.

- title: the job title only. company: the hiring company (not the job board).
- location: city and country as written, or "Remote".
- workMode: remote | hybrid | onsite | unknown.
${RULES}`;

const MAX_CHARS = 12_000;

export class ExtractionError extends Error {}

export interface ExtractedRequirements {
  requirements: JobRequirements;
  /** Skills the model named that the text does not contain. */
  dropped: string[];
}

/** Requirement extraction with the local LLM: structured JSON, validated, one repair attempt. */
export class JobExtractor {
  private readonly normalizer = new SkillNormalizer();

  constructor(private readonly ai: AiProvider) {}

  async requirements(title: string, description: string): Promise<ExtractedRequirements> {
    const text = `${title}\n\n${description}`.slice(0, MAX_CHARS);
    const raw = await this.generate(LlmRequirementsSchema, REQUIREMENTS_PROMPT, text);
    return this.ground(raw, text);
  }

  async posting(pageText: string): Promise<{ posting: LlmPosting } & ExtractedRequirements> {
    const text = pageText.slice(0, MAX_CHARS);
    const posting = await this.generate(LlmPostingSchema, POSTING_PROMPT, text);
    const grounded = this.ground(posting, text);
    return { posting, ...grounded };
  }

  /**
   * Keeps a skill only if the text contains it (its name, or any spelling the taxonomy knows),
   * normalizes names to the taxonomy and removes duplicates (must wins over nice).
   */
  ground(raw: LlmRequirements, text: string): ExtractedRequirements {
    const flat = ` ${flatText(text)} `;
    const keywords = new Set(extractSkillsFromText(text));
    const dropped: string[] = [];
    const seen = new Set<string>();
    const pick = (names: string[]) => {
      const out: string[] = [];
      for (const name of names) {
        const { canonical } = this.normalizer.match(name);
        if (!canonical || seen.has(canonical)) continue;
        const present = keywords.has(canonical) || flat.includes(` ${flatText(name)} `);
        if (!present) {
          dropped.push(name);
          continue;
        }
        seen.add(canonical);
        out.push(canonical);
      }
      return out;
    };
    const must = pick(raw.must);
    const nice = pick(raw.nice);
    return {
      requirements: {
        must,
        nice,
        ...(raw.minYears !== undefined ? { minYears: raw.minYears } : {}),
        ...(raw.seniority ? { seniority: raw.seniority as JobSeniority } : {}),
        languages: [...new Set(raw.languages.map((l) => l.trim()).filter(Boolean))],
        source: 'llm',
      },
      dropped,
    };
  }

  private async generate<T extends z.ZodType>(
    schema: T,
    system: string,
    text: string,
  ): Promise<z.infer<T>> {
    const jsonSchema = z.toJSONSchema(schema);
    const messages: ChatMessage[] = [
      { role: 'system', content: system },
      { role: 'user', content: `Text:\n"""\n${text}\n"""` },
    ];
    const first = await this.ai.generateJson({ messages, schema: jsonSchema, temperature: 0.1 });
    const result = validate(schema, first);
    if (result.ok) return result.value;
    const second = await this.ai.generateJson({
      messages: [
        ...messages,
        { role: 'assistant', content: first },
        {
          role: 'user',
          content: `The JSON is not valid (${result.error}). Return the corrected JSON only.`,
        },
      ],
      schema: jsonSchema,
      temperature: 0,
    });
    const retry = validate(schema, second);
    if (retry.ok) return retry.value;
    throw new ExtractionError(`Răspuns invalid de la model: ${retry.error}`);
  }
}

function validate<T extends z.ZodType>(
  schema: T,
  raw: string,
): { ok: true; value: z.infer<T> } | { ok: false; error: string } {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (err) {
    return { ok: false, error: `JSON: ${(err as Error).message}` };
  }
  // Models often send null for "unknown": treat it as absent.
  const cleaned = JSON.parse(JSON.stringify(json, (_k, v) => (v === null ? undefined : v)));
  const r = schema.safeParse(cleaned);
  if (r.success) return { ok: true, value: r.data };
  return {
    ok: false,
    error: r.error.issues
      .slice(0, 10)
      .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('; '),
  };
}

export function toWorkMode(value: string | undefined): JobWorkMode {
  return (JOB_WORK_MODES as readonly string[]).includes(value ?? '')
    ? (value as JobWorkMode)
    : 'unknown';
}
