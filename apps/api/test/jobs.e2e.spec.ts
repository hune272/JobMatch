import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getModelToken } from '@nestjs/mongoose';
import { getQueueToken } from '@nestjs/bullmq';
import request from 'supertest';
import { hash } from 'bcryptjs';
import {
  CompanySchema,
  COMPANY_DETECT_JOB,
  ENRICH_QUEUE,
  JOB_IMPORT_JOB,
  JOBS_QUEUE,
  JobListQuerySchema,
  JobListResponseSchema,
  MATCH_ALL_JOB,
  MATCH_EXPLAIN_JOB,
  MATCH_JOBS_JOB,
  MATCH_QUEUE,
  MatchSchema,
  SemanticSearchResponseSchema,
  JobSchema,
  SOURCE_RUN_JOB,
  SourceInfoSchema,
} from '@jobmatch/shared';
import { AuthModule } from '../src/auth/auth.module';
import { User } from '../src/users/user.schema';
import { JobsModule } from '../src/jobs/jobs.module';
import { Job } from '../src/jobs/job.schema';
import { buildJobQuery } from '../src/jobs/job-query';
import { CompaniesModule } from '../src/companies/companies.module';
import { Company } from '../src/companies/company.schema';
import { nameFromUrl } from '../src/companies/companies.service';
import { SourceRun, SourcesModule } from '../src/sources/sources';
import { Match } from '../src/matches/match.schema';
import { EMBEDDER } from '../src/matches/embedder';
import { Resume } from '../src/resumes/resume.schema';
import { FakeModel } from './support/fake-model';

const EMAIL = 'test@jobmatch.local';
const PASSWORD = 'correct-horse-battery';

describe('buildJobQuery', () => {
  it('defaults to active jobs that are not duplicates, newest first', () => {
    const { filter, sort, skip, limit } = buildJobQuery(JobListQuerySchema.parse({}));
    expect(filter).toEqual({
      duplicateOf: { $exists: false },
      importStatus: { $nin: ['importing', 'failed'] },
      expired: false,
    });
    expect(sort).toEqual({ postedAt: -1, firstSeenAt: -1, _id: -1 });
    expect({ skip, limit }).toEqual({ skip: 0, limit: 20 });
  });

  it('maps every filter', () => {
    const { filter, sort, skip } = buildJobQuery(
      JobListQuerySchema.parse({
        q: 'backend node',
        city: 'cluj napoca',
        remote: 'hybrid',
        seniority: 'junior',
        skills: 'nodejs,React.js',
        source: 'lever',
        company: 'acme',
        postedAfter: '2026-12-01',
        includeExpired: 'true',
        sort: 'company',
        page: '3',
      }),
    );
    expect(filter).toMatchObject({
      $text: { $search: 'backend node' },
      'location.mode': 'hybrid',
      seniority: 'junior',
      skills: { $all: ['Node.js', 'React'] },
      source: 'lever',
      postedAt: { $gte: new Date('2026-12-01') },
    });
    expect(filter.expired).toBeUndefined();
    expect((filter['location.city'] as RegExp).test('Cluj-Napoca')).toBe(true);
    expect((filter.company as RegExp).test('ACME Software')).toBe(true);
    expect(sort).toEqual({ company: 1, postedAt: -1, _id: -1 });
    expect(skip).toBe(40);
  });
});

describe('nameFromUrl', () => {
  it('uses the ATS token or the domain', () => {
    expect(nameFromUrl('https://jobs.lever.co/acme-cluj')).toBe('Acme Cluj');
    expect(nameFromUrl('https://careers.example.ro/jobs')).toBe('Example');
  });
});

