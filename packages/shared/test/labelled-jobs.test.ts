import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES, computeMatch, type MatchJob, type MatchProfile } from '../src';

/**
 * The spec's "20 manually labelled jobs" for checking the score: realistic postings for the
 * target profile (a junior full-stack student in Cluj), each labelled by hand as
 *   good: I would apply today,  ok: worth a look,  poor: not for this profile.
 * The score must rank them the way a person would.
 */
const NOW = new Date('2026-12-20T12:00:00Z');

const profile: MatchProfile = {
  skills: [
    'TypeScript',
    'JavaScript',
    'React',
    'Node.js',
    'Express',
    'MongoDB',
    'SQL',
    'Git',
    'Docker',
    'HTML',
    'CSS',
  ].map((canonical) => ({ canonical })),
  experience: [
    { title: 'Web Developer Intern', company: 'X', start: '2025-07', end: '2025-09', bullets: [] },
  ],
  languages: [
    { name: 'Română', level: 'nativ' },
    { name: 'Engleză', level: 'B2' },
  ],
  preferences: DEFAULT_PREFERENCES,
};

type Label = 'good' | 'ok' | 'poor';
const cluj = {
  raw: 'Cluj-Napoca',
  city: 'Cluj-Napoca',
  country: 'Romania',
  mode: 'hybrid' as const,
};
const remoteRo = { raw: 'Remote, Romania', country: 'Romania', mode: 'remote' as const };
const munich = { raw: 'München', city: 'München', country: 'Germany', mode: 'onsite' as const };

const job = (
  title: string,
  seniority: MatchJob['seniority'],
  location: MatchJob['location'],
  must: string[],
  nice: string[] = [],
  languages: string[] = ['English'],
): MatchJob => ({
  title,
  seniority,
  location,
  skills: [],
  requirements: { must, nice, languages, source: 'llm' },
});

const LABELLED: [Label, MatchJob][] = [
  [
    'good',
    job(
      'Junior Full-Stack Developer',
      'junior',
      cluj,
      ['TypeScript', 'React', 'Node.js'],
      ['Docker'],
    ),
  ],
  [
    'good',
    job(
      'Frontend Developer Intern',
      'internship',
      cluj,
      ['JavaScript', 'React', 'CSS'],
      ['TypeScript'],
    ),
  ],
  [
    'good',
    job(
      'Junior Node.js Developer',
      'junior',
      remoteRo,
      ['Node.js', 'Express', 'MongoDB'],
      ['Docker'],
    ),
  ],
  [
    'good',
    job('Software Engineering Intern (Web)', 'internship', cluj, [
      'JavaScript',
      'HTML',
      'CSS',
      'Git',
    ]),
  ],
  ['good', job('Junior React Developer', 'junior', remoteRo, ['React', 'TypeScript'], ['Jest'])],
  [
    'good',
    job(
      'Graduate Full-Stack Engineer',
      'junior',
      cluj,
      ['TypeScript', 'Node.js', 'SQL'],
      ['React'],
    ),
  ],
  ['ok', job('Junior Angular Developer', 'junior', cluj, ['TypeScript', 'Angular', 'RxJS'])],
  ['ok', job('Junior Backend Developer (.NET)', 'junior', cluj, ['C#', '.NET', 'SQL'], ['Docker'])],
  [
    'ok',
    job('Junior DevOps Engineer', 'junior', remoteRo, ['Docker', 'Kubernetes', 'Linux'], ['Git']),
  ],
  ['ok', job('Full-Stack Developer', 'mid', cluj, ['TypeScript', 'React', 'Node.js', 'AWS'])],
  [
    'ok',
    job('Junior Python Developer', 'junior', remoteRo, ['Python', 'Django', 'SQL'], ['Docker']),
  ],
  ['ok', job('QA Automation Intern', 'internship', cluj, ['JavaScript', 'Cypress'], ['Git'])],
  [
    'ok',
    job(
      'Frontend Developer (Vue)',
      'junior',
      munich,
      ['JavaScript', 'Vue.js', 'CSS'],
      [],
      ['German'],
    ),
  ],
  [
    'poor',
    job('Senior Java Engineer', 'senior', cluj, ['Java', 'Spring', 'Kafka', 'Microservices']),
  ],
  ['poor', job('Embedded C Developer', 'mid', cluj, ['C', 'RTOS', 'Embedded Linux'])],
  ['poor', job('Data Scientist', 'mid', remoteRo, ['Python', 'Machine Learning', 'Statistics'])],
  [
    'poor',
    job('Lead iOS Engineer', 'lead', munich, ['Swift', 'iOS', 'Objective-C'], [], ['German']),
  ],
  ['poor', job('SAP ABAP Consultant', 'senior', cluj, ['SAP', 'ABAP'])],
  ['poor', job('Senior Golang Engineer', 'senior', munich, ['Go', 'Kubernetes', 'gRPC'])],
  ['poor', job('Unity Game Developer', 'mid', cluj, ['C#', 'Unity', '3D math'])],
];

const scored = LABELLED.map(([label, j]) => ({
  label,
  title: j.title,
  score: computeMatch(profile, j, { now: NOW }).score,
}));
if (process.env.SHOW_SCORES) console.table(scored);
const of = (label: Label) => scored.filter((s) => s.label === label).map((s) => s.score);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe('score on the 20 labelled jobs', () => {
  it('has the 20 jobs', () => {
    expect(LABELLED).toHaveLength(20);
  });

  it('ranks every "good" job above every "poor" one', () => {
    expect(Math.min(...of('good'))).toBeGreaterThan(Math.max(...of('poor')));
  });

  it('orders the labels on average: good > ok > poor', () => {
    expect(mean(of('good'))).toBeGreaterThan(mean(of('ok')));
    expect(mean(of('ok'))).toBeGreaterThan(mean(of('poor')));
  });

  it('puts "good" jobs in the apply-now range and "poor" ones well below it', () => {
    expect(Math.min(...of('good'))).toBeGreaterThanOrEqual(60);
    expect(Math.max(...of('poor'))).toBeLessThan(50);
  });

  it('agrees with the labels on at least 85% of the pairs (ranking quality)', () => {
    const rank = { good: 2, ok: 1, poor: 0 };
    let agree = 0;
    let pairs = 0;
    for (const a of scored)
      for (const b of scored) {
        if (rank[a.label] <= rank[b.label]) continue;
        pairs++;
        if (a.score > b.score) agree++;
      }
    expect(agree / pairs).toBeGreaterThanOrEqual(0.85);
  });
});
