import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { ENRICH_QUEUE, MATCH_QUEUE } from '@jobmatch/shared';
import { Job, JobSchema } from '../jobs/job.schema';
import { Resume, ResumeSchema } from '../resumes/resume.schema';
import { Match, MatchSchema } from './match.schema';
import { MatchesService } from './matches.service';
import { MatchesController } from './matches.controller';
import { ConfigService } from '@nestjs/config';
import { EMBEDDER, MockEmbedder, OllamaEmbedder } from './embedder';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Match.name, schema: MatchSchema },
      { name: Job.name, schema: JobSchema },
      { name: Resume.name, schema: ResumeSchema },
    ]),
    BullModule.registerQueue({ name: MATCH_QUEUE }, { name: ENRICH_QUEUE }),
  ],
  providers: [
    MatchesService,
    {
      provide: EMBEDDER,
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) =>
        cfg.get<string>('AI_PROVIDER') === 'mock' ? new MockEmbedder() : new OllamaEmbedder(cfg),
    },
  ],
  controllers: [MatchesController],
  exports: [MatchesService],
})
export class MatchesModule {}
