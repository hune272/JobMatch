import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Model, Types } from 'mongoose';
import {
  ENRICH_QUEUE,
  JOB_ENRICH_JOB,
  MATCH_JOBS_JOB,
  MATCH_QUEUE,
  SOURCE_META,
  compact,
  detectSeniority,
  extractSkillsFromText,
  flatText,
  jobFingerprint,
  type JobSource,
  type Preferences,
} from '@jobmatch/shared';
import { AI_PROVIDER, type AiProvider } from '../ai/ai-provider';
import type { RawJob } from './connectors/types';
import { JobEntity } from './models/job.model';
import { UserView } from './models/user.model';
import { cosine, isRelevant, jobEmbeddingText } from './relevance';

export interface IngestScope {
  source: JobSource;
  /** ATS boards list every open job: what is missing from a run has closed. */
  snapshotOf?: { companyId: Types.ObjectId; companyName: string };
}

export interface IngestCounts {
  fetched: number;
  inserted: number;
  updated: number;
  expired: number;
  duplicates: number;
  /** Feed jobs dropped because no tech skill appears in them. */
  skipped: number;
}

/** Aggregators show only a window of recent jobs: one not seen for this long is closed. */
const FEED_EXPIRE_DAYS = 14;
/** Same company, embeddings this close: the same job posted again. */
const REPOST_SIMILARITY = 0.97;
const EMBED_BATCH = 16;

@Injectable()
export class IngestService {
  private readonly log = new Logger(IngestService.name);

  constructor(
    @InjectModel(JobEntity.name) private readonly jobs: Model<JobEntity>,
    @InjectModel(UserView.name) private readonly users: Model<UserView>,
    @Inject(AI_PROVIDER) private readonly ai: AiProvider,
    @InjectQueue(ENRICH_QUEUE) private readonly enrichQueue: Queue,
    @Optional() @InjectQueue(MATCH_QUEUE) private readonly matchQueue?: Queue,
  ) {}

  /** The single user's preferences (defaults when there is no user yet). */
  async preferences(): Promise<Partial<Preferences> | undefined> {
    const user = await this.users.findOne().lean().exec();
    return user?.preferences;
  }

  isKnown(source: JobSource) {
    return async (sourceId: string) => !!(await this.jobs.exists({ source, sourceId }));
  }

  async ingest(scope: IngestScope, raws: RawJob[]): Promise<IngestCounts> {
    const { source, snapshotOf } = scope;
    const runStart = new Date();
    const counts: IngestCounts = {
      fetched: raws.length,
      inserted: 0,
      updated: 0,
      expired: 0,
      duplicates: 0,
      skipped: 0,
    };
    const fresh: Types.ObjectId[] = [];
    const isFeed = SOURCE_META[source].kind === 'feed';

    for (const raw of raws) {
      const company = (snapshotOf?.companyName ?? raw.company ?? '').trim() || 'Necunoscut';
      const now = new Date();
      const base: Record<string, unknown> = compact({
        url: raw.url,
        company,
        companyKey: flatText(company),
        title: raw.title,
        location: raw.location,
        fingerprint: jobFingerprint(company, raw.title, raw.location.city),
        postedAt: raw.postedAt,
        salary: raw.salary,
        lastSeenAt: now,
        expired: false,
      });
      if (snapshotOf) base.companyId = snapshotOf.companyId; // ObjectId: not through compact()

      const existing = await this.jobs
        .findOne({ source, sourceId: raw.sourceId })
        .select('_id description enrichment skills')
        .lean()
        .exec();

      if (existing) {
        const update: Record<string, unknown> = { ...base };
        if (raw.description !== undefined && raw.description !== existing.description) {
          // New text: the old extraction no longer applies.
          update.description = raw.description;
          update.skills = extractSkillsFromText(`${raw.title}\n${raw.description}`);
          update.enrichment = 'keywords';
          update.$unset = { requirements: 1 };
        }
        const { $unset, ...set } = update;
        await this.jobs.updateOne(
          { _id: existing._id },
          { $set: set, $unset: { expiredAt: 1, ...(($unset as object) ?? {}) } },
        );
        counts.updated++;
        continue;
      }

      const description = raw.description ?? '';
      const skills = extractSkillsFromText(`${raw.title}\n${description}`);
      if (isFeed && !skills.length) {
        counts.skipped++;
        continue;
      }
      const created = await this.jobs.create({
        ...base,
        source,
        sourceId: raw.sourceId,
        description,
        skills,
        seniority: detectSeniority(raw.title),
        firstSeenAt: now,
        enrichment: 'keywords',
      });
      const dup = await this.jobs
        .findOne({
          _id: { $ne: created._id },
          fingerprint: created.fingerprint,
          expired: false,
          duplicateOf: { $exists: false },
        })
        .select('_id')
        .lean()
        .exec();
      if (dup) {
        await this.jobs.updateOne({ _id: created._id }, { duplicateOf: dup._id });
        counts.duplicates++;
      } else {
        fresh.push(created._id);
      }
      counts.inserted++;
    }

    counts.expired = await this.expire(scope, runStart);
    if (fresh.length) {
      counts.duplicates += await this.embedAndDedup(fresh);
      await this.queueEnrichment(fresh);
      await this.matchQueue?.add(
        MATCH_JOBS_JOB,
        { jobIds: fresh.map(String) },
        { removeOnComplete: 1000, removeOnFail: 1000 },
      );
    }
    return counts;
  }

