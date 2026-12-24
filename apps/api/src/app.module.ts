import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { HealthController } from './health.controller';
import { UsersModule } from './users/users.module';
import { AccountModule } from './users/account.module';
import { AuthModule } from './auth/auth.module';
import { ResumesModule } from './resumes/resumes.module';
import { SkillsModule } from './skills/skills.module';
import { JobsModule } from './jobs/jobs.module';
import { CompaniesModule } from './companies/companies.module';
import { SourcesModule } from './sources/sources';
import { MatchesModule } from './matches/matches.module';
import { RecommendationsModule } from './recommendations/recommendations.module';
import { ApplicationsModule } from './applications/applications.module';
import { SavedSearchesModule } from './saved-searches/saved-searches';
import { PinoLoggerModule } from './logger';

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
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        connection: {
          host: cfg.get<string>('REDIS_HOST', '127.0.0.1'),
          port: Number(cfg.get('REDIS_PORT', 6379)),
        },
      }),
    }),
    UsersModule,
    AccountModule,
    AuthModule,
    SkillsModule,
    ResumesModule,
    JobsModule,
    CompaniesModule,
    SourcesModule,
    MatchesModule,
    RecommendationsModule,
    ApplicationsModule,
    SavedSearchesModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
