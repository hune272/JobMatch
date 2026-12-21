import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getModelToken } from '@nestjs/mongoose';
import { getQueueToken } from '@nestjs/bullmq';
import request from 'supertest';
import { hash } from 'bcryptjs';
import {
  APPLICATION_TAILOR_JOB,
  ApplicationSchema,
  ENRICH_QUEUE,
  LEARNING_PLAN_JOB,
  LearningPlanSchema,
  MATCH_ALL_JOB,
  MATCH_QUEUE,
  RecommendationsResponseSchema,
  SavedSearchSchema,
  SkillGapsResponseSchema,
} from '@jobmatch/shared';
import { AuthModule } from '../src/auth/auth.module';
import { User } from '../src/users/user.schema';
import { Job } from '../src/jobs/job.schema';
import { Match } from '../src/matches/match.schema';
import { EMBEDDER } from '../src/matches/embedder';
import { Resume } from '../src/resumes/resume.schema';
import { Company } from '../src/companies/company.schema';
import { RecommendationsModule } from '../src/recommendations/recommendations.module';
import { Learning } from '../src/recommendations/learning.schema';
import { ApplicationsModule } from '../src/applications/applications.module';
import { ApplicationEntity } from '../src/applications/application.schema';
import {
  SavedSearchEntity,
  SavedSearchesModule,
  unsubscribeToken,
} from '../src/saved-searches/saved-searches';
import { FakeModel } from './support/fake-model';

const EMAIL = 'test@jobmatch.local';
const PASSWORD = 'correct-horse-battery';

