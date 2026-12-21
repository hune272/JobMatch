import { z } from 'zod';
import {
  LlmLearningPlanSchema,
  buildsOn,
  templateLearningPlan,
  type LlmLearningPlan,
  type ParsedResume,
} from '@jobmatch/shared';
import type { AiProvider, ChatMessage } from '../ai/ai-provider';
import { checkGrounded } from '../match/grounding';

const SYSTEM = `Ajuți un candidat junior să învețe o tehnologie cerută de joburile pe care le vrea.
Scrii NUMAI în limba română. Răspunzi DOAR cu JSON după schema dată.

Reguli:
- "steps": 3–5 pași concreți și scurți, în ordine, pentru câteva săptămâni de lucru.
- "project": un proiect mic de portofoliu care folosește tehnologia nouă ÎMPREUNĂ cu ce are deja
  (pornește, dacă se poate, de la unul din proiectele lui). Titlu scurt, descriere de 2–3 propoziții.
- Numești doar tehnologia de învățat și tehnologii din profilul lui. Nu inventa altele.
- Nu scrie linkuri și nu recomanda cursuri, cărți sau site-uri.
- Nu spune că știe deja tehnologia de învățat.`;

export interface PlanInput {
  skill: string;
  profile: ParsedResume;
}

export interface PlanResult extends LlmLearningPlan {
  source: 'llm' | 'template';
  buildsOn: string[];
  rejected?: string;
}

/** Steps and a portfolio project for one missing skill: LLM, checked, else a template. */
export class LearningPlanner {
  constructor(private readonly ai: AiProvider) {}

  async plan({ skill, profile }: PlanInput): Promise<PlanResult> {
    const own = profile.skills.map((s) => s.canonical);
    const base = buildsOn(profile);
    const facts = {
      tehnologie_de_invatat: skill,
      skillurile_lui: own,
      proiectele_lui: profile.projects
        .filter((p) => base.includes(p.name))
        .map((p) => ({ nume: p.name, tehnologii: p.tech, descriere: p.description.slice(0, 300) })),
      roluri_dorite: profile.targetRoles,
    };
    const messages: ChatMessage[] = [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `Date:\n${JSON.stringify(facts, null, 2)}` },
    ];
    const schema = z.toJSONSchema(LlmLearningPlanSchema);
    let rejected = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      const extra: ChatMessage[] = rejected
        ? [{ role: 'user', content: `Răspunsul anterior nu e bun: ${rejected}. Scrie-l din nou.` }]
        : [];
      let plan: LlmLearningPlan;
      try {
        const raw = await this.ai.generateJson({
          messages: [...messages, ...extra],
          schema,
          temperature: 0.2,
        });
        plan = LlmLearningPlanSchema.parse(JSON.parse(raw));
      } catch (err) {
        rejected = `JSON invalid (${(err as Error).message.slice(0, 120)})`;
        continue;
      }
      const problem = checkPlan(plan, skill, own);
      if (problem) {
        rejected = problem;
        continue;
      }
      return { ...plan, source: 'llm', buildsOn: base };
    }
    return {
      ...templateLearningPlan(skill, profile),
      source: 'template',
      buildsOn: base,
      rejected,
    };
  }
}

export function checkPlan(plan: LlmLearningPlan, skill: string, own: string[]): string | undefined {
  const text = [...plan.steps, plan.project.title, plan.project.description].join('\n');
  const problem = checkGrounded(text, { have: own, lacks: [], allowed: [...own, skill] });
  if (problem) return problem;
  const project = `${plan.project.title} ${plan.project.description}`.toLowerCase();
  if (!project.includes(skill.toLowerCase())) return `proiectul nu folosește ${skill}`;
  return undefined;
}
