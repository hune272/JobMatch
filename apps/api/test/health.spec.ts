import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { HealthSchema } from '@jobmatch/shared';
import { HealthController } from '../src/health.controller';

describe('GET /health', () => {
  let app: INestApplication;
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ controllers: [HealthController] }).compile();
    app = mod.createNestApplication();
    await app.init();
  });
  afterAll(() => app.close());

  it('returns ok', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(HealthSchema.safeParse(res.body).success).toBe(true);
  });
});
