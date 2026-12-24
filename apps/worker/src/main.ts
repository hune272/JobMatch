import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { Logger } from 'nestjs-pino';
import { WorkerModule } from './worker.module';
import { startHealthServer } from './health';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  const port = Number(app.get(ConfigService).get('WORKER_HEALTH_PORT', 3001));
  const server = startHealthServer(app, port);
  process.once('SIGTERM', () => server.close());
}
bootstrap();
