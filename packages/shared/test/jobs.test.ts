import { describe, expect, it } from 'vitest';
import {
  robotsDisabledReason,
  JobImportSchema,
  JobListQuerySchema,
  detectAtsFromUrl,
  detectSeniority,
  extractSkillsFromText,
  isBlockedImportUrl,
  jobFingerprint,
  parseLocation,
} from '../src';

describe('detectAtsFromUrl', () => {
  it.each([
    ['https://boards.greenhouse.io/acme', 'greenhouse', 'acme'],
    ['https://job-boards.greenhouse.io/acme/jobs/123', 'greenhouse', 'acme'],
    ['https://boards.greenhouse.io/embed/job_board?for=acme', 'greenhouse', 'acme'],
    ['https://jobs.lever.co/acme/abc-123', 'lever', 'acme'],
    ['https://jobs.eu.lever.co/acme', 'lever', 'acme'],
    ['https://jobs.ashbyhq.com/acme', 'ashby', 'acme'],
    ['https://jobs.smartrecruiters.com/Acme1/744000', 'smartrecruiters', 'Acme1'],
    ['https://acme.recruitee.com/o/backend-dev', 'recruitee', 'acme'],
  ])('%s → %s/%s', (url, ats, token) => {
    expect(detectAtsFromUrl(url)).toEqual({ ats, token });
  });

  it('returns null for other sites', () => {
    expect(detectAtsFromUrl('https://www.acme.ro/cariere')).toBeNull();
    expect(detectAtsFromUrl('not a url')).toBeNull();
  });
});

describe('import rules', () => {
  it('blocks LinkedIn, eJobs and BestJobs URLs (subdomains too)', () => {
    expect(isBlockedImportUrl('https://www.linkedin.com/jobs/view/1')).toBe(true);
    expect(isBlockedImportUrl('https://www.ejobs.ro/user/locuri-de-munca/x/1')).toBe(true);
    expect(isBlockedImportUrl('https://www.bestjobs.eu/loc-de-munca/x')).toBe(true);
    expect(isBlockedImportUrl('https://jobs.lever.co/acme/1')).toBe(false);
  });

  it('requires pasted text for blocked sites', () => {
    expect(JobImportSchema.safeParse({ url: 'https://www.linkedin.com/jobs/view/1' }).success).toBe(
      false,
    );
    const text = 'Backend developer Node.js '.repeat(5);
    expect(
      JobImportSchema.safeParse({ url: 'https://www.linkedin.com/jobs/view/1', text }).success,
    ).toBe(true);
    expect(JobImportSchema.safeParse({ url: 'https://jobs.lever.co/acme/1' }).success).toBe(true);
    expect(JobImportSchema.safeParse({}).success).toBe(false);
  });
});

describe('job text helpers', () => {
  it('fingerprint ignores case, accents, legal suffixes and gender tags', () => {
    expect(jobFingerprint('Acme S.R.L.', 'Backend Developer (m/w/d)', 'Cluj-Napoca')).toBe(
      jobFingerprint('ACME', 'backend developer', 'cluj napoca'),
    );
    expect(jobFingerprint('Acme', 'Backend Developer', 'Cluj')).not.toBe(
      jobFingerprint('Acme', 'Frontend Developer', 'Cluj'),
    );
  });

  it.each([
    ['Software Engineering Intern', 'internship'],
    ['Junior Backend Developer', 'junior'],
    ['Senior Data Engineer', 'senior'],
    ['Tech Lead, Platform', 'lead'],
    ['Backend Developer', undefined],
  ])('seniority of %s', (title, level) => {
    expect(detectSeniority(title)).toBe(level);
  });

  it('parses locations', () => {
    expect(parseLocation('Cluj-Napoca, Romania')).toEqual({
      raw: 'Cluj-Napoca, Romania',
      city: 'Cluj-Napoca',
      country: 'Romania',
      mode: 'unknown',
    });
    expect(parseLocation('Cluj')).toMatchObject({ city: 'Cluj-Napoca', country: 'Romania' });
    expect(parseLocation('Remote - Europe')).toEqual({ raw: 'Remote - Europe', mode: 'remote' });
    expect(parseLocation('Berlin', { remote: true })).toMatchObject({
      city: 'Berlin',
      mode: 'remote',
    });
    expect(parseLocation('Bucharest, RO (Hybrid)').mode).toBe('hybrid');
  });

  it('extracts taxonomy skills from free text without common-word false positives', () => {
    const text =
      'We use Node.js, NestJS and React with TypeScript. Experience with PostgreSQL or MongoDB, ' +
      'Docker and k8s is a plus. You will go the extra mile, test your code and ship features.';
    const skills = extractSkillsFromText(text);
    expect(skills).toEqual(
      expect.arrayContaining([
        'Node.js',
        'NestJS',
        'React',
        'TypeScript',
        'PostgreSQL',
        'MongoDB',
        'Docker',
        'Kubernetes',
      ]),
    );
    expect(skills).not.toContain('Go');
    expect(skills).not.toContain('Unit testing');
    expect(extractSkillsFromText('Backend in Go and C# / .NET')).toEqual(
      expect.arrayContaining(['Go', 'C#', '.NET']),
    );
  });
});

describe('JobListQuerySchema', () => {
  it('parses query strings with defaults', () => {
    const q = JobListQuerySchema.parse({
      skills: 'React, Node.js',
      page: '2',
      includeExpired: 'true',
    });
    expect(q).toMatchObject({
      skills: ['React', 'Node.js'],
      page: 2,
      pageSize: 20,
      sort: 'date',
      includeExpired: true,
    });
    expect(JobListQuerySchema.safeParse({ postedAfter: 'yesterday' }).success).toBe(false);
  });
});

describe('robotsDisabledReason', () => {
  it('turns off sources whose robots.txt forbids the API, unless STRICT_ROBOTS=false', () => {
    expect(robotsDisabledReason('remotive', {})).toMatch(/robots\.txt/);
    expect(robotsDisabledReason('smartrecruiters', { STRICT_ROBOTS: 'true' })).toBeDefined();
    expect(robotsDisabledReason('remotive', { STRICT_ROBOTS: 'false' })).toBeUndefined();
    expect(robotsDisabledReason('greenhouse', {})).toBeUndefined();
  });
});

describe('buildJobQuery: salary filter', () => {
  it('keeps only jobs that show a salary reaching the minimum', async () => {
    const { buildJobQuery, JobListQuerySchema } = await import('../src');
    const { filter } = buildJobQuery(JobListQuerySchema.parse({ minSalary: '6000' }));
    expect(filter.$or).toEqual([
      { 'salary.max': { $gte: 6000 } },
      { 'salary.max': { $exists: false }, 'salary.min': { $gte: 6000 } },
    ]);
    expect(buildJobQuery(JobListQuerySchema.parse({})).filter.$or).toBeUndefined();
  });
});
