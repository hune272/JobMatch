import { ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Model, Types } from 'mongoose';
import {
  ENRICH_QUEUE,
  MATCH_ALL_JOB,
  MATCH_EXPLAIN_JOB,
  MATCH_JOBS_JOB,
  MATCH_QUEUE,
  compact,
  cosineSimilarity,
  type Match as MatchDto,
  type MatchAllJob,
  type MatchBrief,
  type SemanticSearch,
} from '@jobmatch/shared';
import { Job } from '../jobs/job.schema';
import { Resume } from '../resumes/resume.schema';
import { Match } from './match.schema';
import { EMBEDDER, type Embedder } from './embedder';

export const JOBS_VECTOR_INDEX = 'jobs_vector';

type MatchLike = Partial<Match> & { _id?: unknown };

export function toMatchDto(doc: MatchLike): MatchDto {
  return compact({
    jobId: String(doc.jobId),
    resumeVersion: doc.resumeVersion ?? 0,
    score: doc.score ?? 0,
    breakdown: doc.breakdown!,
    weights: doc.weights!,
    matched: doc.matched ?? [],
    partial: doc.partial ?? [],
    missing: doc.missing ?? [],
    matchedNice: doc.matchedNice ?? [],
    missingNice: doc.missingNice ?? [],
    blockers: doc.blockers ?? [],
    capped: !!doc.capped,
    explanation: doc.explanation,
    explanationStatus: doc.explanationStatus ?? 'none',
    computedAt: new Date(doc.computedAt ?? 0).toISOString(),
  });
}

const oid = (id: string) => new Types.ObjectId(id);

@Injectable()
export class MatchesService {
  private readonly log = new Logger(MatchesService.name);

  constructor(
    @InjectModel(Match.name) private readonly matches: Model<Match>,
    @InjectModel(Job.name) private readonly jobs: Model<Job>,
    @InjectModel(Resume.name) private readonly resumes: Model<Resume>,
    @InjectQueue(MATCH_QUEUE) private readonly matchQueue: Queue,
    @InjectQueue(ENRICH_QUEUE) private readonly llmQueue: Queue,
    @Inject(EMBEDDER) private readonly embedder: Embedder,
  ) {}

  /**
   * The score of a job, with its breakdown. Opening it asks for the explanation the first time
   * (the worker writes it with the LLM; poll until explanationStatus is "ready").
   */
  async get(userId: string, jobId: string): Promise<MatchDto> {
    if (!Types.ObjectId.isValid(jobId)) throw new NotFoundException('Job inexistent');
    const job = await this.jobs.findById(jobId).select('_id').lean().exec();
    if (!job) throw new NotFoundException('Job inexistent');
    const doc = await this.matches
      .findOne({ userId: oid(userId), jobId: oid(jobId) })
      .lean()
      .exec();
    if (!doc) {
      await this.matchQueue.add(
        MATCH_JOBS_JOB,
        { jobIds: [jobId] },
        { removeOnComplete: 1000, removeOnFail: 1000 },
      );
      throw new NotFoundException('Scorul nu a fost calculat încă (îl calculez acum)');
    }
    if (doc.explanationStatus === 'none' || !doc.explanationStatus) {
      await this.matches
        .updateOne({ userId: oid(userId), jobId: oid(jobId) }, { explanationStatus: 'pending' })
        .exec();
      // lifo: you are waiting for it, so it goes before background LLM work.
      await this.llmQueue.add(
        MATCH_EXPLAIN_JOB,
        { userId, jobId },
        { lifo: true, removeOnComplete: 500, removeOnFail: 500 },
      );
      doc.explanationStatus = 'pending';
    }
    return toMatchDto(doc);
  }

  async recompute(reason: MatchAllJob['reason'] = 'manual'): Promise<{ queued: true }> {
    await this.matchQueue.add(MATCH_ALL_JOB, { reason } satisfies MatchAllJob, {
      removeOnComplete: 100,
      removeOnFail: 100,
    });
    return { queued: true };
  }

