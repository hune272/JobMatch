import type { MatchResult } from '@jobmatch/shared';
import type { AiProvider } from '../src/ai/ai-provider';
import { MatchExplainer, checkExplanation } from '../src/match/explainer';

const match: MatchResult = {
  score: 72,
  breakdown: { must: 0.67, nice: 0, semantic: 0.7, level: 1, location: 1, language: 1 },
  matched: ['TypeScript', 'React'],
  partial: [],
  missing: ['GraphQL'],
  matchedNice: [],
  missingNice: ['Docker'],
  blockers: [],
  capped: false,
};

const input = {
  job: { title: 'Junior Frontend Developer', company: 'Exemplu' },
  match,
  profileSkills: ['TypeScript', 'React', 'Git'],
  targetRoles: ['Frontend Developer'],
};

function fakeAi(answers: string[]): AiProvider & { calls: number } {
  const ai = {
    calls: 0,
    generateJson: async () => answers[Math.min(ai.calls++, answers.length - 1)],
    embed: async () => [],
    embedMany: async () => [],
  };
  return ai;
}

const ok =
  'Ai TypeScript și React, cele mai importante cerințe ale jobului. Îți lipsește GraphQL, iar Docker ar fi un plus. Merită să aplici și să menționezi proiectele tale cu React.';

describe('MatchExplainer', () => {
  it('returns the LLM text when it names only known technologies', async () => {
    const ai = fakeAi([JSON.stringify({ explanation: ok })]);
    await expect(new MatchExplainer(ai).explain(input)).resolves.toEqual({
      text: ok,
      source: 'llm',
    });
  });

  it('rejects a skill the profile and the job never mention, then retries', async () => {
    const invented = ok.replace('Ai TypeScript', 'Ai Kubernetes, TypeScript');
    const ai = fakeAi([
      JSON.stringify({ explanation: invented }),
      JSON.stringify({ explanation: ok }),
    ]);
    const res = await new MatchExplainer(ai).explain(input);
    expect(ai.calls).toBe(2);
    expect(res).toEqual({ text: ok, source: 'llm' });
  });

  it('falls back to the template when the LLM keeps failing', async () => {
    const ai = fakeAi(['not json']);
    const res = await new MatchExplainer(ai).explain(input);
    expect(res.source).toBe('template');
    expect(res.text).toContain('TypeScript, React');
    expect(res.rejected).toMatch(/JSON/);
  });

  describe('checkExplanation (answers seen from qwen2.5:7b)', () => {
    const allowed = new Set(
      ['TypeScript', 'React', 'Git', 'GraphQL', 'Docker'].map((x) => x.toLowerCase()),
    );
    const check = (text: string, over: Partial<MatchResult> = {}) =>
      checkExplanation(text, { ...input, match: { ...match, ...over } }, allowed);

    it('accepts a correct explanation', () => {
      expect(check(ok)).toBeUndefined();
    });

    it('rejects text that switches language', () => {
      expect(check(`${ok} 但请注意，我是一个AI。`)).toMatch(/română/);
    });

    it('rejects saying you lack what you have', () => {
      expect(
        check('Nu ai încă experiență cu TypeScript și React, care sunt cerințe obligatorii.'),
      ).toMatch(/lipsește ce are: typescript, react/);
    });

    it('rejects saying you have what you lack', () => {
      expect(check('Ai GraphQL și TypeScript, deci ești potrivit.')).toMatch(
        /are ce îi lipsește: graphql/,
      );
    });

    it('accepts both in one sentence', () => {
      expect(check('Ai TypeScript și React, dar îți lipsește GraphQL.')).toBeUndefined();
    });

    it('rejects a score limit that does not exist', () => {
      expect(check(`${ok} Experiența îți limitează scorul.`)).toMatch(/limitare/);
      expect(check(`${ok} Scorul e limitat.`, { capped: true })).toBeUndefined();
    });
  });
});
