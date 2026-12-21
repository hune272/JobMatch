import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { ENRICH_QUEUE } from '@jobmatch/shared';
import { Job, JobSchema } from '../jobs/job.schema';
import { MatchesModule } from '../matches/matches.module';
import { ApplicationEntity, ApplicationEntitySchema } from './application.schema';
import { ApplicationsService } from './applications.service';
import { ApplicationsController } from './applications.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ApplicationEntity.name, schema: ApplicationEntitySchema },
      { name: Job.name, schema: JobSchema },
    ]),
    BullModule.registerQueue({ name: ENRICH_QUEUE }),
    MatchesModule,
  ],
  providers: [ApplicationsService],
  controllers: [ApplicationsController],
})
export class ApplicationsModule {}
