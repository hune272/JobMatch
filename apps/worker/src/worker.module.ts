import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { PING_QUEUE, RESUME_QUEUE } from '@jobmatch/shared';
import { PingProcessor } from './ping.processor';
import { AI_PROVIDER } from './ai/ai-provider';
import { OllamaProvider } from './ai/ollama.provider';
import { Resume, ResumeSchema } from './resume/resume.model';
import { ResumeParseProcessor } from './resume/resume-parse.processor';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['../../.env', '.env'] }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        uri: cfg.get<string>('MONGODB_URI', 'mongodb://127.0.0.1:27017/?directConnection=true'),
        dbName: cfg.get<string>('MONGODB_DB', 'jobmatch'),
        serverSelectionTimeoutMS: 3000,
      }),
    }),
    MongooseModule.forFeature([{ name: Resume.name, schema: ResumeSchema }]),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        connection: {
          host: cfg.get<string>('REDIS_HOST', '127.0.0.1'),
          port: Number(cfg.get('REDIS_PORT', 6379)),
        },
      }),
    }),
    BullModule.registerQueue({ name: PING_QUEUE }, { name: RESUME_QUEUE }),
  ],
  providers: [
    PingProcessor,
    ResumeParseProcessor,
    { provide: AI_PROVIDER, useClass: OllamaProvider },
  ],
})
export class WorkerModule {}
