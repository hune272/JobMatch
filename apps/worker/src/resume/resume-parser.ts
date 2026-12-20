import { z } from 'zod';
import {
  LlmResumeSchema,
  ParsedResumeSchema,
  SkillNormalizer,
  type LlmResume,
  type ParsedResume,
} from '@jobmatch/shared';
import type { AiProvider, ChatMessage } from '../ai/ai-provider';

const SYSTEM_PROMPT = `Ești un extractor de date din CV-uri. Primești textul unui CV și returnezi DOAR JSON conform schemei.

Reguli stricte:
- Nu inventa nimic. Folosește numai informații care apar explicit în text. Dacă ceva lipsește, lasă lista goală sau omite câmpul opțional.
- skills: fiecare tehnologie, limbaj, framework, bază de date, unealtă sau concept tehnic menționat. Pentru fiecare skill, "evidence" este un citat scurt, copiat exact din CV (max 150 de caractere), care arată skillul.
- category: language | framework | library | database | cloud | devops | tool | concept | domain | other.
- level (beginner | intermediate | advanced) și years doar dacă reies clar din text (ani de experiență, durata joburilor sau formulări explicite). Altfel omite-le.
- experience: fiecare job sau internship; "title" doar rolul, "company" doar firma; bullets copiate sau rezumate fidel din CV; start/end exact cum apar în text (nu adăuga luni sau zile care nu sunt scrise).
- projects: proiectele menționate, cu tehnologiile lor în "tech".
- education, languages (limbi vorbite, cu nivelul din CV), targetRoles (rolurile dorite, doar dacă sunt scrise în CV).
- Păstrează limba originală a textului din CV.`;

export type ParseFailure = { stage: 'json' | 'schema'; message: string };

export class ResumeParseError extends Error {}

/** Lower-case, accents stripped, whitespace collapsed: used for "does this quote exist" checks. */
function flat(s: string) {
  return s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function validate(
  raw: string,
): { ok: true; value: LlmResume } | { ok: false; error: ParseFailure } {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (err) {
    return { ok: false, error: { stage: 'json', message: (err as Error).message } };
  }
  const result = LlmResumeSchema.safeParse(json);
  if (!result.success) {
    const message = result.error.issues
      .slice(0, 15)
      .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('; ');
    return { ok: false, error: { stage: 'schema', message } };
  }
  return { ok: true, value: result.data };
}

export interface ParseResult {
  parsed: ParsedResume;
  /** Skills dropped because neither their evidence nor their name appears in the CV. */
  dropped: string[];
  repaired: boolean;
}

export class ResumeParser {
  private readonly schema = z.toJSONSchema(LlmResumeSchema);

  constructor(
    private readonly ai: AiProvider,
    private readonly normalizer = new SkillNormalizer(),
  ) {}

  async parse(cvText: string): Promise<ParseResult> {
    const messages: ChatMessage[] = [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: `Textul CV-ului:\n"""\n${cvText}\n"""` },
    ];
    const first = await this.ai.generateJson({ messages, schema: this.schema, temperature: 0.1 });
    let result = validate(first);
    let repaired = false;

    if (!result.ok) {
      // One repair attempt: show the model its answer and what was wrong with it.
      repaired = true;
      const retry = await this.ai.generateJson({
        schema: this.schema,
        temperature: 0,
        messages: [
          ...messages,
          { role: 'assistant', content: first.slice(0, 20_000) },
          {
            role: 'user',
            content: `Răspunsul nu respectă schema (${result.error.stage}): ${result.error.message}. Returnează din nou tot JSON-ul, corectat, fără alt text și fără să inventezi date.`,
          },
        ],
      });
      result = validate(retry);
      if (!result.ok) {
        throw new ResumeParseError(
          `Modelul nu a returnat un JSON valid după o reîncercare (${result.error.stage}: ${result.error.message})`,
        );
      }
    }
    return { ...this.ground(result.value, cvText), repaired };
  }

  /**
   * Keeps only skills backed by the CV: the quoted evidence must appear in the text, or at least
   * the skill name must (then the CV line that contains it becomes the evidence).
   */
  private ground(llm: LlmResume, cvText: string): Omit<ParseResult, 'repaired'> {
    const flatText = flat(cvText);
    const lines = cvText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const dropped: string[] = [];
    const grounded = llm.skills.flatMap((s) => {
      const evidence = s.evidence.trim();
      if (evidence && flatText.includes(flat(evidence))) return [{ ...s, evidence }];
      const nameRe = new RegExp(
        `(^|[^\\p{L}\\p{N}])${escapeRegExp(flat(s.name))}($|[^\\p{L}\\p{N}])`,
        'u',
      );
      const line = lines.find((l) => nameRe.test(flat(l)));
      if (line) return [{ ...s, evidence: line.slice(0, 200) }];
      dropped.push(s.name);
      return [];
    });
    const parsed = ParsedResumeSchema.parse({
      ...llm,
      skills: this.normalizer.normalizeAll(grounded),
      targetRoles: llm.targetRoles.map((r) => r.trim()).filter(Boolean),
    });
    return { parsed, dropped };
  }
}

/** Text that represents the whole profile for the embedding (used for matching in M3). */
export function profileEmbeddingText(p: ParsedResume): string {
  return [
    p.targetRoles.length ? `Roluri dorite: ${p.targetRoles.join(', ')}` : '',
    `Skilluri: ${p.skills.map((s) => s.canonical).join(', ')}`,
    ...p.experience.map(
      (e) => `Experiență: ${e.title}${e.company ? ` la ${e.company}` : ''}. ${e.bullets.join(' ')}`,
    ),
    ...p.projects.map((pr) => `Proiect: ${pr.name}. ${pr.description} (${pr.tech.join(', ')})`),
    ...p.education.map(
      (e) => `Educație: ${[e.degree, e.field, e.institution].filter(Boolean).join(', ')}`,
    ),
  ]
    .filter(Boolean)
    .join('\n');
}
