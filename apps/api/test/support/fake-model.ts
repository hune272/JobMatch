import { Types } from 'mongoose';

/**
 * A small in-memory stand-in for a Mongoose model: supports exactly the query shapes the
 * services use (equality filters, array contains, $ne, $addToSet / $pull, sort by one field, select/lean as no-ops, save()).
 */
type Doc = Record<string, unknown> & { _id: Types.ObjectId };

const get = (doc: Doc, path: string): unknown =>
  path.split('.').reduce<unknown>((v, k) => (v as Record<string, unknown> | undefined)?.[k], doc);

function matches(doc: Doc, filter: Record<string, unknown>): boolean {
  return Object.entries(filter).every(([key, cond]) => {
    const value = get(doc, key);
    if (cond instanceof RegExp) return typeof value === 'string' && cond.test(value);
    if (cond && typeof cond === 'object' && !(cond instanceof Types.ObjectId)) {
      const ops = cond as Record<string, unknown>;
      if ('$ne' in ops) return String(value) !== String(ops.$ne);
      if ('$exists' in ops) return (value !== undefined && value !== null) === ops.$exists;
      if ('$in' in ops) return (ops.$in as unknown[]).some((x) => String(x) === String(value));
      if ('$nin' in ops) return !(ops.$nin as unknown[]).some((x) => String(x) === String(value));
      if ('$gte' in ops) return (value as number) >= (ops.$gte as number);
      if ('$gt' in ops) return (value as number) > (ops.$gt as number);
    }
    if (Array.isArray(value)) return value.some((v) => String(v) === String(cond));
    return String(value) === String(cond);
  });
}

class FakeQuery<T> {
  private sortSpec?: [string, number];
  private skipN = 0;
  private limitN?: number;
  constructor(private readonly run: (sort?: [string, number]) => T) {}
  sort(spec: Record<string, number>) {
    this.sortSpec = Object.entries(spec)[0] as [string, number];
    return this;
  }
  select() {
    return this;
  }
  skip(n: number) {
    this.skipN = n;
    return this;
  }
  limit(n: number) {
    this.limitN = n;
    return this;
  }
  lean() {
    return this;
  }
  async exec() {
    const result = this.run(this.sortSpec);
    if (!Array.isArray(result)) return result;
    return result.slice(
      this.skipN,
      this.limitN === undefined ? undefined : this.skipN + this.limitN,
    );
  }
}

export class FakeModel {
  readonly docs: Doc[] = [];

  constructor(seed: Array<Record<string, unknown>> = []) {
    seed.forEach((d) => this.docs.push(this.wrap(d)));
  }

  private wrap(input: Record<string, unknown>): Doc {
    const now = new Date();
    const doc = {
      createdAt: now,
      updatedAt: now,
      ...input,
      _id: input._id ? new Types.ObjectId(String(input._id)) : new Types.ObjectId(),
    } as Doc;
    Object.defineProperties(doc, {
      save: { value: async () => ((doc.updatedAt = new Date()), doc), enumerable: false },
      markModified: { value: () => undefined, enumerable: false },
    });
    return doc;
  }

  private sorted(list: Doc[], sort?: [string, number]) {
    if (!sort) return list;
    const [field, dir] = sort;
    return [...list].sort((a, b) => ((a[field] as number) - (b[field] as number)) * dir);
  }

  find(filter: Record<string, unknown> = {}) {
    return new FakeQuery((sort) =>
      this.sorted(
        this.docs.filter((d) => matches(d, filter)),
        sort,
      ),
    );
  }

  findOne(filter: Record<string, unknown> = {}) {
    return new FakeQuery(
      (sort) =>
        this.sorted(
          this.docs.filter((d) => matches(d, filter)),
          sort,
        )[0] ?? null,
    );
  }

  countDocuments(filter: Record<string, unknown> = {}) {
    return new FakeQuery(() => this.docs.filter((d) => matches(d, filter)).length);
  }

  /** Atlas-only stages ($vectorSearch) are not available here, like on a plain MongoDB. */
  aggregate() {
    return { exec: async () => Promise.reject(new Error('aggregate not supported by FakeModel')) };
  }

  findById(id: unknown) {
    return this.findOne({ _id: id });
  }

  async create(input: Record<string, unknown>) {
    const doc = this.wrap(input);
    this.docs.push(doc);
    return doc;
  }

  private apply(doc: Doc, update: Record<string, unknown>) {
    for (const [key, value] of Object.entries(update)) {
      if (key === '$unset') Object.keys(value as object).forEach((k) => delete doc[k]);
      else if (key === '$set') Object.assign(doc, value);
      else if (key === '$addToSet') {
        for (const [k, v] of Object.entries(value as object)) {
          const list = (doc[k] as unknown[]) ?? [];
          if (!list.some((x) => String(x) === String(v))) list.push(v);
          doc[k] = list;
        }
      } else if (key === '$pull') {
        for (const [k, v] of Object.entries(value as object)) {
          doc[k] = ((doc[k] as unknown[]) ?? []).filter((x) => String(x) !== String(v));
        }
      } else doc[key] = value;
    }
  }

  updateOne(filter: Record<string, unknown>, update: Record<string, unknown>) {
    return new FakeQuery(() => {
      const doc = this.docs.find((d) => matches(d, filter));
      if (doc) this.apply(doc, update);
      return { modifiedCount: doc ? 1 : 0 };
    });
  }

  deleteOne(filter: Record<string, unknown>) {
    return new FakeQuery(() => {
      const i = this.docs.findIndex((d) => matches(d, filter));
      if (i >= 0) this.docs.splice(i, 1);
      return { deletedCount: i >= 0 ? 1 : 0 };
    });
  }

  updateMany(filter: Record<string, unknown>, update: Record<string, unknown>) {
    return new FakeQuery(() => {
      const hits = this.docs.filter((d) => matches(d, filter));
      hits.forEach((d) => this.apply(d, update));
      return { modifiedCount: hits.length };
    });
  }
}
