import { createServer, type Server } from 'node:http';
import type { INestApplicationContext } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import type { Connection } from 'mongoose';

/**
 * GET /health for Kubernetes probes and Docker: 200 when MongoDB and Redis answer, else 503.
 * The worker has no HTTP API otherwise.
 */
export function startHealthServer(app: INestApplicationContext, port: number): Server {
  const mongo = app.get<Connection>(getConnectionToken());
  const cfg = app.get(ConfigService);
  const redis = new Redis({
    host: cfg.get<string>('REDIS_HOST', '127.0.0.1'),
    port: Number(cfg.get('REDIS_PORT', 6379)),
    lazyConnect: true,
    maxRetriesPerRequest: 1,
  });
  const server = createServer(async (req, res) => {
    if (req.url !== '/health') {
      res.writeHead(404).end();
      return;
    }
    let ok = mongo.readyState === 1;
    try {
      ok = ok && (await redis.ping()) === 'PONG';
    } catch {
      ok = false;
    }
    res.writeHead(ok ? 200 : 503, { 'Content-Type': 'application/json' }).end(
      JSON.stringify({
        status: ok ? 'ok' : 'down',
        service: 'worker',
        time: new Date().toISOString(),
      }),
    );
  });
  server.on('close', () => redis.disconnect());
  return server.listen(port);
}
