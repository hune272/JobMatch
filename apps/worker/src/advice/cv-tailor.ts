import { z } from 'zod';
import {
  extractSkillsFromText,
  tailorBase,
  templateTips,
  type ParsedResume,
  type Tailor,
} from '@jobmatch/shared';
import type { AiProvider, ChatMessage } from '../ai/ai-provider';
import { NEGATION, checkGrounded, sentences } from '../match/grounding';

const TipsSchema = z.object({ tips: z.array(z.string().min(15).max(300)).min(2).max(5) });

const SYSTEM = `Ajuți un candidat să-și adapteze CV-ul pentru un job, FĂRĂ să inventeze nimic.
Scrii NUMAI în limba română. Răspunzi DOAR cu JSON: {"tips": ["...", "..."]}.

Reguli:
- 2–4 sfaturi scurte, la persoana a doua, fiecare o singură propoziție.
- Spui ce să mute mai sus, ce să pună în evidență și cum să formuleze, DOAR din datele primite.
- Tehnologiile din "nu_le_are" nu le are: nu-i spune niciodată să le treacă în CV. Le poți pomeni
  doar ca să spui să NU le treacă sau că le învață acum.
- Nu inventa experiență, ani, cifre, firme, proiecte sau tehnologii. Nu scrie linkuri.`;

export interface TailorInput {
  job: { title: string; company: string; must: string[]; nice: string[]; skills: string[] };
  profile: ParsedResume;
}

export interface TailorResult extends Tailor {
  source: 'llm' | 'template';
  rejected?: string;
}

/** CV advice for one job: what to put first comes from the profile; the LLM only words it. */
export class CvTailor {
  constructor(private readonly ai: AiProvider) {}

  async tailor({ job, profile }: TailorInput): Promise<TailorResult> {
    const base = tailorBase(profile, job);
    const own = profile.skills.map((s) => s.canonical);
    const facts = {
      job: `${job.title} la ${job.company}`,
      skilluri_de_pus_primele: base.skillsFirst,
      de_pus_in_evidenta: base.highlights.map((h) => ({
        ce: h.kind === 'experience' ? `experiența ${h.name}` : `proiectul ${h.name}`,
        arata: h.skills,
      })),
      nu_le_are: base.doNotClaim,
    };
    const messages: ChatMessage[] = [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `Date:\n${JSON.stringify(facts, null, 2)}` },
    ];
    const schema = z.toJSONSchema(TipsSchema);
    let rejected = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      const extra: ChatMessage[] = rejected
        ? [{ role: 'user', content: `Răspunsul anterior nu e bun: ${rejected}. Scrie-l din nou.` }]
        : [];
      let tips: string[];
      try {
        const raw = await this.ai.generateJson({
          messages: [...messages, ...extra],
          schema,
          temperature: 0.2,
        });
        tips = TipsSchema.parse(JSON.parse(raw)).tips.map((t) => t.trim());
      } catch (err) {
        rejected = `JSON invalid (${(err as Error).message.slice(0, 120)})`;
        continue;
      }
      const problem = checkTips(tips, own, job);
      if (problem) {
        rejected = problem;
        continue;
      }
      return { ...base, tips, source: 'llm' };
    }
    return { ...base, tips: templateTips(base), source: 'template', rejected };
  }
}

export function checkTips(
  tips: string[],
  own: string[],
  job: { must: string[]; nice: string[]; skills: string[] },
): string | undefined {
  const text = tips.join(' ');
  const lacks = [...job.must, ...job.nice, ...job.skills].filter(
    (s) => !own.some((o) => o.toLowerCase() === s.toLowerCase()),
  );
  const problem = checkGrounded(text, {
    have: own,
    lacks,
    allowed: [...own, ...job.must, ...job.nice, ...job.skills],
  });
  if (problem) return problem;
  // Advice is imperative ("adaugă X"): a skill you lack may appear only in a "do not" sentence.
  const lacking = new Set(lacks.map((s) => s.toLowerCase()));
  for (const sentence of tips.flatMap(sentences)) {
    const named = extractSkillsFromText(sentence).filter((s) => lacking.has(s.toLowerCase()));
    if (named.length && !NEGATION.test(sentence)) {
      return `îți spune să pui în CV ce nu ai: ${named.join(', ')}`;
    }
  }
  return undefined;
}
