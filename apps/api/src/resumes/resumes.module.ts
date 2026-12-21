import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { RESUME_QUEUE } from '@jobmatch/shared';
import { UsersModule } from '../users/users.module';
import { Resume, ResumeSchema } from './resume.schema';
import { ResumesService } from './resumes.service';
import { ResumesController } from './resumes.controller';
import { ProfileController } from './profile.controller';
import { MatchesModule } from '../matches/matches.module';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Resume.name, schema: ResumeSchema }]),
    BullModule.registerQueue({ name: RESUME_QUEUE }),
    UsersModule,
    MatchesModule,
  ],
  providers: [ResumesService],
  controllers: [ResumesController, ProfileController],
})
export class ResumesModule {}
