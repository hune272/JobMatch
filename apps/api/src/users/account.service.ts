import { Injectable, Logger, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import { readdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Connection, Types } from 'mongoose';
import { compare } from 'bcryptjs';
import { USER_DATA_COLLECTIONS, type DeleteAccountResponse } from '@jobmatch/shared';

/** Never part of an export. */
const SECRET_FIELDS = ['passwordHash', 'embedding'];

function clean<T extends Record<string, unknown>>(doc: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc)) if (!SECRET_FIELDS.includes(k)) out[k] = v;
  return out;
}

/**
 * Your data (GDPR): everything stored about the account, as one JSON file, and the deletion of
 * all of it. Jobs and companies are shared catalog data: they stay, only your link to them
 * (followedBy, importedBy) goes.
 */
@Injectable()
export class AccountService {
  private readonly log = new Logger(AccountService.name);

  constructor(
    @InjectConnection() private readonly db: Connection,
    private readonly cfg: ConfigService,
  ) {}

  private get uploadsDir() {
    return resolve(process.cwd(), this.cfg.get<string>('UPLOADS_DIR', '../../.data/uploads'));
  }

  private ids(userId: string) {
    return { $in: [new Types.ObjectId(userId), userId] };
  }

  async export(userId: string) {
    const user = await this.db.collection('users').findOne({ _id: new Types.ObjectId(userId) });
    const data: Record<string, unknown[]> = {};
    for (const name of USER_DATA_COLLECTIONS) {
      const docs = await this.db
        .collection(name)
        .find({ userId: this.ids(userId) })
        .toArray();
      data[name] = docs.map((d) => clean(d));
    }
    const companies = await this.db
      .collection('companies')
      .find({ followedBy: this.ids(userId) })
      .project({ name: 1, careersUrl: 1, ats: 1, atsToken: 1 })
      .toArray();
    const importedJobs = await this.db
      .collection('jobs')
      .find({ importedBy: this.ids(userId) })
      .project({ title: 1, company: 1, url: 1, createdAt: 1 })
      .toArray();
    return {
      exportedAt: new Date().toISOString(),
      app: 'JobMatch',
      user: user ? clean(user) : null,
      ...data,
      followedCompanies: companies,
      importedJobs,
    };
  }

  async delete(userId: string, password: string): Promise<DeleteAccountResponse> {
    const user = await this.db.collection('users').findOne({ _id: new Types.ObjectId(userId) });
    if (!user || !(await compare(password, String(user.passwordHash ?? ''))))
      throw new ForbiddenException('Parola nu e corectă');

    const deleted: Record<string, number> = {};
    for (const name of USER_DATA_COLLECTIONS) {
      deleted[name] = (
        await this.db.collection(name).deleteMany({ userId: this.ids(userId) })
      ).deletedCount;
    }
    await this.db.collection('companies').updateMany({ followedBy: this.ids(userId) }, {
      $pull: { followedBy: { $in: [new Types.ObjectId(userId), userId] } },
    } as never);
    await this.db
      .collection('jobs')
      .updateMany({ importedBy: this.ids(userId) }, { $unset: { importedBy: '' } });

    const dir = join(this.uploadsDir, userId);
    let files = 0;
    try {
      files = (await readdir(dir)).length;
      await rm(dir, { recursive: true, force: true });
    } catch {
      // no uploads
    }
    deleted.users = (await this.db.collection('users').deleteOne({ _id: user._id })).deletedCount;
    this.log.log(`Account ${userId} deleted: ${JSON.stringify(deleted)}, ${files} file(s)`);
    return { deleted, files };
  }
}
