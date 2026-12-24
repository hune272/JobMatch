import type { ParsedResume } from '@jobmatch/shared';
import type { AiProvider } from '../src/ai/ai-provider';
import { CvTailor, checkTips } from '../src/advice/cv-tailor';
import { LearningPlanner, checkPlan } from '../src/advice/learning-planner';

function fakeAi(answers: string[]): AiProvider & { calls: number } {
  const ai = {
    calls: 0,
    generateJson: async () => answers[Math.min(ai.calls++, answers.length - 1)],
    embed: async () => [],
    embedMany: async () => [],
  };
  return ai;
}

const profile: ParsedResume = {
  skills: ['TypeScript', 'Node.js', 'MongoDB', 'Docker'].map((s) => ({
    name: s,
    canonical: s,
    category: 'language',
    evidence: s,
    known: true,
  })),
  experience: [
    { title: 'Intern', company: 'Acme', bullets: ['API în Node.js cu MongoDB, rulat în Docker'] },
  ],
  projects: [{ name: 'Chat', description: 'Aplicație de chat', tech: ['TypeScript', 'Node.js'] }],
  education: [],
  languages: [],
  targetRoles: ['Backend Developer'],
};

const goodPlan = {
  steps: [
    'Citește ghidul de început NestJS și fă primul modul.',
    'Mută rutele proiectului Chat într-un controller NestJS.',
    'Adaugă un modul cu MongoDB și teste pentru el.',
  ],
  project: {
    title: 'Chat pe NestJS',
    description:
      'Rescrii serverul proiectului Chat în NestJS, cu MongoDB pentru mesaje și Docker pentru rulare locală.',
  },
};

describe('LearningPlanner', () => {
  it('keeps a plan that names only the skill and your own skills', async () => {
    const res = await new LearningPlanner(fakeAi([JSON.stringify(goodPlan)])).plan({
      skill: 'NestJS',
      profile,
    });
    expect(res).toMatchObject({ source: 'llm', buildsOn: ['Chat'] });
    expect(res.project.title).toBe('Chat pe NestJS');
  });

  it('rejects invented technologies, links and projects without the skill', () => {
    const own = profile.skills.map((s) => s.canonical);
    const withKafka = {
      ...goodPlan,
      steps: [...goodPlan.steps, 'Adaugă Kafka pentru evenimente.'],
    };
    expect(checkPlan(withKafka, 'NestJS', own)).toMatch(/Kafka/);
    const withLink = { ...goodPlan, steps: [...goodPlan.steps, 'Vezi https://exemplu.ro acum.'] };
    expect(checkPlan(withLink, 'NestJS', own)).toMatch(/linkuri/);
    const off = {
      ...goodPlan,
      project: {
        title: 'Alt chat',
        description: goodPlan.project.description.replace(/NestJS/g, 'Node.js'),
      },
    };
    expect(checkPlan(off, 'NestJS', own)).toMatch(/nu folosește NestJS/);
  });

  it('falls back to the template after two bad answers', async () => {
    const ai = fakeAi(['{"oops":1}', '{"still":"bad"}']);
    const res = await new LearningPlanner(ai).plan({ skill: 'NestJS', profile });
    expect(ai.calls).toBe(2);
    expect(res.source).toBe('template');
    expect(res.project.title).toBe('Chat + NestJS');
  });
});

describe('CvTailor', () => {
  const job = {
    title: 'Backend Developer',
    company: 'Exemplu',
    must: ['Node.js', 'TypeScript', 'Kubernetes'],
    nice: ['Docker'],
    skills: ['MongoDB'],
  };

  it('uses the LLM tips when they are grounded', async () => {
    const tips = [
      'Pune Node.js și TypeScript primele în lista de skilluri.',
      'Mută experiența de la Acme mai sus și descrie API-ul cu MongoDB.',
      'Nu trece Kubernetes în CV, spune doar că îl înveți.',
    ];
    const res = await new CvTailor(fakeAi([JSON.stringify({ tips })])).tailor({ job, profile });
    expect(res).toMatchObject({
      source: 'llm',
      tips,
      skillsFirst: ['Node.js', 'TypeScript', 'Docker', 'MongoDB'],
      doNotClaim: ['Kubernetes'],
    });
    expect(res.highlights[0].name).toBe('Intern – Acme');
  });

  it('rejects advice to claim a skill you lack', () => {
    const own = profile.skills.map((s) => s.canonical);
    expect(
      checkTips(['Adaugă Kubernetes în lista de skilluri.', 'Pune Node.js primul.'], own, job),
    ).toMatch(/ce nu ai: Kubernetes/);
    expect(
      checkTips(['Ai Kubernetes, pune-l primul în listă.', 'Pune Node.js primul.'], own, job),
    ).toMatch(/kubernetes/i);
  });

  it('falls back to template tips', async () => {
    const res = await new CvTailor(
      fakeAi([JSON.stringify({ tips: ['Adaugă Kubernetes în CV acum.', 'Pune Rust primul.'] })]),
    ).tailor({ job, profile });
    expect(res.source).toBe('template');
    expect(res.tips.join(' ')).toContain('Nu trece în CV Kubernetes');
  });
});

describe('Ollama retries', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { isTransientOllamaError } = require('../src/ai/ollama-retry');

  it('retries when the model could not be loaded or Ollama was not reachable, not on bad input', () => {
    expect(
      isTransientOllamaError(
        'Ollama /api/chat → HTTP 500: {"error":"llama-server process has terminated: exit status 1: error loading model: read error: Cannot allocate memory"}',
      ),
    ).toBe(true);
    expect(isTransientOllamaError('fetch failed')).toBe(true);
    expect(isTransientOllamaError('Ollama /api/chat → HTTP 400: invalid format')).toBe(false);
  });
});
