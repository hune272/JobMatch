import { z } from 'zod';
import { BLOCKER_CAP, templateExplanation, type MatchResult } from '@jobmatch/shared';
import type { AiProvider, ChatMessage } from '../ai/ai-provider';
import { checkGrounded } from './grounding';

const ExplanationSchema = z.object({ explanation: z.string().min(60).max(900) });

const SYSTEM = `Explici unui candidat de ce un job i se potrivește sau nu. Scrii NUMAI în limba română.
Primești DOAR date verificate. Răspunzi DOAR cu JSON: {"explanation": "..."}.

Reguli:
- 3–4 propoziții scurte, la persoana a doua, fără liste și fără titluri.
- Tehnologiile din „ai” le are: spui că le are. Tehnologiile din „iti_lipsesc” NU le are: spui că îi lipsesc.
- Nu muta niciodată o tehnologie dintr-o listă în alta și nu numi tehnologii care nu apar în date.
- Pomenești limitarea scorului DOAR dacă există „blocante”.
- Nu pomeni ani de experiență, firme sau proiecte.
- Încheie cu o recomandare: merită să aplice sau nu.`;

const CAP_WORDS = /(?<!\p{L})limit/iu;

/** Why the LLM's explanation does not fit the facts, or undefined if it does. */
export function checkExplanation(text: string, input: ExplainInput, allowed: Set<string>) {
  const m = input.match;
  const problem = checkGrounded(text, {
    have: [...m.matched, ...m.matchedNice, ...input.profileSkills],
    lacks: [...m.missing, ...m.missingNice],
    allowed,
  });
  if (problem) return problem;
  if (!m.capped && CAP_WORDS.test(text)) return 'pomenește o limitare a scorului care nu există';
  return undefined;
}

export interface ExplainInput {
  job: { title: string; company: string };
  match: MatchResult;
  /** Every skill in the profile (canonical names). */
  profileSkills: string[];
  /** Target roles from the CV. */
  targetRoles: string[];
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
      scor: `${m.score} din 100`,
      ai: m.matched,
      iti_lipsesc: m.missing,
      bonus_ai: m.matchedNice,
      bonus_iti_lipsesc: m.missingNice,
      ai_ceva_apropiat: m.partial.map((p) => `pentru ${p.skill} ai ${p.via}`),
      ...(m.capped ? { blocante: m.blockers, scor_maxim_din_cauza_blocantelor: BLOCKER_CAP } : {}),
      roluri_dorite: input.targetRoles,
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
          temperature: 0.1,
        });
        text = ExplanationSchema.parse(JSON.parse(raw)).explanation.trim();
      } catch (err) {
        rejected = `JSON invalid (${(err as Error).message.slice(0, 120)})`;
        continue;
      }
      const problem = checkExplanation(text, input, allowed);
      if (problem) {
        rejected = problem;
        continue;
      }
      return { text, source: 'llm' };
    }
    return { text: templateExplanation(m), source: 'template', rejected };
  }
}
