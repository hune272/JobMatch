import type { MatchResult } from '@jobmatch/shared';
import type { AiProvider } from '../src/ai/ai-provider';
import { MatchExplainer } from '../src/match/explainer';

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
  years: 0.3,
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
});
