import { LoggerModule } from 'nestjs-pino';

/**
 * Structured Pino logs (spec: observability). JSON lines in production and in containers,
 * readable colored lines in development. LOG_LEVEL changes the level (default info).
 * Existing `new Logger(Context)` calls keep working and gain the context field.
 */
export const PinoLoggerModule = LoggerModule.forRoot({
  pinoHttp: {
    level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
    transport:
      process.env.NODE_ENV === 'production' ||
      process.env.NODE_ENV === 'test' ||
      process.env.LOG_FORMAT === 'json'
        ? undefined
        : { target: 'pino-pretty', options: { singleLine: true, translateTime: 'SYS:HH:MM:ss' } },
    // Never log credentials or tokens.
    redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
    // Health checks every few seconds would drown everything else.
    autoLogging: { ignore: (req) => (req.url ?? '').includes('/health') },
    customProps: () => ({ service: 'worker' }),
  },
});
