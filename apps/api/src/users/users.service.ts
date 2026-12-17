import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { hash } from 'bcryptjs';
import { User, UserDocument } from './user.schema';

const BCRYPT_ROUNDS = 12;

@Injectable()
export class UsersService implements OnApplicationBootstrap {
  private readonly log = new Logger(UsersService.name);

  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly cfg: ConfigService,
  ) {}

  findByEmail(email: string): Promise<UserDocument | null> {
    return this.users.findOne({ email: email.trim().toLowerCase() }).exec();
  }

  findById(id: string): Promise<UserDocument | null> {
    return this.users.findById(id).exec();
  }

  /** Creates the user or resets its password. Used by the seed CLI. */
  async upsert(email: string, password: string): Promise<{ created: boolean }> {
    const normalized = email.trim().toLowerCase();
    const passwordHash = await hash(password, BCRYPT_ROUNDS);
    const existing = await this.findByEmail(normalized);
    if (existing) {
      await this.users.updateOne({ _id: existing._id }, { passwordHash }).exec();
      return { created: false };
    }
    await this.users.create({ email: normalized, passwordHash });
    return { created: true };
  }

  /** Single-user app: create the account from ADMIN_EMAIL / ADMIN_PASSWORD if it is missing. */
  async onApplicationBootstrap() {
    const email = this.cfg.get<string>('ADMIN_EMAIL');
    const password = this.cfg.get<string>('ADMIN_PASSWORD');
    if (!email || !password) return;
    try {
      if (await this.findByEmail(email)) return;
      await this.upsert(email, password);
      this.log.log(`Created user ${email} from ADMIN_EMAIL`);
    } catch (err) {
      this.log.warn(`Could not ensure the admin user: ${(err as Error).message}`);
    }
  }
}