  /** Scores of these jobs, for the job cards. */
  async briefs(userId: string, jobIds: string[]): Promise<Map<string, MatchBrief>> {
    if (!jobIds.length) return new Map();
    const docs = await this.matches
      .find({ userId: oid(userId), jobId: { $in: jobIds.map(oid) } })
      .select('jobId score matched missing capped')
      .lean()
      .exec();
    return new Map(
      docs.map((d) => [
        String(d.jobId),
        { score: d.score, matched: d.matched ?? [], missing: d.missing ?? [], capped: !!d.capped },
      ]),
    );
  }

  /** Job ids by score (best first), at least minScore. */
  async ranked(userId: string, minScore = 0): Promise<{ jobId: string; score: number }[]> {
    const docs = await this.matches
      .find({ userId: oid(userId), score: { $gte: minScore } })
      .sort({ score: -1 })
      .select('jobId score')
      .lean()
      .exec();
    return docs.map((d) => ({ jobId: String(d.jobId), score: d.score }));
  }

  /**
   * Jobs closest in meaning to a text, or to your profile when there is no text: Atlas Vector
   * Search on jobs.embedding, or an exact scan when the index is not there.
   */
  async semantic(
    userId: string,
    body: SemanticSearch,
  ): Promise<Array<{ doc: Partial<Job> & { _id: Types.ObjectId }; similarity: number }>> {
    const vector = body.query
      ? await this.embedder.embed(body.query)
      : await this.profileVector(userId);
    const filter: Record<string, unknown> = {
      duplicateOf: { $exists: false },
      importStatus: { $nin: ['importing', 'failed'] },
    };
    if (!body.includeExpired) filter.expired = false;

    try {
      const rows = await this.jobs
        .aggregate([
          {
            $vectorSearch: {
              index: JOBS_VECTOR_INDEX,
              path: 'embedding',
              queryVector: vector,
              numCandidates: Math.max(100, body.limit * 20),
              limit: body.limit * 4,
              ...(body.includeExpired ? {} : { filter: { expired: false } }),
            },
          },
          {
            $match: {
              duplicateOf: { $exists: false },
              importStatus: { $nin: ['importing', 'failed'] },
            },
          },
          { $limit: body.limit },
          { $project: { description: 0, embedding: 0 } },
          { $addFields: { similarity: { $meta: 'vectorSearchScore' } } },
        ])
        .exec();
      // Atlas cosine score is (1 + cos) / 2: back to the cosine.
      return rows.map((r: Partial<Job> & { _id: Types.ObjectId; similarity: number }) => {
        const { similarity, ...doc } = r;
        return { doc, similarity: Math.round((similarity * 2 - 1) * 1000) / 1000 };
      });
    } catch (err) {
      this.log.warn(`Vector Search unavailable, exact scan instead: ${(err as Error).message}`);
    }

    const docs = await this.jobs.find(filter).select('-description +embedding').lean().exec();
    return docs
      .filter((d) => d.embedding?.length)
      .map((d) => {
        const { embedding, ...doc } = d;
        return { doc, similarity: Math.round(cosineSimilarity(vector, embedding!) * 1000) / 1000 };
      })
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, body.limit);
  }

  private async profileVector(userId: string): Promise<number[]> {
    const uid = oid(userId);
    const doc =
      (await this.resumes
        .findOne({ userId: uid, status: 'confirmed' })
        .select('+embedding')
        .lean()
        .exec()) ??
      (await this.resumes
        .findOne({ userId: uid, status: 'parsed' })
        .sort({ version: -1 })
        .select('+embedding')
        .lean()
        .exec());
    if (!doc?.embedding?.length) {
      throw new ConflictException('Profilul nu are încă un embedding: încarcă și confirmă CV-ul.');
    }
    return doc.embedding;
  }
}
