import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { PING_QUEUE } from '@jobmatch/shared';
import { PingProcessor } from './ping.processor';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['../../.env', '.env'] }),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        connection: {
          host: cfg.get<string>('REDIS_HOST', 'localhost'),
          port: Number(cfg.get('REDIS_PORT', 6379)),
        },
      }),
    }),
    BullModule.registerQueue({ name: PING_QUEUE }),
  ],
  providers: [PingProcessor],
})
export class WorkerModule {}
