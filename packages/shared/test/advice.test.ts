import { describe, expect, it } from 'vitest';
import {
  ApplicationPatchSchema,
  SKILL_DOCS,
  SKILL_TAXONOMY,
  classifyRecommendation,
  companiesToWatch,
  skillGaps,
  tailorBase,
  templateLearningPlan,
  templateTips,
  type ParsedResume,
  type ScoredJobFacts,
} from '../src';

const now = new Date('2026-12-21T12:00:00Z');
const breakdown = { must: 1, nice: 1, semantic: 0.8, level: 1, location: 1, language: 1 };
const job = (over: Partial<ScoredJobFacts> = {}): ScoredJobFacts => ({
  jobId: 'j',
  title: 'Junior Backend',
  company: 'Acme',
  companyKey: 'acme',
  postedAt: '2026-12-15',
  score: 75,
  breakdown,
  missing: [],
  missingNice: [],
  capped: false,
  ...over,
});

describe('classifyRecommendation', () => {
  it('apply now: high score, recent, nothing required missing, ≤ 2 nice-to-have', () => {
    expect(classifyRecommendation(job({ missingNice: ['Redis', 'Kafka'] }), now)).toBe('applyNow');
  });

  it('not "apply now" when old, a third nice-to-have is missing or the score is capped', () => {
    expect(classifyRecommendation(job({ postedAt: '2026-10-01' }), now)).toBeNull();
    expect(classifyRecommendation(job({ missingNice: ['A', 'B', 'C'] }), now)).toBeNull();
    expect(classifyRecommendation(job({ capped: true }), now)).toBeNull();
  });

  it('uses the first-seen date when the job has no posting date', () => {
    expect(
      classifyRecommendation(job({ postedAt: undefined, firstSeenAt: '2026-12-20' }), now),
    ).toBe('applyNow');
  });

  it('almost: a good fit with 1–2 required skills missing', () => {
    expect(classifyRecommendation(job({ score: 55, missing: ['Vue.js'] }), now)).toBe('almost');
    expect(classifyRecommendation(job({ score: 55, missing: ['A', 'B', 'C'] }), now)).toBeNull();
    expect(
      classifyRecommendation(
        job({ score: 55, missing: ['Vue.js'], breakdown: { ...breakdown, semantic: 0.3 } }),
        now,
      ),
    ).toBeNull();
    expect(classifyRecommendation(job({ score: 40, missing: ['Vue.js'] }), now)).toBeNull();
  });

  it('expired jobs are never recommended', () => {
    expect(classifyRecommendation(job({ expired: true }), now)).toBeNull();
  });
});

describe('companiesToWatch', () => {
  it('companies with at least 2 good jobs that you do not follow, most jobs first', () => {
    const list = companiesToWatch(
      [
        job({ jobId: '1', score: 70 }),
        job({ jobId: '2', score: 52 }),
        job({ jobId: '3', score: 30 }),
        job({ jobId: '4', company: 'Beta', companyKey: 'beta', score: 90 }),
        job({ jobId: '5', company: 'Gamma', companyKey: 'gamma' }),
        job({ jobId: '6', company: 'Gamma', companyKey: 'gamma' }),
        job({ jobId: '7', company: 'Gamma', companyKey: 'gamma' }),
        job({ jobId: '8', company: 'Delta', companyKey: 'delta' }),
        job({ jobId: '9', company: 'Delta', companyKey: 'delta' }),
      ],
      new Set(['delta']),
    );
    expect(list.map((c) => [c.company, c.jobs, c.bestScore])).toEqual([
      ['Gamma', 3, 75],
      ['Acme', 2, 70],
    ]);
    expect(list[1].topJobs.map((j) => j.id)).toEqual(['1', '2']);
  });
});

describe('skillGaps', () => {
  it('counts missing required skills in relevant jobs, weighted by score', () => {
    const { items, considered } = skillGaps([
      job({ jobId: '1', score: 80, missing: ['Kubernetes'] }),
      job({ jobId: '2', score: 60, missing: ['Kubernetes', 'Go'] }),
      job({ jobId: '3', score: 50, missing: ['Go'] }),
      job({ jobId: '4', score: 90, missing: ['Rust'], breakdown: { ...breakdown, semantic: 0.2 } }),
      job({ jobId: '5', score: 90, missing: ['Rust'], expired: true }),
    ]);
    expect(considered).toBe(3);
    expect(items.map((g) => [g.skill, g.jobs, g.unlocks, g.weight])).toEqual([
      ['Kubernetes', 2, 1, 1.4],
      ['Go', 2, 1, 1.1],
    ]);
    expect(items[0].sampleJobs.map((j) => j.id)).toEqual(['1', '2']);
  });
});

const profile: ParsedResume = {
  skills: ['TypeScript', 'Node.js', 'MongoDB', 'Python', 'Docker'].map((s) => ({
    name: s,
    canonical: s,
    category: 'language',
    evidence: s,
    known: true,
  })),
  experience: [
    {
      title: 'Intern',
      company: 'Acme',
      bullets: ['Am scris un API în Node.js cu MongoDB', 'Am containerizat serviciile cu Docker'],
    },
  ],
  projects: [
    { name: 'Scraper', description: 'Un scraper în Python', tech: ['Python'] },
    { name: 'Chat', description: 'Aplicație de chat', tech: ['TypeScript', 'Node.js'] },
  ],
  education: [],
  languages: [],
  targetRoles: [],
};

describe('tailorBase', () => {
  it('only uses what is in the profile and lists what not to claim', () => {
    const base = tailorBase(profile, {
      must: ['Node.js', 'TypeScript', 'Kubernetes'],
      nice: ['Docker'],
      skills: ['MongoDB', 'Go'],
    });
    expect(base.skillsFirst).toEqual(['Node.js', 'TypeScript', 'Docker', 'MongoDB']);
    expect(base.highlights.map((h) => [h.kind, h.name, h.skills.length])).toEqual([
      ['experience', 'Intern – Acme', 3],
      ['project', 'Chat', 2],
    ]);
    expect(base.doNotClaim).toEqual(['Kubernetes']);
    const tips = templateTips(base);
    expect(tips[0]).toContain('Node.js, TypeScript');
    expect(tips.at(-1)).toContain('Nu trece în CV Kubernetes');
  });
});

describe('learning', () => {
  it('the template plan builds on an existing project', () => {
    const plan = templateLearningPlan('NestJS', profile);
    expect(plan.steps.length).toBeGreaterThanOrEqual(3);
    expect(plan.project.title).toContain('NestJS');
  });

  it('docs exist only for taxonomy skills and are https links', () => {
    const names = new Set(SKILL_TAXONOMY.map((s) => s.canonical));
    for (const [skill, doc] of Object.entries(SKILL_DOCS)) {
      expect(names.has(skill)).toBe(true);
      expect(doc.url).toMatch(/^https:\/\//);
    }
  });

  it('an application patch needs at least one field', () => {
    expect(ApplicationPatchSchema.safeParse({}).success).toBe(false);
    expect(ApplicationPatchSchema.safeParse({ status: 'applied' }).success).toBe(true);
  });
});
