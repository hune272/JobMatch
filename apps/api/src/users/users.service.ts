import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { hash } from 'bcryptjs';
import {
  DEFAULT_PREFERENCES,
  PreferencesSchema,
  type Preferences,
  type PreferencesPatch,
} from '@jobmatch/shared';
import { User, UserDocument } from './user.schema';

/** Stored preferences (possibly partial / older shape) merged over the defaults. */
export function toPreferences(stored: unknown): Preferences {
  const plain =
    stored && typeof (stored as { toObject?: () => object }).toObject === 'function'
      ? (stored as { toObject: () => object }).toObject()
      : (stored ?? {});
  const merged = { ...DEFAULT_PREFERENCES, ...(plain as object) };
  const parsed = PreferencesSchema.safeParse(merged);
  return parsed.success ? parsed.data : DEFAULT_PREFERENCES;
}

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

  async getPreferences(id: string): Promise<Preferences> {
    const user = await this.findById(id);
    return toPreferences(user?.preferences);
  }

  async updatePreferences(id: string, patch: PreferencesPatch): Promise<Preferences> {
    const current = await this.getPreferences(id);
    const next = PreferencesSchema.parse({ ...current, ...patch });
    await this.users.updateOne({ _id: id }, { preferences: next }).exec();
    return next;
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

  /** Accounts created before M1 have empty preferences (old defaults): give them the M1 defaults. */
  private async migratePreferences() {
    try {
      const res = await this.users
        .updateMany(
          { 'preferences.extendedMode': { $exists: false } },
          { preferences: DEFAULT_PREFERENCES },
        )
        .exec();
      if (res.modifiedCount)
        this.log.log(`Default preferences set for ${res.modifiedCount} user(s)`);
    } catch (err) {
      this.log.warn(`Could not migrate preferences: ${(err as Error).message}`);
    }
  }

  /** Single-user app: create the account from ADMIN_EMAIL / ADMIN_PASSWORD if it is missing. */
  async onApplicationBootstrap() {
    await this.migratePreferences();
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