  private async expire({ source, snapshotOf }: IngestScope, runStart: Date): Promise<number> {
    const filter = snapshotOf
      ? { source, companyId: snapshotOf.companyId, lastSeenAt: { $lt: runStart } }
      : {
          source,
          lastSeenAt: { $lt: new Date(runStart.getTime() - FEED_EXPIRE_DAYS * 86_400_000) },
        };
    const res = await this.jobs.updateMany(
      { ...filter, expired: false },
      { $set: { expired: true, expiredAt: new Date() } },
    );
    return res.modifiedCount;
  }

  /**
   * Embeds new jobs (bge-m3) and marks reposts: same company and city, nearly the same text.
   * The company's existing embeddings are loaded once per company, not once per job.
   */
  private async embedAndDedup(ids: Types.ObjectId[]): Promise<number> {
    let duplicates = 0;
    const docs = await this.jobs
      .find({ _id: { $in: ids } })
      .lean()
      .exec();
    type Known = { _id: Types.ObjectId; city: string; embedding: number[] };
    const byCompany = new Map<string, Known[]>();
    const knownFor = async (companyKey: string) => {
      let list = byCompany.get(companyKey);
      if (!list) {
        const existing = await this.jobs
          .find({
            companyKey,
            expired: false,
            duplicateOf: { $exists: false },
            'embedding.0': { $exists: true },
          })
          .select({ _id: 1, 'location.city': 1, embedding: 1 })
          .lean()
          .exec();
        list = existing.map((e) => ({
          _id: e._id,
          city: flatText(e.location?.city ?? ''),
          embedding: e.embedding ?? [],
        }));
        byCompany.set(companyKey, list);
      }
      return list;
    };

    for (let i = 0; i < docs.length; i += EMBED_BATCH) {
      const batch = docs.slice(i, i + EMBED_BATCH);
      let vectors: number[][];
      try {
        vectors = await this.ai.embedMany(batch.map(jobEmbeddingText));
      } catch (err) {
        this.log.warn(`Embeddings skipped (${batch.length} jobs): ${(err as Error).message}`);
        return duplicates;
      }
      for (const [k, doc] of batch.entries()) {
        const embedding = vectors[k];
        const city = flatText(doc.location?.city ?? '');
        const known = await knownFor(doc.companyKey);
        const twin = known.find(
          (o) => o.city === city && cosine(o.embedding, embedding) >= REPOST_SIMILARITY,
        );
        await this.jobs.updateOne(
          { _id: doc._id },
          twin ? { embedding, duplicateOf: twin._id } : { embedding },
        );
        if (twin) duplicates++;
        else known.push({ _id: doc._id, city, embedding });
      }
    }
    return duplicates;
  }

  /** Queues the LLM for the new jobs that could suit you; the rest keep keyword skills only. */
  private async queueEnrichment(ids: Types.ObjectId[]) {
    const prefs = await this.preferences();
    const docs = await this.jobs
      .find({ _id: { $in: ids }, duplicateOf: { $exists: false } })
      .select('_id title seniority location skills')
      .lean()
      .exec();
    const relevant = docs.filter((d) => isRelevant(d, prefs));
    if (!relevant.length) return;
    await this.jobs.updateMany(
      { _id: { $in: relevant.map((d) => d._id) } },
      { enrichment: 'pending' },
    );
    await this.enrichQueue.addBulk(
      relevant.map((d) => ({
        name: JOB_ENRICH_JOB,
        data: { jobId: String(d._id) },
        // Lower than manual imports, which have no priority and so are served first.
        opts: {
          jobId: `enrich-${String(d._id)}`,
          priority: 10,
          removeOnComplete: 1000,
          removeOnFail: 1000,
        },
      })),
    );
    this.log.log(`Queued ${relevant.length} job(s) for requirement extraction`);
  }
}
