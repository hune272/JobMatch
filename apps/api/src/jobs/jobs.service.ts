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
} from '@jobmatch/shared';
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
  ) {}

  async list(query: JobListQuery): Promise<JobListResponse> {
    const { filter, sort, skip, limit } = buildJobQuery(query);
    const [total, docs] = await Promise.all([
      this.jobs.countDocuments(filter).exec(),
      this.jobs
        .find(filter)
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .select('-description')
        .lean()
        .exec(),
    ]);
    return {
      items: docs.map((d) => toJobSummary(d as JobLike)),
      total,
      page: query.page,
      pageSize: query.pageSize,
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
