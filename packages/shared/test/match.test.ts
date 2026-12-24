import { describe, expect, it } from 'vitest';
import {
  BLOCKER_CAP,
  DEFAULT_MATCH_WEIGHTS,
  DEFAULT_PREFERENCES,
  computeMatch,
  experienceYears,
  languageKey,
  parseMatchWeights,
  parseMonth,
  templateExplanation,
  type MatchJob,
  type MatchProfile,
  salaryBelowMinimum,
} from '../src';

const NOW = new Date('2026-12-20T12:00:00Z');

const profile: MatchProfile = {
  skills: ['TypeScript', 'React', 'Node.js', 'Git', 'MySQL'].map((canonical) => ({ canonical })),
  experience: [{ title: 'Intern', company: 'X', start: '2025-07', end: '2025-09', bullets: [] }],
  languages: [
    { name: 'Română', level: 'nativ' },
    { name: 'Engleză', level: 'B2' },
  ],
  preferences: DEFAULT_PREFERENCES,
};

const job = (over: Partial<MatchJob> = {}): MatchJob => ({
  title: 'Junior Frontend Developer',
  seniority: 'junior',
  location: { raw: 'Cluj-Napoca', city: 'Cluj-Napoca', country: 'Romania', mode: 'hybrid' },
  skills: [],
  requirements: {
    must: ['TypeScript', 'React', 'GraphQL'],
    nice: ['Docker'],
    languages: ['English'],
    source: 'llm',
  },
  ...over,
});

describe('computeMatch', () => {
  it('scores by the spec formula', () => {
    const m = computeMatch(profile, job(), { now: NOW });
    expect(m.matched).toEqual(['TypeScript', 'React']);
    expect(m.missing).toEqual(['GraphQL']);
    expect(m.missingNice).toEqual(['Docker']);
    // 2 of 3 required, tempered toward the prior: (2 + 0.3) / (3 + 1)
    expect(m.breakdown).toMatchObject({ must: 0.57, nice: 0, level: 1, location: 1, language: 1 });
    // no embeddings: semantic falls back to the tempered must share
    expect(m.breakdown.semantic).toBe(0.57);
    const w = DEFAULT_MATCH_WEIGHTS;
    const expected =
      100 * (w.must * 0.575 + w.semantic * 0.575 + w.level + w.location + w.language);
    expect(Math.abs(m.score - expected)).toBeLessThanOrEqual(1);
    expect(m.capped).toBe(false);
  });

  it('gives partial credit for a close skill', () => {
    const similar = (s: string) =>
      s === 'PostgreSQL' ? { skill: 'MySQL', similarity: 0.88 } : undefined;
    const j = job({
      requirements: { must: ['PostgreSQL'], nice: [], languages: [], source: 'llm' },
    });
    const without = computeMatch(profile, j, { now: NOW });
    const withSim = computeMatch(profile, j, { now: NOW, similar });
    expect(without.breakdown.must).toBe(0.15); // (0 + 0.3) / 2
    expect(withSim.breakdown.must).toBe(0.5); // (0.7 + 0.3) / 2
    expect(withSim.partial).toEqual([{ skill: 'PostgreSQL', via: 'MySQL', similarity: 0.88 }]);
    expect(withSim.missing).toEqual([]);
    expect(withSim.score).toBeGreaterThan(without.score);
  });

  it('caps the score at 60 when a required language is missing', () => {
    const j = job({
      requirements: {
        must: ['TypeScript', 'React'],
        nice: [],
        languages: ['German', 'English'],
        source: 'llm',
      },
    });
    const m = computeMatch(profile, j, { now: NOW });
    expect(m.blockers).toEqual(['Cere limba germană']);
    expect(m.capped).toBe(true);
    expect(m.score).toBe(BLOCKER_CAP);
    expect(m.breakdown.language).toBe(0.5);
  });

  it('caps the score when a required technology is one you chose to avoid', () => {
    const j = job({
      requirements: { must: ['TypeScript', 'React'], nice: [], languages: [], source: 'llm' },
    });
    const avoider = {
      ...profile,
      preferences: { ...profile.preferences, excludeSkills: ['react.js'] },
    };
    const m = computeMatch(avoider, j, { now: NOW });
    expect(m.blockers).toEqual(['Cere React, pe care ai ales să le eviți']);
    expect(m.score).toBeLessThanOrEqual(BLOCKER_CAP);
    expect(computeMatch(profile, j, { now: NOW }).blockers).toEqual([]);
  });

  it('caps the score when the posted pay (RON per month) is below your minimum', () => {
    const rich = { ...profile, preferences: { ...profile.preferences, minSalary: 6000 } };
    const low = job({ salary: { min: 4000, max: 5000, currency: 'RON', period: 'month' } });
    expect(computeMatch(rich, low, { now: NOW }).blockers).toEqual([
      'Salariul afișat (până la 5000 RON/lună) e sub minimul tău',
    ]);
    const eur = job({ salary: { max: 3000, currency: 'EUR', period: 'month' } });
    expect(computeMatch(rich, eur, { now: NOW }).blockers).toEqual([]);
    expect(salaryBelowMinimum({ max: 9000, currency: 'lei' }, 6000)).toBeUndefined();
  });

  it('caps the score when the required years are far above yours', () => {
    const j = job({
      requirements: {
        must: ['TypeScript', 'React'],
        nice: [],
        minYears: 3,
        languages: [],
        source: 'llm',
      },
    });
    const m = computeMatch(profile, j, { now: NOW });
    expect(m.blockers[0]).toMatch(/minim 3 ani/);
    expect(m.score).toBeLessThanOrEqual(BLOCKER_CAP);
  });

  it('uses keyword skills when there are no LLM requirements, and ranks level and place', () => {
    const base = job({ requirements: undefined, skills: ['TypeScript', 'Kotlin'] });
    // keywords are weaker evidence: (1 + 2 · 0.3) / (2 + 2)
    expect(computeMatch(profile, base, { now: NOW }).breakdown.must).toBe(0.4);
    const senior = computeMatch(profile, { ...base, seniority: 'senior' }, { now: NOW });
    expect(senior.breakdown.level).toBe(0);
    const london = computeMatch(
      profile,
      {
        ...base,
        location: { raw: 'London', city: 'London', country: 'United Kingdom', mode: 'onsite' },
      },
      { now: NOW },
    );
    expect(london.breakdown.location).toBeLessThan(0.5);
    const remote = computeMatch(
      profile,
      { ...base, location: { raw: 'Remote', mode: 'remote' } },
      { now: NOW },
    );
    expect(remote.breakdown.location).toBe(1);
  });

  it('an empty embedding counts as no embedding', () => {
    const m = computeMatch({ ...profile, embedding: [] }, job({ embedding: [] }), { now: NOW });
    expect(m.breakdown.semantic).toBe(0.57);
  });

  it('uses the embeddings for the semantic part', () => {
    const m = computeMatch(
      { ...profile, embedding: [1, 0] },
      job({ embedding: [Math.cos(0.5), Math.sin(0.5)] }),
      { now: NOW },
    );
    // cos(0.5) ≈ 0.878 → above the high end of the range
    expect(m.breakdown.semantic).toBe(1);
  });

  it('one matched keyword on an unrelated job does not make a high score', () => {
    const sales = job({
      title: 'Account Executive',
      seniority: undefined,
      requirements: undefined,
      skills: ['Git'],
      location: { raw: 'Remote', mode: 'remote' },
      embedding: [0.3, Math.sqrt(1 - 0.09)],
    });
    const m = computeMatch({ ...profile, embedding: [1, 0] }, sales, { now: NOW });
    expect(m.score).toBeLessThan(50);
  });

  it('explains without the LLM', () => {
    const text = templateExplanation(computeMatch(profile, job(), { now: NOW }));
    expect(text).toContain('TypeScript, React');
    expect(text).toContain('GraphQL');
  });
});

