import { describe, expect, it } from 'vitest';
import { SKILL_TAXONOMY, SkillNormalizer, skillKey } from '../src';

const n = new SkillNormalizer();

describe('SkillNormalizer.match', () => {
  it.each([
    ['React.js', 'React'],
    ['reactjs', 'React'],
    ['node js', 'Node.js'],
    ['Nest', 'NestJS'],
    ['c#', 'C#'],
    ['C', 'C'],
    ['c++', 'C++'],
    ['.NET Core', '.NET'],
    ['Spring boot', 'Spring Boot'],
    ['OPC-UA', 'OPC UA'],
    ['k8s', 'Kubernetes'],
    ['Postgres', 'PostgreSQL'],
    ['  "PyTorch",', 'PyTorch'],
  ])('%s → %s', (raw, canonical) => {
    expect(n.match(raw)).toMatchObject({ canonical, known: true });
  });

  it('keeps unknown skills, cleaned and flagged', () => {
    expect(n.match('  Foo   Bar ', 'tool')).toEqual({
      canonical: 'Foo Bar',
      category: 'tool',
      known: false,
    });
  });

  it('does not confuse C, C# and C++', () => {
    expect(new Set([skillKey('C'), skillKey('C#'), skillKey('C++')]).size).toBe(3);
  });
});

describe('SkillNormalizer.normalizeAll', () => {
  it('merges duplicates, keeping the highest level and most years', () => {
    const out = n.normalizeAll([
      { name: 'React.js', level: 'beginner', years: 1, evidence: 'React.js la internship' },
      { name: 'react', level: 'intermediate', evidence: 'proiect React' },
      { name: 'Docker', evidence: 'Docker Compose' },
    ]);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({
      canonical: 'React',
      level: 'intermediate',
      years: 1,
      evidence: 'React.js la internship',
      known: true,
    });
  });

  it('uses the taxonomy category for known skills', () => {
    const [s] = n.normalizeAll([{ name: 'mongo', category: 'tool', evidence: 'MongoDB' }]);
    expect(s).toMatchObject({ canonical: 'MongoDB', category: 'database' });
  });
});

describe('taxonomy', () => {
  it('has ~150+ skills and no alias that points to two skills', () => {
    expect(SKILL_TAXONOMY.length).toBeGreaterThanOrEqual(150);
    const seen = new Map<string, string>();
    for (const s of SKILL_TAXONOMY) {
      for (const name of [s.canonical, ...s.aliases]) {
        const key = skillKey(name);
        const prev = seen.get(key);
        expect(
          prev === undefined || prev === s.canonical,
          `${name} → ${prev} / ${s.canonical}`,
        ).toBe(true);
        seen.set(key, s.canonical);
      }
    }
  });
});

describe('compact', () => {
  it('drops null/undefined recursively (Mongo turns undefined into null)', async () => {
    const { compact, ParsedResumeSchema } = await import('../src');
    const stored = {
      skills: [
        {
          name: 'React',
          canonical: 'React',
          category: 'framework',
          evidence: 'React',
          known: true,
          level: null,
          years: null,
        },
      ],
      experience: [{ title: 'Intern', company: 'X', start: null, bullets: [] }],
    };
    expect(ParsedResumeSchema.safeParse(stored).success).toBe(false);
    expect(ParsedResumeSchema.safeParse(compact(stored)).success).toBe(true);
  });
});