describe('jobs, companies and sources (e2e)', () => {
  let app: INestApplication;
  let token: string;
  const jobs = new FakeModel();
  const companies = new FakeModel();
  const runs = new FakeModel();
  const enrichQueue = { add: jest.fn().mockResolvedValue({ id: '1' }) };
  const jobsQueue = { add: jest.fn().mockResolvedValue({ id: '2' }) };
  const matchQueue = { add: jest.fn().mockResolvedValue({ id: '3' }) };
  const matches = new FakeModel();
  const resumes = new FakeModel();
  let users: FakeModel;
  const embedder = { embed: jest.fn().mockResolvedValue([1, 0, 0]) };

  beforeAll(async () => {
    users = new FakeModel([{ email: EMAIL, passwordHash: await hash(PASSWORD, 4) }]);
    const mod = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'test-access', JWT_REFRESH_SECRET: 'test-refresh' })],
        }),
        AuthModule,
        JobsModule,
        CompaniesModule,
        SourcesModule,
      ],
    })
      .overrideProvider(getModelToken(User.name))
      .useValue(users)
      .overrideProvider(getModelToken(Job.name))
      .useValue(jobs)
      .overrideProvider(getModelToken(Company.name))
      .useValue(companies)
      .overrideProvider(getModelToken(SourceRun.name))
      .useValue(runs)
      .overrideProvider(getQueueToken(ENRICH_QUEUE))
      .useValue(enrichQueue)
      .overrideProvider(getQueueToken(JOBS_QUEUE))
      .useValue(jobsQueue)
      .overrideProvider(getQueueToken(MATCH_QUEUE))
      .useValue(matchQueue)
      .overrideProvider(getModelToken(Match.name))
      .useValue(matches)
      .overrideProvider(getModelToken(Resume.name))
      .useValue(resumes)
      .overrideProvider(EMBEDDER)
      .useValue(embedder)
      .compile();
    app = mod.createNestApplication();
    await app.init();
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: EMAIL, password: PASSWORD });
    token = res.body.accessToken;
  });
  afterAll(() => app.close());

  const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);
  const get = (url: string) => auth(request(app.getHttpServer()).get(url));
  const post = (url: string) => auth(request(app.getHttpServer()).post(url));
  const del = (url: string) => auth(request(app.getHttpServer()).delete(url));

  it('requires a token', async () => {
    await request(app.getHttpServer()).get('/companies').expect(401);
  });

  describe('POST /jobs/import', () => {
    it('refuses LinkedIn / eJobs / BestJobs links without pasted text', async () => {
      const res = await post('/jobs/import')
        .send({ url: 'https://www.linkedin.com/jobs/view/123' })
        .expect(400);
      expect(JSON.stringify(res.body)).toMatch(/lipește textul/);
      expect(enrichQueue.add).not.toHaveBeenCalled();
    });

    it('accepts pasted text and queues the import', async () => {
      const text =
        'Junior Backend Developer at Acme, Cluj-Napoca. Node.js, NestJS, MongoDB. '.repeat(3);
      const res = await post('/jobs/import')
        .send({ url: 'https://www.linkedin.com/jobs/view/123', text })
        .expect(202);
      const job = JobSchema.parse(res.body);
      expect(job).toMatchObject({
        source: 'manual',
        importStatus: 'importing',
        description: text.trim(),
      });
      expect(enrichQueue.add).toHaveBeenCalledWith(
        JOB_IMPORT_JOB,
        { jobId: job.id },
        expect.any(Object),
      );

      const again = await get(`/jobs/${job.id}`).expect(200);
      expect(again.body.importStatus).toBe('importing');
    });

    it('validates the body', async () => {
      await post('/jobs/import').send({}).expect(400);
      await post('/jobs/import').send({ url: 'ftp://x.test/job' }).expect(400);
      await post('/jobs/import').send({ text: 'too short' }).expect(400);
    });
  });

  it('GET /jobs/:id → 404 for unknown or malformed ids', async () => {
    await get('/jobs/not-an-id').expect(404);
    await get('/jobs/64b7f0000000000000000000').expect(404);
  });

  describe('companies', () => {
    it('follows by careers URL and queues ATS detection', async () => {
      const res = await post('/companies/follow')
        .send({ careersUrl: 'https://jobs.lever.co/acme-cluj' })
        .expect(201);
      const company = CompanySchema.parse(res.body);
      expect(company).toMatchObject({ name: 'Acme Cluj', detectStatus: 'pending', jobCount: 0 });
      expect(jobsQueue.add).toHaveBeenCalledWith(
        COMPANY_DETECT_JOB,
        { companyId: company.id },
        expect.any(Object),
      );
    });

    it('does not create the same company twice', async () => {
      await post('/companies/follow').send({ name: 'ACME cluj' }).expect(201);
      expect(companies.docs).toHaveLength(1);
      const list = await get('/companies').expect(200);
      expect(list.body).toHaveLength(1);
    });

    it('unfollows', async () => {
      const id = String(companies.docs[0]._id);
      await del(`/companies/${id}/follow`).expect(204);
      expect((await get('/companies').expect(200)).body).toHaveLength(0);
      await del(`/companies/${id}/follow`).expect(404);
    });

    it('needs a name or a URL', async () => {
      await post('/companies/follow').send({}).expect(400);
      await post('/companies/follow').send({ careersUrl: 'not a url' }).expect(400);
    });
  });

  describe('sources', () => {
    it('lists every source; Jooble is off without a key, robots-blocked ones by default', async () => {
      const res = await get('/sources').expect(200);
      const list = SourceInfoSchema.array().parse(res.body);
      expect(list.map((s) => s.name)).toEqual([
        'greenhouse',
        'lever',
        'ashby',
        'smartrecruiters',
        'recruitee',
        'arbeitnow',
        'remotive',
        'jooble',
      ]);
      expect(list.find((s) => s.name === 'jooble')).toMatchObject({ enabled: false });
      expect(list.find((s) => s.name === 'arbeitnow')).toMatchObject({
        enabled: true,
        kind: 'feed',
      });
      // robots.txt forbids their API: off unless STRICT_ROBOTS=false
      for (const name of ['remotive', 'smartrecruiters']) {
        expect(list.find((s) => s.name === name)).toMatchObject({
          enabled: false,
          disabledReason: expect.stringContaining('robots.txt'),
        });
      }
    });

    it('queues a manual run; unknown source → 404', async () => {
      await post('/sources/remotive/run').expect(202);
      expect(jobsQueue.add).toHaveBeenCalledWith(
        SOURCE_RUN_JOB,
        { source: 'remotive', trigger: 'manual' },
        expect.any(Object),
      );
      await post('/sources/linkedin/run').expect(404);
    });
  });

  describe('match scores', () => {
    const now = new Date();
    const breakdown = { must: 1, nice: 0.5, semantic: 0.8, level: 1, location: 1, language: 1 };
    let ids: string[];

    beforeAll(async () => {
      jobs.docs.length = 0;
      const base = {
        source: 'lever',
        url: 'https://jobs.lever.co/x/1',
        company: 'Acme',
        location: { raw: 'Cluj-Napoca', city: 'Cluj-Napoca', mode: 'hybrid' },
        skills: ['TypeScript'],
        expired: false,
        enrichment: 'keywords',
        firstSeenAt: now,
        lastSeenAt: now,
      };
      const docs = await Promise.all(
        [
          { title: 'Low', postedAt: new Date('2026-12-10'), embedding: [0, 1, 0] },
          { title: 'High', postedAt: new Date('2026-12-01'), embedding: [1, 0, 0] },
          { title: 'Unscored', postedAt: new Date('2026-12-15'), embedding: [0.7, 0.7, 0] },
        ].map((d) => jobs.create({ ...base, ...d })),
      );
      ids = docs.map((d) => String(d._id));
      const userId = users.docs[0]._id;
      for (const [i, score] of [
        [0, 41],
        [1, 88],
      ] as const) {
        await matches.create({
          userId,
          jobId: docs[i]._id,
          resumeVersion: 1,
          score,
          breakdown,
          weights: breakdown,
          matched: ['TypeScript'],
          partial: [],
          missing: score > 50 ? [] : ['Kotlin'],
          matchedNice: [],
          missingNice: [],
          blockers: [],
          capped: false,
          explanationStatus: 'none',
          computedAt: now,
        });
      }
    });

    it('lists jobs with their score, best first with sort=score, and filters by minScore', async () => {
      const all = JobListResponseSchema.parse((await get('/jobs').expect(200)).body);
      expect(all.items.map((j) => j.title)).toEqual(['Unscored', 'Low', 'High']);
      expect(all.items[0].match).toBeUndefined();
      expect(all.items[1].match).toEqual({
        score: 41,
        matched: ['TypeScript'],
        missing: ['Kotlin'],
        capped: false,
      });

      const best = JobListResponseSchema.parse((await get('/jobs?sort=score').expect(200)).body);
      expect(best.items.map((j) => [j.title, j.match?.score])).toEqual([
        ['High', 88],
        ['Low', 41],
      ]);
      expect(best.total).toBe(2);

      const min = JobListResponseSchema.parse((await get('/jobs?minScore=50').expect(200)).body);
      expect(min.items.map((j) => j.title)).toEqual(['High']);
      await get('/jobs?minScore=101').expect(400);
    });

    it('GET /matches/:jobId returns the breakdown and asks once for the explanation', async () => {
      const res = await get(`/matches/${ids[1]}`).expect(200);
      const match = MatchSchema.parse(res.body);
      expect(match).toMatchObject({ score: 88, explanationStatus: 'pending' });
      expect(enrichQueue.add).toHaveBeenCalledWith(
        MATCH_EXPLAIN_JOB,
        { userId: String(users.docs[0]._id), jobId: ids[1] },
        expect.objectContaining({ lifo: true }),
      );
      enrichQueue.add.mockClear();
      await get(`/matches/${ids[1]}`).expect(200);
      expect(enrichQueue.add).not.toHaveBeenCalled();
    });

    it('GET /matches/:jobId → 404 and queues scoring when there is no score yet', async () => {
      await get(`/matches/${ids[2]}`).expect(404);
      expect(matchQueue.add).toHaveBeenCalledWith(
        MATCH_JOBS_JOB,
        { jobIds: [ids[2]] },
        expect.any(Object),
      );
      await get('/matches/not-an-id').expect(404);
    });

    it('POST /matches/recompute queues every score', async () => {
      await post('/matches/recompute').expect(202);
      expect(matchQueue.add).toHaveBeenCalledWith(
        MATCH_ALL_JOB,
        { reason: 'manual' },
        expect.any(Object),
      );
    });

    it('semantic search: closest jobs to a text (exact scan without Atlas)', async () => {
      const res = await post('/jobs/search/semantic')
        .send({ query: 'typescript backend' })
        .expect(200);
      const body = SemanticSearchResponseSchema.parse(res.body);
      expect(embedder.embed).toHaveBeenCalledWith('typescript backend');
      expect(body.items.map((j) => j.title)).toEqual(['High', 'Unscored', 'Low']);
      expect(body.items[0]).toMatchObject({ similarity: 1, match: { score: 88 } });
    });

    it('semantic search by profile needs a profile embedding', async () => {
      await post('/jobs/search/semantic').send({}).expect(409);
      await resumes.create({
        userId: users.docs[0]._id,
        version: 1,
        status: 'confirmed',
        embedding: [0, 1, 0],
      });
      const res = await post('/jobs/search/semantic').send({ limit: 1 }).expect(200);
      expect(res.body.items.map((j: { title: string }) => j.title)).toEqual(['Low']);
      await post('/jobs/search/semantic').send({ query: 'x' }).expect(400);
    });
  });
});
