import type { AiProvider, GenerateJsonRequest } from '../src/ai/ai-provider';
import { ResumeParseError, ResumeParser, profileEmbeddingText } from '../src/resume/resume-parser';

const CV = `Ana Pop
Junior Software Developer
Skilluri: TypeScript, React.js, Node, Docker
Experiență
Intern Backend la Acme SRL (2024-06 – 2024-09)
- Am construit un API REST cu NestJS și MongoDB
Limbi: română (nativ), engleză (B2)`;

const good = {
  skills: [
    { name: 'React.js', category: 'framework', evidence: 'TypeScript, React.js, Node, Docker' },
    { name: 'NestJS', category: 'framework', evidence: 'Am construit un API REST cu NestJS' },
    // evidence paraphrased, but the name is in the CV → kept with the real CV line
    { name: 'MongoDB', category: 'database', evidence: 'folosit Mongo zilnic' },
    // invented: neither evidence nor name in the CV → dropped
    { name: 'Kubernetes', category: 'devops', evidence: 'clustere Kubernetes în producție' },
  ],
  experience: [
    {
      title: 'Intern Backend',
      company: 'Acme SRL',
      start: '2024-06',
      end: '2024-09',
      bullets: ['Am construit un API REST cu NestJS și MongoDB'],
    },
  ],
  projects: [],
  education: [],
  languages: [{ name: 'engleză', level: 'B2' }],
  targetRoles: ['Junior Software Developer'],
};

/** AiProvider that returns the given answers in order and records the requests. */
function fakeAi(...answers: string[]) {
  const calls: GenerateJsonRequest[] = [];
  const ai: AiProvider = {
    generateJson: async (req) => {
      calls.push(req);
      const next = answers.shift();
      if (next === undefined) throw new Error('unexpected call');
      return next;
    },
    embed: async () => [0.1, 0.2],
    embedMany: async (t: string[]) => t.map(() => [0.1, 0.2]),
  };
  return { ai, calls };
}

describe('ResumeParser', () => {
  it('parses, normalizes skills and drops skills with no evidence in the CV', async () => {
    const { ai, calls } = fakeAi(JSON.stringify(good));
    const { parsed, dropped, repaired } = await new ResumeParser(ai).parse(CV);

    expect(calls).toHaveLength(1);
    expect(calls[0].schema).toHaveProperty('properties.skills');
    expect(calls[0].messages[0].content).toMatch(/Nu inventa nimic/);
    expect(repaired).toBe(false);
    expect(dropped).toEqual(['Kubernetes']);
    expect(parsed.skills.map((s) => s.canonical)).toEqual(['React', 'NestJS', 'MongoDB']);
    expect(parsed.skills.find((s) => s.canonical === 'MongoDB')?.evidence).toBe(
      '- Am construit un API REST cu NestJS și MongoDB',
    );
    expect(parsed.skills.every((s) => s.known)).toBe(true);
  });

  it('repairs once when the first answer is not valid JSON', async () => {
    const { ai, calls } = fakeAi('{"skills": [', JSON.stringify(good));
    const { parsed, repaired } = await new ResumeParser(ai).parse(CV);
    expect(repaired).toBe(true);
    expect(calls).toHaveLength(2);
    expect(calls[1].messages.at(-1)?.content).toMatch(/nu respectă schema \(json\)/);
    expect(parsed.skills).toHaveLength(3);
  });

  it('repairs once when the JSON does not match the schema', async () => {
    const bad = { ...good, skills: [{ name: 'React', category: 'nope', evidence: '' }] };
    const { ai, calls } = fakeAi(JSON.stringify(bad), JSON.stringify(good));
    await new ResumeParser(ai).parse(CV);
    expect(calls[1].messages.at(-1)?.content).toMatch(/nu respectă schema \(schema\)/);
  });

  it('fails after a second invalid answer', async () => {
    const { ai } = fakeAi('not json', '{"still": "bad"');
    await expect(new ResumeParser(ai).parse(CV)).rejects.toThrow(ResumeParseError);
  });

  it('builds the embedding text from the profile', async () => {
    const { ai } = fakeAi(JSON.stringify(good));
    const { parsed } = await new ResumeParser(ai).parse(CV);
    const text = profileEmbeddingText(parsed);
    expect(text).toContain('Skilluri: React, NestJS, MongoDB');
    expect(text).toContain('Experiență: Intern Backend la Acme SRL');
  });
});
