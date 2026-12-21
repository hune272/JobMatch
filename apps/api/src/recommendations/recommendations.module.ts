import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { ENRICH_QUEUE } from '@jobmatch/shared';
import { Job, JobSchema } from '../jobs/job.schema';
import { Match, MatchSchema } from '../matches/match.schema';
import { MatchesModule } from '../matches/matches.module';
import { Company, CompanySchema } from '../companies/company.schema';
import { Resume, ResumeSchema } from '../resumes/resume.schema';
import { Learning, LearningSchema } from './learning.schema';
import { RecommendationsService } from './recommendations.service';
import { LearningController, RecommendationsController } from './recommendations.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Match.name, schema: MatchSchema },
      { name: Job.name, schema: JobSchema },
      { name: Company.name, schema: CompanySchema },
      { name: Resume.name, schema: ResumeSchema },
      { name: Learning.name, schema: LearningSchema },
    ]),
    BullModule.registerQueue({ name: ENRICH_QUEUE }),
    MatchesModule,
  ],
  providers: [RecommendationsService],
  controllers: [RecommendationsController, LearningController],
})
export class RecommendationsModule {}
