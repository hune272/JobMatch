/**
 * Creates the single JobMatch user, or resets its password.
 * Reads ADMIN_EMAIL / ADMIN_PASSWORD from .env (or the environment).
 *   pnpm --filter @jobmatch/api seed:user
 */
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from '../app.module';
import { UsersService } from '../users/users.service';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const cfg = app.get(ConfigService);
    const email = cfg.get<string>('ADMIN_EMAIL');
    const password = cfg.get<string>('ADMIN_PASSWORD');
    if (!email || !password || password.length < 8) {
      throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (min 8 characters) in .env');
    }
    const { created } = await app.get(UsersService).upsert(email, password);
    console.log(created ? `User ${email} created.` : `Password reset for ${email}.`);
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
