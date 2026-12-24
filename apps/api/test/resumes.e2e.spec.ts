import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getModelToken } from '@nestjs/mongoose';
import { getQueueToken } from '@nestjs/bullmq';
import request from 'supertest';
import { hash } from 'bcryptjs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ENRICH_QUEUE,
  MATCH_ALL_JOB,
  MATCH_QUEUE,
  ParsedResumeSchema,
  ProfileSchema,
  RESUME_PARSE_JOB,
  RESUME_QUEUE,
  ResumeSchema,
  type ParsedResume,
} from '@jobmatch/shared';
import { AuthModule } from '../src/auth/auth.module';
import { ResumesModule } from '../src/resumes/resumes.module';
import { decryptFile, uploadKey } from '../src/resumes/file-crypto';
import { User } from '../src/users/user.schema';
import { Resume } from '../src/resumes/resume.schema';
import { Match } from '../src/matches/match.schema';
import { EMBEDDER } from '../src/matches/embedder';
import { Job } from '../src/jobs/job.schema';
import { FakeModel } from './support/fake-model';

const EMAIL = 'test@jobmatch.local';
const PASSWORD = 'correct-horse-battery';
const PDF = join(__dirname, 'fixtures', 'sample-cv.pdf');

describe('resumes (e2e)', () => {
  let app: INestApplication;
  let token: string;
  let uploads: string;
  const resumes = new FakeModel();
  const queue = { add: jest.fn().mockResolvedValue({ id: '1' }) };
  const matchQueue = { add: jest.fn().mockResolvedValue({ id: '2' }) };

  beforeAll(async () => {
    uploads = await mkdtemp(join(tmpdir(), 'jobmatch-uploads-'));
    const users = new FakeModel([{ email: EMAIL, passwordHash: await hash(PASSWORD, 4) }]);
    const mod = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              JWT_ACCESS_SECRET: 'test-access',
              JWT_REFRESH_SECRET: 'test-refresh',
              UPLOADS_DIR: uploads,
            }),
          ],
        }),
        AuthModule,
        ResumesModule,
      ],
    })
      .overrideProvider(getModelToken(User.name))
      .useValue(users)
      .overrideProvider(getModelToken(Resume.name))
      .useValue(resumes)
      .overrideProvider(getQueueToken(RESUME_QUEUE))
      .useValue(queue)
      .overrideProvider(getQueueToken(MATCH_QUEUE))
      .useValue(matchQueue)
      .overrideProvider(getQueueToken(ENRICH_QUEUE))
      .useValue({ add: jest.fn() })
      .overrideProvider(getModelToken(Match.name))
      .useValue(new FakeModel())
      .overrideProvider(getModelToken(Job.name))
      .useValue(new FakeModel())
      .overrideProvider(EMBEDDER)
      .useValue({ embed: jest.fn() })
      .compile();
    app = mod.createNestApplication();
    await app.init();
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: EMAIL, password: PASSWORD });
    token = res.body.accessToken;
  });
  afterAll(async () => {
    await app.close();
    await rm(uploads, { recursive: true, force: true });
  });

  const api = () => ({
    get: (url: string) =>
      request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string) =>
      request(app.getHttpServer()).post(url).set('Authorization', `Bearer ${token}`),
    patch: (url: string) =>
      request(app.getHttpServer()).patch(url).set('Authorization', `Bearer ${token}`),
  });

  it('requires a token', async () => {
    await request(app.getHttpServer()).get('/resumes').expect(401);
  });

  it('rejects a file that is not PDF/DOCX with 400', async () => {
    const res = await api()
      .post('/resumes')
      .attach('file', Buffer.from('just some text'), {
        filename: 'cv.txt',
        contentType: 'text/plain',
      })
      .expect(400);
    expect(res.body.message).toMatch(/PDF sau DOCX/);
  });

  it('rejects a renamed non-PDF even with a .pdf name and PDF MIME type', async () => {
    await api()
      .post('/resumes')
      .attach('file', Buffer.from('hello'), { filename: 'cv.pdf', contentType: 'application/pdf' })
      .expect(400);
  });

  it('rejects a file over 5 MB with 413', async () => {
    const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(5 * 1024 * 1024 + 10)]);
    await api()
      .post('/resumes')
      .attach('file', big, { filename: 'big.pdf', contentType: 'application/pdf' })
      .expect(413);
  });

  it('upload → queued → parsed (by the worker) → edit → confirm', async () => {
    // 1. Upload: text is extracted, the file is stored, a parse job is queued.
    const up = await api()
      .post('/resumes')
      .attach('file', PDF, { contentType: 'application/pdf' })
      .expect(201);
    const resume = ResumeSchema.parse(up.body);
    expect(resume).toMatchObject({ version: 1, status: 'uploaded', fileName: 'sample-cv.pdf' });
    expect(queue.add).toHaveBeenCalledWith(
      RESUME_PARSE_JOB,
      { resumeId: resume.id },
      expect.any(Object),
    );
    const stored = resumes.docs[0];
    expect(String(stored.rawText)).toContain('NestJS');
    // Stored encrypted; decrypts back to the PDF.
    const onDisk = await readFile(join(uploads, String(stored.fileKey)));
    expect(onDisk.subarray(0, 6).toString()).toBe('JMENC1');
    expect(
      decryptFile(onDisk, uploadKey(undefined, process.env.JWT_ACCESS_SECRET ?? 'test-access'))
        .subarray(0, 5)
        .toString(),
    ).toBe('%PDF-');

    // Not parsed yet: cannot be confirmed or edited.
    await api().post(`/resumes/${resume.id}/confirm`).expect(409);
    expect((await api().get('/me/profile').expect(200)).body.resume).toBeNull();

    // 2. What the worker does when it finishes.
    const parsed: ParsedResume = ParsedResumeSchema.parse({
      skills: [
        {
          name: 'React',
          canonical: 'React',
          category: 'framework',
          evidence: 'React',
          known: true,
        },
      ],
      targetRoles: ['Junior Full-Stack Developer'],
    });
    // As Mongo returns it: undefined optional fields come back as null.
    Object.assign(stored, {
      status: 'parsed',
      parsed: { ...parsed, skills: parsed.skills.map((s) => ({ ...s, level: null, years: null })) },
      parseMs: 1234,
    });
    const status = await api().get(`/resumes/${resume.id}/status`).expect(200);
    expect(status.body).toMatchObject({ status: 'parsed', parseMs: 1234, version: 1 });

    // 3. User edits: renamed / added skills are normalized; invalid edits are rejected.
    await api()
      .patch(`/resumes/${resume.id}/parsed`)
      .send({ ...parsed, skills: [{ name: '' }] })
      .expect(400);
    const edited = await api()
      .patch(`/resumes/${resume.id}/parsed`)
      .send({
        ...parsed,
        skills: [
          ...parsed.skills,
          { name: 'nest', canonical: 'nest', category: 'other', evidence: 'NestJS', known: false },
          { name: 'Zapier', canonical: 'Zapier', category: 'tool', evidence: '', known: false },
        ],
      })
      .expect(200);
    expect(edited.body.parsed.skills).toEqual([
      expect.objectContaining({ canonical: 'React', known: true }),
      expect.objectContaining({ canonical: 'NestJS', category: 'framework', known: true }),
      expect.objectContaining({ canonical: 'Zapier', category: 'tool', known: false }),
    ]);

    // 4. Confirm: becomes the active profile.
    const confirmed = await api().post(`/resumes/${resume.id}/confirm`).expect(200);
    expect(confirmed.body.status).toBe('confirmed');
    // every score is recomputed for the new profile
    expect(matchQueue.add).toHaveBeenCalledWith(
      MATCH_ALL_JOB,
      { reason: 'profile' },
      expect.any(Object),
    );
    const profile = ProfileSchema.parse((await api().get('/me/profile').expect(200)).body);
    expect(profile.resume?.id).toBe(resume.id);
    expect(profile.preferences.cities).toEqual(['Cluj-Napoca', 'Remote']);
    expect(profile.preferences.seniority).toEqual(['internship', 'junior']);
  });

  it('a second upload gets version 2; confirming it un-confirms version 1', async () => {
    const up = await api().post('/resumes').attach('file', PDF).expect(201);
    expect(up.body.version).toBe(2);
    Object.assign(resumes.docs[1], { status: 'parsed', parsed: ParsedResumeSchema.parse({}) });
    await api().post(`/resumes/${up.body.id}/confirm`).expect(200);
    const list = (await api().get('/resumes').expect(200)).body;
    expect(list.map((r: { version: number; status: string }) => [r.version, r.status])).toEqual([
      [2, 'confirmed'],
      [1, 'parsed'],
    ]);
  });

  it('updates preferences (partial) and validates them', async () => {
    const res = await api()
      .patch('/me/preferences')
      .send({ extendedMode: true, minSalary: 4000 })
      .expect(200);
    expect(res.body).toMatchObject({
      extendedMode: true,
      minSalary: 4000,
      cities: ['Cluj-Napoca', 'Remote'],
    });
    expect(matchQueue.add).toHaveBeenLastCalledWith(
      MATCH_ALL_JOB,
      { reason: 'preferences' },
      expect.any(Object),
    );
    await api()
      .patch('/me/preferences')
      .send({ workMode: ['moon'] })
      .expect(400);
  });

  it('returns 404 for a resume that does not exist', async () => {
    await api().get('/resumes/665f1c2a9b1e8a0012345678').expect(404);
    await api().get('/resumes/not-an-id').expect(404);
  });
});