describe('recommendations, skill gaps, tracker and saved searches (e2e)', () => {
  let app: INestApplication;
  let token: string;
  let users: FakeModel;
  const jobs = new FakeModel();
  const matches = new FakeModel();
  const resumes = new FakeModel();
  const companies = new FakeModel();
  const learning = new FakeModel();
  const applications = new FakeModel();
  const searches = new FakeModel();
  const llmQueue = { add: jest.fn().mockResolvedValue({ id: '1' }) };
  const matchQueue = { add: jest.fn().mockResolvedValue({ id: '2' }) };
  const ids: Record<string, string> = {};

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
        RecommendationsModule,
        ApplicationsModule,
        SavedSearchesModule,
      ],
    })
      .overrideProvider(getModelToken(User.name))
      .useValue(users)
      .overrideProvider(getModelToken(Job.name))
      .useValue(jobs)
      .overrideProvider(getModelToken(Match.name))
      .useValue(matches)
      .overrideProvider(getModelToken(Resume.name))
      .useValue(resumes)
      .overrideProvider(getModelToken(Company.name))
      .useValue(companies)
      .overrideProvider(getModelToken(Learning.name))
      .useValue(learning)
      .overrideProvider(getModelToken(ApplicationEntity.name))
      .useValue(applications)
      .overrideProvider(getModelToken(SavedSearchEntity.name))
      .useValue(searches)
      .overrideProvider(getQueueToken(ENRICH_QUEUE))
      .useValue(llmQueue)
      .overrideProvider(getQueueToken(MATCH_QUEUE))
      .useValue(matchQueue)
      .overrideProvider(EMBEDDER)
      .useValue({ embed: jest.fn() })
      .compile();
    app = mod.createNestApplication();
    await app.init();
    token = (
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: EMAIL, password: PASSWORD })
    ).body.accessToken;

    const userId = users.docs[0]._id;
    const now = Date.now();
    const days = (n: number) => new Date(now - n * 86_400_000);
    const base = {
      source: 'lever',
      url: 'https://jobs.lever.co/x/1',
      location: { raw: 'Cluj-Napoca', city: 'Cluj-Napoca', mode: 'hybrid' },
      skills: ['TypeScript'],
      expired: false,
      enrichment: 'llm',
      firstSeenAt: days(3),
      lastSeenAt: days(0),
    };
    const breakdown = { must: 1, nice: 1, semantic: 0.8, level: 1, location: 1, language: 1 };
    const rows: Array<[string, string, Record<string, unknown>, Record<string, unknown>]> = [
      ['ready', 'Acme', { postedAt: days(2) }, { score: 78, missing: [], missingNice: ['Redis'] }],
      ['old', 'Acme', { postedAt: days(90) }, { score: 80, missing: [], missingNice: [] }],
      ['almost', 'Beta', { postedAt: days(5) }, { score: 55, missing: ['Kubernetes'] }],
      ['almost2', 'Beta', { postedAt: days(5) }, { score: 52, missing: ['Kubernetes', 'Go'] }],
      ['far', 'Gamma', { postedAt: days(1) }, { score: 30, missing: ['Rust'] }],
      ['expired', 'Acme', { postedAt: days(1), expired: true }, { score: 95, missing: [] }],
    ];
    for (const [key, company, job, m] of rows) {
      const doc = await jobs.create({
        ...base,
        title: key,
        company,
        companyKey: company.toLowerCase(),
        ...job,
      });
      ids[key] = String(doc._id);
      await matches.create({
        userId,
        jobId: doc._id,
        resumeVersion: 1,
        breakdown: key === 'far' ? { ...breakdown, semantic: 0.2 } : breakdown,
        weights: breakdown,
        matched: ['TypeScript'],
        partial: [],
        missingNice: [],
        matchedNice: [],
        blockers: [],
        capped: false,
        explanationStatus: 'none',
        computedAt: new Date(),
        ...m,
      });
    }
    await companies.create({ name: 'Gamma', nameKey: 'gamma', followedBy: [userId] });
    await resumes.create({
      userId,
      version: 1,
      status: 'confirmed',
      parsed: {
        skills: [
          {
            name: 'TypeScript',
            canonical: 'TypeScript',
            category: 'language',
            evidence: 'x',
            known: true,
          },
        ],
        experience: [],
        projects: [],
        education: [],
        languages: [],
        targetRoles: [],
      },
    });
  });
  afterAll(() => app.close());

  const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);
  const http = () => request(app.getHttpServer());
  const get = (url: string) => auth(http().get(url));
  const post = (url: string) => auth(http().post(url));
  const patch = (url: string) => auth(http().patch(url));
  const del = (url: string) => auth(http().delete(url));

  it('requires a token', async () => {
    await http().get('/recommendations').expect(401);
  });

  it('GET /recommendations: apply now, almost and companies to watch', async () => {
    const res = RecommendationsResponseSchema.parse(
      (await get('/recommendations').expect(200)).body,
    );
    expect(res.applyNow.map((j) => j.title)).toEqual(['ready']);
    expect(res.applyNow[0]).toMatchObject({ missingNice: ['Redis'], match: { score: 78 } });
    expect(res.almost.map((j) => [j.title, j.toLearn])).toEqual([
      ['almost', ['Kubernetes']],
      ['almost2', ['Kubernetes', 'Go']],
    ]);
    // Acme (2 good jobs) and Beta (2); Gamma is followed; the expired job does not count.
    expect(res.companies.map((c) => [c.company, c.jobs])).toEqual([
      ['Acme', 2],
      ['Beta', 2],
    ]);
    expect(res.scored).toBe(5);
  });

  it('GET /recommendations/skill-gaps ranks missing skills of relevant jobs', async () => {
    const res = SkillGapsResponseSchema.parse(
      (await get('/recommendations/skill-gaps').expect(200)).body,
    );
    expect(res.considered).toBe(4);
    expect(res.items.map((g) => [g.skill, g.jobs, g.unlocks])).toEqual([
      ['Kubernetes', 2, 1],
      ['Go', 1, 0],
    ]);
  });

  describe('learning', () => {
    it('GET plan: official docs now, the LLM plan is queued once', async () => {
      const first = LearningPlanSchema.parse(
        (await get('/skill-gaps/kubernetes/plan').expect(200)).body,
      );
      expect(first).toMatchObject({
        skill: 'Kubernetes',
        planStatus: 'pending',
        inProfile: false,
        resources: [{ url: 'https://kubernetes.io/docs/tutorials/' }],
      });
      await get('/skill-gaps/Kubernetes/plan').expect(200);
      const queued = llmQueue.add.mock.calls.filter(([name]) => name === LEARNING_PLAN_JOB);
      expect(queued).toHaveLength(1);
      expect(queued[0][1]).toEqual({ userId: String(users.docs[0]._id), skill: 'Kubernetes' });
    });

    it('PATCH status, then the skill shows it in the gap list', async () => {
      await patch('/skill-gaps/Kubernetes').send({ status: 'learning' }).expect(200);
      await patch('/skill-gaps/Kubernetes').send({ status: 'maybe' }).expect(400);
      const res = SkillGapsResponseSchema.parse(
        (await get('/recommendations/skill-gaps').expect(200)).body,
      );
      expect(res.items[0]).toMatchObject({ skill: 'Kubernetes', status: 'learning' });
      expect(res.tracked).toEqual([{ skill: 'Kubernetes', status: 'learning' }]);
    });

    it('adds to the profile only a learned skill, then recomputes the scores', async () => {
      await post('/skill-gaps/Kubernetes/add-to-profile').expect(409);
      await patch('/skill-gaps/Kubernetes').send({ status: 'learned' }).expect(200);
      await post('/skill-gaps/Kubernetes/add-to-profile').expect(201);
      const skills = (resumes.docs[0].parsed as { skills: Array<{ canonical: string }> }).skills;
      expect(skills.map((s) => s.canonical)).toEqual(['TypeScript', 'Kubernetes']);
      expect(matchQueue.add).toHaveBeenCalledWith(
        MATCH_ALL_JOB,
        { reason: 'profile' },
        expect.anything(),
      );
      await post('/skill-gaps/Kubernetes/add-to-profile').expect(409);
    });
  });

  describe('applications', () => {
    let id: string;

    it('saves a job to the tracker once', async () => {
      const res = ApplicationSchema.parse(
        (await post('/applications').send({ jobId: ids.ready }).expect(201)).body,
      );
      id = res.id;
      expect(res).toMatchObject({ status: 'saved', job: { title: 'ready' }, tailorStatus: 'none' });
      expect(res.history.map((h) => h.status)).toEqual(['saved']);
      await post('/applications').send({ jobId: ids.ready }).expect(409);
      await post('/applications').send({ jobId: '6b2838531520d9e3a6b11cc0' }).expect(404);
    });

    it('moves between statuses, keeps the history and sets the application date', async () => {
      const res = ApplicationSchema.parse(
        (
          await patch(`/applications/${id}`)
            .send({ status: 'applied', notes: 'trimis' })
            .expect(200)
        ).body,
      );
      expect(res.status).toBe('applied');
      expect(res.notes).toBe('trimis');
      expect(res.appliedAt).toBeDefined();
      expect(res.history.map((h) => h.status)).toEqual(['saved', 'applied']);
      await patch(`/applications/${id}`).send({}).expect(400);
      await patch(`/applications/${id}`).send({ status: 'ghosted' }).expect(400);
    });

    it('lists by job and queues CV advice', async () => {
      const list = (await get(`/applications?jobId=${ids.ready}`).expect(200)).body;
      expect(list).toHaveLength(1);
      expect((await get(`/applications?jobId=${ids.far}`).expect(200)).body).toEqual([]);
      const res = ApplicationSchema.parse(
        (await post(`/applications/${id}/tailor`).expect(202)).body,
      );
      expect(res.tailorStatus).toBe('pending');
      expect(llmQueue.add).toHaveBeenCalledWith(
        APPLICATION_TAILOR_JOB,
        { userId: String(users.docs[0]._id), applicationId: id },
        expect.objectContaining({ lifo: true }),
      );
    });

    it('deletes', async () => {
      await del(`/applications/${id}`).expect(204);
      await del(`/applications/${id}`).expect(404);
    });
  });

  describe('saved searches', () => {
    it('saves the filters, counts new jobs since last opened, deletes', async () => {
      const created = SavedSearchSchema.parse(
        (
          await post('/saved-searches')
            .send({ name: 'Cluj hibrid', filters: { city: 'cluj', remote: 'hybrid', page: '2' } })
            .expect(201)
        ).body,
      );
      expect(created).toMatchObject({
        filters: { city: 'cluj', remote: 'hybrid' },
        alertFrequency: 'none',
        newCount: 0,
      });
      // Opened a minute ago; one job came after.
      searches.docs[0].lastRunAt = new Date(Date.now() - 60_000);
      await jobs.create({
        source: 'lever',
        title: 'new one',
        company: 'Delta',
        location: { raw: 'Cluj', city: 'Cluj-Napoca', mode: 'hybrid' },
        expired: false,
        firstSeenAt: new Date(),
      });
      const [listed] = (await get('/saved-searches').expect(200)).body;
      expect(listed.newCount).toBe(1);
      const seen = (await post(`/saved-searches/${created.id}/seen`).expect(200)).body;
      expect(seen.newCount).toBe(0);
      const updated = (
        await patch(`/saved-searches/${created.id}`).send({ alertFrequency: 'daily' }).expect(200)
      ).body;
      expect(updated.alertFrequency).toBe('daily');
      await post('/saved-searches')
        .send({ name: 'x', filters: { remote: 'mars' } })
        .expect(422);
      // The link in the alert e-mail works without logging in, only with the right token.
      await http()
        .get(`/saved-searches/${created.id}/unsubscribe?token=nope`)
        .expect(200, /invalid/);
      const token = unsubscribeToken(created.id, 'test-access');
      await http()
        .get(`/saved-searches/${created.id}/unsubscribe?token=${token}`)
        .expect(200, /e oprită/);
      expect(searches.docs[0].alertFrequency).toBe('none');
      await del(`/saved-searches/${created.id}`).expect(204);
      expect((await get('/saved-searches').expect(200)).body).toEqual([]);
    });
  });
});
