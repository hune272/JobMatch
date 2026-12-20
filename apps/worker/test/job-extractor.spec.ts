import type { AiProvider } from '../src/ai/ai-provider';
import { JobExtractor } from '../src/jobs/job-extractor';
import { cosine, isRelevant } from '../src/jobs/relevance';

function fakeAi(...answers: string[]): AiProvider & { calls: number } {
  const ai = {
    calls: 0,
    generateJson: async () => answers[Math.min(ai.calls++, answers.length - 1)],
    embed: async () => [1, 0],
    embedMany: async (t: string[]) => t.map(() => [1, 0]),
  };
  return ai;
}

const description =
  'Requirements: Node.js, NestJS and MongoDB. Nice to have: Docker, Kubernetes. ' +
  'English (B2) required. At least 1 year of experience.';

describe('JobExtractor', () => {
  it('normalizes, drops skills missing from the text and dedups must/nice', async () => {
    const ai = fakeAi(
      JSON.stringify({
        must: ['nodejs', 'Nest', 'MongoDB', 'Rust'],
        nice: ['docker', 'K8s', 'MongoDB'],
        minYears: 1,
        seniority: null,
        languages: ['English'],
      }),
    );
    const { requirements, dropped } = await new JobExtractor(ai).requirements(
      'Junior Backend',
      description,
    );
    expect(requirements).toEqual({
      must: ['Node.js', 'NestJS', 'MongoDB'],
      nice: ['Docker', 'Kubernetes'],
      minYears: 1,
      languages: ['English'],
      source: 'llm',
    });
    expect(dropped).toEqual(['Rust']);
  });

  it('repairs once, then gives up', async () => {
    const good = JSON.stringify({ must: ['Node.js'], nice: [], languages: [] });
    const ai = fakeAi('not json', good);
    await expect(new JobExtractor(ai).requirements('X', description)).resolves.toBeDefined();
    expect(ai.calls).toBe(2);
    await expect(
      new JobExtractor(fakeAi('nope', 'still nope')).requirements('X', description),
    ).rejects.toThrow(/invalid/);
  });

  it('reads a pasted posting', async () => {
    const ai = fakeAi(
      JSON.stringify({
        title: 'Junior Backend Developer',
        company: 'Acme',
        location: 'Cluj-Napoca, Romania',
        workMode: 'hybrid',
        must: ['Node.js'],
        nice: [],
        languages: [],
      }),
    );
    const { posting, requirements } = await new JobExtractor(ai).posting(
      `Junior Backend Developer at Acme. ${description}`,
    );
    expect(posting.company).toBe('Acme');
    expect(requirements.must).toEqual(['Node.js']);
  });
});

describe('relevance', () => {
  const base = {
    skills: ['React'],
    location: { raw: 'Cluj-Napoca', city: 'Cluj-Napoca', mode: 'unknown' as const },
  };

  it('keeps junior jobs in your cities, Romania or remote', () => {
    expect(isRelevant({ ...base, seniority: 'junior' })).toBe(true);
    expect(isRelevant({ ...base, location: { raw: 'Remote', mode: 'remote' } })).toBe(true);
    expect(
      isRelevant({
        ...base,
        location: { raw: 'Iasi', city: 'Iasi', country: 'Romania', mode: 'onsite' },
      }),
    ).toBe(true);
    expect(
      isRelevant({ ...base, location: { raw: 'Berlin', city: 'Berlin', mode: 'onsite' } }),
    ).toBe(false);
  });

  it('drops senior, lead, mid (unless extended) and non-tech jobs', () => {
    expect(isRelevant({ ...base, seniority: 'senior' })).toBe(false);
    expect(isRelevant({ ...base, seniority: 'mid' })).toBe(false);
    expect(isRelevant({ ...base, seniority: 'mid' }, { extendedMode: true })).toBe(true);
    expect(isRelevant({ ...base, skills: [] })).toBe(false);
    expect(isRelevant({ ...base, title: 'Enterprise Account Executive' })).toBe(false);
    expect(isRelevant({ ...base, title: 'Junior Backend Developer' })).toBe(true);
  });

  it('cosine similarity', () => {
    expect(cosine([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosine([1, 0], [0, 1])).toBeCloseTo(0);
  });
});
