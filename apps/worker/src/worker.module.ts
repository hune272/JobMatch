import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import Redis from 'ioredis';
import {
  ALERTS_QUEUE,
  ENRICH_QUEUE,
  JOBS_QUEUE,
  MATCH_QUEUE,
  PING_QUEUE,
  RESUME_QUEUE,
  isStrictRobots,
} from '@jobmatch/shared';
import { PingProcessor } from './ping.processor';
import { AI_PROVIDER } from './ai/ai-provider';
import { OllamaProvider } from './ai/ollama.provider';
import { MockAiProvider } from './ai/mock.provider';
import { Resume, ResumeSchema } from './resume/resume.model';
import { ResumeParseProcessor } from './resume/resume-parse.processor';
import { CompanyEntity, CompanyEntitySchema } from './jobs/models/company.model';
import { JobEntity, JobEntitySchema } from './jobs/models/job.model';
import { SourceRunEntity, SourceRunEntitySchema } from './jobs/models/source-run.model';
import { UserView, UserViewSchema } from './jobs/models/user.model';
import { DEFAULT_USER_AGENT, HttpClient } from './jobs/http/http-client';
import { RedisCache } from './jobs/http/redis-cache';
import { IngestService } from './jobs/ingest.service';
import { SourceRunner } from './jobs/source-runner.service';
import { IngestScheduler, JobsProcessor } from './jobs/jobs.processor';
import { EnrichProcessor } from './jobs/enrich.processor';
import { MatchEntity, MatchEntitySchema, SkillView, SkillViewSchema } from './match/match.model';
import { MatchService } from './match/match.service';
import { MatchProcessor } from './match/match.processor';
import {
  ApplicationView,
  ApplicationViewSchema,
  LearningView,
  LearningViewSchema,
} from './advice/advice.model';
import { AdviceService } from './advice/advice.service';
import { SavedSearchView, SavedSearchViewSchema } from './alerts/alerts.model';
import { AlertsProcessor, AlertsService } from './alerts/alerts.service';
import { PinoLoggerModule } from './logger';

const redisConnection = (cfg: ConfigService) => ({
  host: cfg.get<string>('REDIS_HOST', '127.0.0.1'),
  port: Number(cfg.get('REDIS_PORT', 6379)),
});

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['../../.env', '.env'] }),
    PinoLoggerModule,
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        uri: cfg.get<string>('MONGODB_URI', 'mongodb://127.0.0.1:27017/?directConnection=true'),
        dbName: cfg.get<string>('MONGODB_DB', 'jobmatch'),
        serverSelectionTimeoutMS: 3000,
      }),
    }),
    MongooseModule.forFeature([
      { name: Resume.name, schema: ResumeSchema },
      { name: JobEntity.name, schema: JobEntitySchema },
      { name: CompanyEntity.name, schema: CompanyEntitySchema },
      { name: SourceRunEntity.name, schema: SourceRunEntitySchema },
      { name: UserView.name, schema: UserViewSchema },
      { name: MatchEntity.name, schema: MatchEntitySchema },
      { name: SkillView.name, schema: SkillViewSchema },
      { name: LearningView.name, schema: LearningViewSchema },
      { name: ApplicationView.name, schema: ApplicationViewSchema },
      { name: SavedSearchView.name, schema: SavedSearchViewSchema },
    ]),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({ connection: redisConnection(cfg) }),
    }),
    BullModule.registerQueue(
      { name: PING_QUEUE },
      { name: RESUME_QUEUE },
      { name: JOBS_QUEUE },
      { name: ENRICH_QUEUE },
      { name: MATCH_QUEUE },
      { name: ALERTS_QUEUE },
    ),
  ],
  providers: [
    PingProcessor,
    ResumeParseProcessor,
    {
      provide: AI_PROVIDER,
      inject: [ConfigService],
      // mock: no Ollama (end-to-end tests, quick demo).
      useFactory: (cfg: ConfigService) =>
        cfg.get<string>('AI_PROVIDER') === 'mock' ? new MockAiProvider() : new OllamaProvider(cfg),
    },
    {
      provide: HttpClient,
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) =>
        new HttpClient({
          userAgent: cfg.get<string>('JOBMATCH_USER_AGENT', DEFAULT_USER_AGENT),
          cache: new RedisCache(new Redis(redisConnection(cfg))),
          minIntervalMs: Number(cfg.get('HTTP_MIN_INTERVAL_MS', 1000)),
          strictRobots: isStrictRobots({ STRICT_ROBOTS: cfg.get<string>('STRICT_ROBOTS') }),
        }),
    },
    IngestService,
    SourceRunner,
    JobsProcessor,
    IngestScheduler,
    EnrichProcessor,
    MatchService,
    MatchProcessor,
    AdviceService,
    AlertsService,
    AlertsProcessor,
  ],
})
export class WorkerModule {}
