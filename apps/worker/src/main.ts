import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { WorkerModule } from './worker.module';
import { startHealthServer } from './health';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(WorkerModule);
  app.enableShutdownHooks();
  const port = Number(app.get(ConfigService).get('WORKER_HEALTH_PORT', 3001));
  const server = startHealthServer(app, port);
  process.once('SIGTERM', () => server.close());
}
bootstrap();
