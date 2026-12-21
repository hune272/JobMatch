import { Types } from 'mongoose';

/**
 * A small in-memory stand-in for a Mongoose model: supports exactly the query shapes the
 * services use (equality filters, array contains, $ne, $addToSet / $pull, sort by one field, select/lean as no-ops, save()).
 */
type Doc = Record<string, unknown> & { _id: Types.ObjectId };

function matches(doc: Doc, filter: Record<string, unknown>): boolean {
  return Object.entries(filter).every(([key, cond]) => {
    const value = doc[key];
    if (cond && typeof cond === 'object' && '$ne' in (cond as object)) {
      return String(value) !== String((cond as { $ne: unknown }).$ne);
    }
    if (Array.isArray(value)) return value.some((v) => String(v) === String(cond));
    return String(value) === String(cond);
  });
}

class FakeQuery<T> {
  private sortSpec?: [string, number];
  constructor(private readonly run: (sort?: [string, number]) => T) {}
  sort(spec: Record<string, number>) {
    this.sortSpec = Object.entries(spec)[0] as [string, number];
    return this;
  }
  select() {
    return this;
  }
  lean() {
    return this;
  }
  async exec() {
    return this.run(this.sortSpec);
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

  updateMany(filter: Record<string, unknown>, update: Record<string, unknown>) {
    return new FakeQuery(() => {
      const hits = this.docs.filter((d) => matches(d, filter));
      hits.forEach((d) => this.apply(d, update));
      return { modifiedCount: hits.length };
    });
  }
}
