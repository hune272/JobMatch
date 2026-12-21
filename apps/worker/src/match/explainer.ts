import { z } from 'zod';
import {
  BLOCKER_CAP,
  extractSkillsFromText,
  templateExplanation,
  type MatchResult,
} from '@jobmatch/shared';
import type { AiProvider, ChatMessage } from '../ai/ai-provider';

const ExplanationSchema = z.object({ explanation: z.string().min(60).max(900) });

const SYSTEM = `Explici unui candidat, în limba română, de ce un job i se potrivește sau nu.
Primești DOAR date verificate: scorul, ce cerințe are și ce îi lipsește. Răspunzi DOAR cu JSON.

Reguli:
- 3–4 propoziții scurte, la persoana a doua („ai”, „îți lipsește”), fără liste și fără titluri.
- Spui ce are, ce îi lipsește (cu cele mai importante lipsuri), și dacă merită să aplice.
- Numești doar tehnologii din listele primite. Nu spui niciodată că are o tehnologie din „lipsesc”.
- Dacă există „blocante”, spui că din cauza lor scorul e limitat.
- Nu inventa nimic: ani, firme, proiecte sau tehnologii care nu apar în date.`;

export interface ExplainInput {
  job: { title: string; company: string };
  match: MatchResult;
  /** Every skill in the profile (canonical names). */
  profileSkills: string[];
  /** Target roles from the CV. */
  targetRoles: string[];
  years: number;
}

export interface Explanation {
  text: string;
  source: 'llm' | 'template';
  /** Why the LLM answer was not used. */
  rejected?: string;
}

/**
 * A short explanation of a score with the local LLM (RAG: only the profile and the job's
 * requirements go in). The answer is checked: a technology that is neither in the profile nor in
 * the job's requirements means the model invented it, and the template is used instead.
 */
export class MatchExplainer {
  constructor(private readonly ai: AiProvider) {}

  async explain(input: ExplainInput): Promise<Explanation> {
    const m = input.match;
    const facts = {
      job: `${input.job.title} la ${input.job.company}`,
      score: m.score,
      ...(m.capped ? { blocante: m.blockers, scorMaximCuBlocante: BLOCKER_CAP } : {}),
      areObligatorii: m.matched,
      lipsescObligatorii: m.missing,
      apropiate: m.partial.map((p) => `${p.skill} (are ${p.via})`),
      areBonus: m.matchedNice,
      lipsescBonus: m.missingNice,
      rolurileDorite: input.targetRoles,
      aniExperienta: input.years,
    };
    const messages: ChatMessage[] = [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `Date:\n${JSON.stringify(facts, null, 2)}` },
    ];
    const allowed = new Set(
      [
        ...input.profileSkills,
        ...m.matched,
        ...m.missing,
        ...m.matchedNice,
        ...m.missingNice,
        ...m.partial.flatMap((p) => [p.skill, p.via]),
      ].map((s) => s.toLowerCase()),
    );
    const schema = z.toJSONSchema(ExplanationSchema);

    let rejected = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      const extra: ChatMessage[] = rejected
        ? [{ role: 'user', content: `Răspunsul anterior nu e bun: ${rejected}. Scrie-l din nou.` }]
        : [];
      let text: string;
      try {
        const raw = await this.ai.generateJson({
          messages: [...messages, ...extra],
          schema,
          temperature: 0.2,
        });
        text = ExplanationSchema.parse(JSON.parse(raw)).explanation.trim();
      } catch (err) {
        rejected = `JSON invalid (${(err as Error).message.slice(0, 120)})`;
        continue;
      }
      const invented = extractSkillsFromText(text).filter((s) => !allowed.has(s.toLowerCase()));
      if (invented.length) {
        rejected = `numește tehnologii care nu sunt în date: ${invented.join(', ')}`;
        continue;
      }
      return { text, source: 'llm' };
    }
    return { text: templateExplanation(m), source: 'template', rejected };
  }
}
