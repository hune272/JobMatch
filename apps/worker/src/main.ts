import { NestFactory } from '@nestjs/core';
import { getQueueToken } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { PING_QUEUE } from '@jobmatch/shared';
import { WorkerModule } from './worker.module';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(WorkerModule);
  app.enableShutdownHooks();
  // Demo: enqueue a ping job at startup.
  const queue = app.get<Queue>(getQueueToken(PING_QUEUE));
  await queue.add('ping', { message: 'hello from worker' });
}
bootstrap();