describe('profile facts', () => {
  it('parses dates written in different ways', () => {
    expect(parseMonth('2024-06')).toBe(2024 * 12 + 6);
    expect(parseMonth('06/2024')).toBe(2024 * 12 + 6);
    expect(parseMonth('iun. 2024')).toBe(2024 * 12 + 6);
    expect(parseMonth('2024')).toBe(2024 * 12 + 1);
    expect(parseMonth('Prezent', NOW)).toBe(2026 * 12 + 12);
    expect(parseMonth('')).toBeUndefined();
  });

  it('counts overlapping jobs once', () => {
    const years = experienceYears(
      [
        { title: 'A', company: '', start: '2024-01', end: '2024-12', bullets: [] },
        { title: 'B', company: '', start: '2024-07', end: '2025-06', bullets: [] },
      ],
      NOW,
    );
    expect(years).toBe(1.5);
  });

  it('maps language names', () => {
    expect(languageKey('Engleză (B2)')).toBe('english');
    expect(languageKey('English')).toBe('english');
    expect(languageKey('română')).toBe('romanian');
    expect(languageKey('Deutsch')).toBe('german');
  });

  it('reads weights from config and normalizes them', () => {
    const w = parseMatchWeights(
      'must=0.9,semantic=0.1,bogus=3,nice=0,level=0,location=0,language=0',
    );
    expect(w.must).toBeCloseTo(0.9);
    expect(w.semantic).toBeCloseTo(0.1);
    expect(parseMatchWeights(undefined)).toEqual(DEFAULT_MATCH_WEIGHTS);
  });
});
