import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Model, Types } from 'mongoose';
import { randomUUID } from 'node:crypto';
import {
  ENRICH_QUEUE,
  JOB_IMPORT_JOB,
  compact,
  type Job as JobDto,
  type JobImport,
  type JobListQuery,
  type JobListResponse,
  type JobSummary,
  type SemanticSearch,
  type SemanticSearchResponse,
} from '@jobmatch/shared';
import { MatchesService } from '../matches/matches.service';
import { Job, JobDocument } from './job.schema';
import { buildJobQuery } from './job-query';

type JobLike = Pick<JobDocument, '_id'> & Partial<Job>;

const iso = (d?: Date | null) => (d ? new Date(d).toISOString() : undefined);

export function toJobSummary(doc: JobLike): JobSummary {
  const req = doc.requirements;
  const skills = req
    ? [...new Set([...req.must, ...req.nice, ...(doc.skills ?? [])])]
    : (doc.skills ?? []);
  return compact({
    id: String(doc._id),
    source: doc.source!,
    url: doc.url ?? '',
    company: doc.company ?? '',
    title: doc.title ?? '',
    location: doc.location ?? { raw: '', mode: 'unknown' },
    seniority: doc.seniority,
    postedAt: iso(doc.postedAt),
    skills,
    expired: !!doc.expired,
    importStatus: doc.importStatus,
  });
}

export function toJobDto(doc: JobLike): JobDto {
  return compact({
    ...toJobSummary(doc),
    description: doc.description ?? '',
    requirements: doc.requirements,
    salary: doc.salary,
    enrichment: doc.enrichment ?? 'keywords',
    importError: doc.importError,
    firstSeenAt: iso(doc.firstSeenAt) ?? new Date(0).toISOString(),
    lastSeenAt: iso(doc.lastSeenAt) ?? new Date(0).toISOString(),
    expiredAt: iso(doc.expiredAt),
    duplicateOf: doc.duplicateOf ? String(doc.duplicateOf) : undefined,
  });
}

@Injectable()
export class JobsService {
  constructor(
    @InjectModel(Job.name) private readonly jobs: Model<Job>,
    @InjectQueue(ENRICH_QUEUE) private readonly enrichQueue: Queue,
    private readonly matches: MatchesService,
  ) {}

  /**
   * Filters as in buildJobQuery. With minScore or sort=score only scored jobs are listed (best
   * first for sort=score). Every item carries your score when there is one.
   */
  async list(userId: string, query: JobListQuery): Promise<JobListResponse> {
    const { filter, sort, skip, limit } = buildJobQuery(query);
    const byScore = query.sort === 'score' || query.minScore !== undefined;
    let total: number;
    let docs: JobLike[];
    if (byScore) {
      const ranked = await this.matches.ranked(userId, query.minScore ?? 0);
      const rank = new Map(ranked.map((r, i) => [r.jobId, i]));
      filter._id = { $in: ranked.map((r) => new Types.ObjectId(r.jobId)) };
      if (query.sort === 'score') {
        const ids = (await this.jobs.find(filter).select('_id').lean().exec()).map((d) =>
          String(d._id),
        );
        ids.sort((x, y) => rank.get(x)! - rank.get(y)!);
        total = ids.length;
        const page = ids.slice(skip, skip + limit);
        const found = await this.jobs
          .find({ _id: { $in: page.map((id) => new Types.ObjectId(id)) } })
          .select('-description')
          .lean()
          .exec();
        const byId = new Map(found.map((d) => [String(d._id), d as JobLike]));
        docs = page.map((id) => byId.get(id)).filter((d): d is JobLike => !!d);
        return this.withScores(userId, docs, total, query);
      }
    }
    [total, docs] = await Promise.all([
      this.jobs.countDocuments(filter).exec(),
      this.jobs
        .find(filter)
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .select('-description')
        .lean()
        .exec() as Promise<JobLike[]>,
    ]);
    return this.withScores(userId, docs, total, query);
  }

  private async withScores(
    userId: string,
    docs: JobLike[],
    total: number,
    query: JobListQuery,
  ): Promise<JobListResponse> {
    const scores = await this.matches.briefs(
      userId,
      docs.map((d) => String(d._id)),
    );
    return {
      items: docs.map((d) => compact({ ...toJobSummary(d), match: scores.get(String(d._id)) })),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  /** Closest jobs to a text, or to your profile when there is no text. */
  async semantic(userId: string, body: SemanticSearch): Promise<SemanticSearchResponse> {
    const hits = await this.matches.semantic(userId, body);
    const scores = await this.matches.briefs(
      userId,
      hits.map((h) => String(h.doc._id)),
    );
    return {
      items: hits.map(({ doc, similarity }) =>
        compact({
          ...toJobSummary(doc as JobLike),
          match: scores.get(String(doc._id)),
          similarity,
        }),
      ),
    };
  }

  async get(id: string): Promise<JobDto> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Job inexistent');
    const doc = await this.jobs.findById(id).lean().exec();
    if (!doc) throw new NotFoundException('Job inexistent');
    return toJobDto(doc as JobLike);
  }

  /**
   * Manual import: the job exists right away ("importing"); the worker fetches the page (or uses
   * the pasted text) and fills it in with the LLM. Poll GET /jobs/:id for importStatus.
   */
  async import(userId: string, body: JobImport): Promise<JobDto> {
    const id = randomUUID();
    const now = new Date();
    const doc = await this.jobs.create({
      source: 'manual',
      sourceId: id,
      url: body.url ?? '',
      company: 'Import în curs',
      companyKey: '',
      title: body.url ?? 'Job importat',
      location: { raw: '', mode: 'unknown' },
      description: body.text ?? '',
      skills: [],
      firstSeenAt: now,
      lastSeenAt: now,
      expired: false,
      fingerprint: `manual|${id}`,
      enrichment: 'pending',
      importStatus: 'importing',
      importedBy: new Types.ObjectId(userId),
    });
    await this.enrichQueue.add(
      JOB_IMPORT_JOB,
      { jobId: String(doc._id) },
      // lifo: what you import goes next, ahead of jobs queued by scheduled runs.
      { lifo: true, removeOnComplete: 200, removeOnFail: 200 },
    );
    return toJobDto(doc);
  }
}
