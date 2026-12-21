import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { ENRICH_QUEUE } from '@jobmatch/shared';
import { Job, JobSchema } from './job.schema';
import { JobsService } from './jobs.service';
import { JobsController } from './jobs.controller';
import { MatchesModule } from '../matches/matches.module';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Job.name, schema: JobSchema }]),
    BullModule.registerQueue({ name: ENRICH_QUEUE }),
    MatchesModule,
  ],
  providers: [JobsService],
  controllers: [JobsController],
  exports: [MongooseModule],
})
export class JobsModule {}
