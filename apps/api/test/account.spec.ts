import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Types } from 'mongoose';
import { hash } from 'bcryptjs';
import { AccountService } from '../src/users/account.service';

type Doc = Record<string, unknown>;

/** Just enough of a Mongo connection: collection(name) with the calls AccountService makes. */
function fakeDb(data: Record<string, Doc[]>) {
  const eq = (a: unknown, b: unknown) => String(a) === String(b);
  const matches = (doc: Doc, filter: Doc) =>
    Object.entries(filter).every(([k, cond]) => {
      const v = doc[k];
      const wanted = (cond as { $in?: unknown[] })?.$in ?? [cond];
      return Array.isArray(v)
        ? v.some((x) => wanted.some((w) => eq(x, w)))
        : wanted.some((w) => eq(v, w));
    });
  const cursor = (docs: Doc[]) => ({
    toArray: async () => docs.map((d) => ({ ...d })),
    project: () => cursor(docs),
  });
  return {
    collection: (name: string) => {
      const list = (data[name] ??= []);
      return {
        findOne: async (f: Doc) => list.find((d) => matches(d, f)) ?? null,
        find: (f: Doc) => cursor(list.filter((d) => matches(d, f))),
        deleteMany: async (f: Doc) => {
          const keep = list.filter((d) => !matches(d, f));
          const n = list.length - keep.length;
          data[name] = keep;
          return { deletedCount: n };
        },
        deleteOne: async (f: Doc) => {
          const i = list.findIndex((d) => matches(d, f));
          if (i >= 0) list.splice(i, 1);
          return { deletedCount: i >= 0 ? 1 : 0 };
        },
        updateMany: async (f: Doc, u: Doc) => {
          for (const d of list.filter((x) => matches(x, f))) {
            if (u.$pull) d.followedBy = (d.followedBy as unknown[]).filter((x) => !eq(x, userId));
            if (u.$unset) delete d.importedBy;
          }
          return {};
        },
      };
    },
  };
}

const userId = new Types.ObjectId().toString();
const otherId = new Types.ObjectId().toString();

describe('your data: export and delete (GDPR)', () => {
  let data: Record<string, Doc[]>;
  let uploads: string;
  let service: AccountService;

  beforeEach(async () => {
    const uid = new Types.ObjectId(userId);
    data = {
      users: [
        { _id: uid, email: 'me@example.com', passwordHash: await hash('secret-pass', 4) },
        { _id: new Types.ObjectId(otherId), email: 'other@example.com' },
      ],
      resumes: [{ userId: uid, rawText: 'CV', embedding: [0.1] }],
      matches: [
        { userId: uid, score: 80 },
        { userId: new Types.ObjectId(otherId), score: 10 },
      ],
      applications: [{ userId: uid, status: 'applied' }],
      savedSearches: [{ userId: uid, name: 'Cluj' }],
      learning: [{ userId: uid, skill: 'Docker' }],
      companies: [{ name: 'Acme', followedBy: [uid, new Types.ObjectId(otherId)] }],
      jobs: [{ title: 'Dev', importedBy: uid }],
    };
    uploads = join(tmpdir(), `jobmatch-account-${Date.now()}`);
    await mkdir(join(uploads, userId), { recursive: true });
    await writeFile(join(uploads, userId, 'cv.pdf'), 'pdf');
    const cfg = { get: (k: string, d?: string) => (k === 'UPLOADS_DIR' ? uploads : d) };
    service = new AccountService(fakeDb(data) as never, cfg as never);
  });

  it('exports everything about the account, without secrets', async () => {
    const out = (await service.export(userId)) as Record<string, unknown>;
    expect(out.user).toMatchObject({ email: 'me@example.com' });
    expect(JSON.stringify(out)).not.toContain('passwordHash');
    expect(JSON.stringify(out)).not.toContain('embedding');
    expect(out.matches).toHaveLength(1);
    expect(out.applications).toHaveLength(1);
    expect(out.followedCompanies).toHaveLength(1);
    expect(out.importedJobs).toHaveLength(1);
  });

  it('needs the password, then deletes the data and the files, not other accounts', async () => {
    await expect(service.delete(userId, 'wrong')).rejects.toThrow('Parola nu e corectă');
    const res = await service.delete(userId, 'secret-pass');
    expect(res.deleted).toMatchObject({ resumes: 1, matches: 1, applications: 1, users: 1 });
    expect(res.files).toBe(1);
    expect(data.users.map((u) => u.email)).toEqual(['other@example.com']);
    expect(data.matches).toHaveLength(1);
    expect(data.companies[0].followedBy).toHaveLength(1);
    expect(data.jobs[0].importedBy).toBeUndefined();
    await expect(readdir(join(uploads, userId))).rejects.toThrow();
  });
});

describe('CV files at rest', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { decryptFile, encryptFile, uploadKey } = require('../src/resumes/file-crypto');

  it('encrypts with AES-GCM and decrypts back; the key comes from UPLOADS_KEY or the secret', () => {
    const key = uploadKey(undefined, 'jwt-secret');
    const stored = encryptFile(Buffer.from('%PDF-1.7 my cv'), key);
    expect(stored.toString()).not.toContain('my cv');
    expect(decryptFile(stored, key).toString()).toBe('%PDF-1.7 my cv');
    expect(() => decryptFile(stored, uploadKey(undefined, 'other'))).toThrow();
    expect(uploadKey('ab'.repeat(32))).toHaveLength(32);
    expect(() => uploadKey('short')).toThrow('32 bytes');
  });
});
