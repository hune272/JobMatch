import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getModelToken } from '@nestjs/mongoose';
import request from 'supertest';
import { hash } from 'bcryptjs';
import { MeSchema, TokenPairSchema } from '@jobmatch/shared';
import { AuthModule } from '../src/auth/auth.module';
import { HealthController } from '../src/health.controller';
import { User } from '../src/users/user.schema';

const EMAIL = 'test@jobmatch.local';
const PASSWORD = 'correct-horse-battery';

/** In-memory stand-in for the Mongoose User model (only what UsersService uses). */
function fakeUserModel(users: Array<Record<string, unknown>>) {
  const result = <T>(value: T) => ({ exec: async () => value });
  return {
    findOne: ({ email }: { email: string }) => result(users.find((u) => u.email === email) ?? null),
    findById: (id: string) => result(users.find((u) => String(u._id) === id) ?? null),
    updateOne: () => result({}),
    create: async (doc: Record<string, unknown>) => doc,
  };
}

describe('auth (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const users = [
      {
        _id: '665f1c2a9b1e8a0012345678',
        email: EMAIL,
        passwordHash: await hash(PASSWORD, 4),
        createdAt: new Date('2026-12-17T00:00:00Z'),
      },
    ];
    const mod = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'test-access', JWT_REFRESH_SECRET: 'test-refresh' })],
        }),
        AuthModule,
      ],
      controllers: [HealthController],
    })
      .overrideProvider(getModelToken(User.name))
      .useValue(fakeUserModel(users))
      .compile();
    app = mod.createNestApplication();
    await app.init();
  });
  afterAll(() => app.close());

  const login = (password: string) =>
    request(app.getHttpServer()).post('/auth/login').send({ email: EMAIL, password });

  it('login with the right password returns a token pair', async () => {
    const res = await login(PASSWORD).expect(200);
    expect(TokenPairSchema.safeParse(res.body).success).toBe(true);
  });

  it('login with a wrong password returns 401', async () => {
    await login('wrong-password').expect(401);
  });

  it('login with an invalid body returns 400', async () => {
    await request(app.getHttpServer()).post('/auth/login').send({ email: 'x' }).expect(400);
  });

  it('/me requires a token', async () => {
    await request(app.getHttpServer()).get('/me').expect(401);
    await request(app.getHttpServer()).get('/me').set('Authorization', 'Bearer nope').expect(401);
  });

  it('/me returns the user with a valid access token', async () => {
    const { body } = await login(PASSWORD).expect(200);
    const res = await request(app.getHttpServer())
      .get('/me')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .expect(200);
    expect(MeSchema.parse(res.body).email).toBe(EMAIL);
  });

  it('refresh issues new tokens; a refresh token is not accepted as access token', async () => {
    const { body } = await login(PASSWORD).expect(200);
    await request(app.getHttpServer())
      .get('/me')
      .set('Authorization', `Bearer ${body.refreshToken}`)
      .expect(401);
    const res = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: body.refreshToken })
      .expect(200);
    expect(TokenPairSchema.safeParse(res.body).success).toBe(true);
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: body.accessToken })
      .expect(401);
  });

  it('/health stays public', async () => {
    await request(app.getHttpServer()).get('/health').expect(200);
  });
});
