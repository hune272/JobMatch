import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Model, Types } from 'mongoose';
import {
  APPLICATION_TAILOR_JOB,
  ENRICH_QUEUE,
  compact,
  type Application,
  type ApplicationCreate,
  type ApplicationPatch,
} from '@jobmatch/shared';
import { Job } from '../jobs/job.schema';
import { toJobSummary } from '../jobs/jobs.service';
import { MatchesService } from '../matches/matches.service';
import { ApplicationEntity } from './application.schema';

type AppLike = Partial<ApplicationEntity> & { _id: Types.ObjectId };
type JobDoc = Partial<Job> & { _id: Types.ObjectId };

const oid = (id: string) => new Types.ObjectId(id);
const iso = (d?: Date | null) => (d ? new Date(d).toISOString() : undefined);

@Injectable()
export class ApplicationsService {
  constructor(
    @InjectModel(ApplicationEntity.name) private readonly apps: Model<ApplicationEntity>,
    @InjectModel(Job.name) private readonly jobs: Model<Job>,
    @InjectQueue(ENRICH_QUEUE) private readonly llmQueue: Queue,
    private readonly matches: MatchesService,
  ) {}

  private async toDtos(userId: string, docs: AppLike[]): Promise<Application[]> {
    const jobIds = docs.map((d) => d.jobId!);
    const [jobs, scores] = await Promise.all([
      this.jobs
        .find({ _id: { $in: jobIds } })
        .select('-description')
        .lean()
        .exec() as Promise<JobDoc[]>,
      this.matches.briefs(userId, jobIds.map(String)),
    ]);
    const byId = new Map(jobs.map((j) => [String(j._id), j]));
    return docs.map((d) => {
      const job = byId.get(String(d.jobId));
      return compact({
        id: String(d._id),
        jobId: String(d.jobId),
        job: job ? compact({ ...toJobSummary(job), match: scores.get(String(d.jobId)) }) : null,
        status: d.status!,
        notes: d.notes ?? '',
        appliedAt: iso(d.appliedAt),
        nextAt: iso(d.nextAt),
        history: (d.history ?? []).map((h) => ({ status: h.status, at: iso(h.at)! })),
        tailor: d.tailor,
        tailorStatus: d.tailorStatus ?? 'none',
        tailorSource: d.tailorSource,
        createdAt: iso(d.createdAt) ?? new Date(0).toISOString(),
        updatedAt: iso(d.updatedAt) ?? new Date(0).toISOString(),
      });
    });
  }

  private async find(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Aplicare inexistentă');
    const doc = await this.apps.findOne({ _id: oid(id), userId: oid(userId) }).exec();
    if (!doc) throw new NotFoundException('Aplicare inexistentă');
    return doc;
  }

  private async one(userId: string, id: string): Promise<Application> {
    const doc = await this.apps
      .findOne({ _id: oid(id), userId: oid(userId) })
      .lean()
      .exec();
    return (await this.toDtos(userId, [doc as AppLike]))[0];
  }

  /** Every card, newest change first; jobId filters to one job (the job page). */
  async list(userId: string, jobId?: string): Promise<Application[]> {
    const filter: Record<string, unknown> = { userId: oid(userId) };
    if (jobId) {
      if (!Types.ObjectId.isValid(jobId)) return [];
      filter.jobId = oid(jobId);
    }
    const docs = (await this.apps.find(filter).sort({ updatedAt: -1 }).lean().exec()) as AppLike[];
    return this.toDtos(userId, docs);
  }

  async create(userId: string, body: ApplicationCreate): Promise<Application> {
    if (!Types.ObjectId.isValid(body.jobId)) throw new NotFoundException('Job inexistent');
    const job = await this.jobs.findById(body.jobId).select('_id').lean().exec();
    if (!job) throw new NotFoundException('Job inexistent');
    const exists = await this.apps
      .findOne({ userId: oid(userId), jobId: oid(body.jobId) })
      .lean()
      .exec();
    if (exists) throw new ConflictException('Jobul e deja în tracker.');
    const now = new Date();
    const doc = await this.apps.create({
      userId: oid(userId),
      jobId: oid(body.jobId),
      status: body.status,
      notes: body.notes ?? '',
      history: [{ status: body.status, at: now }],
      tailorStatus: 'none',
      ...(body.status === 'applied' ? { appliedAt: now } : {}),
    });
    return this.one(userId, String(doc._id));
  }

  async update(userId: string, id: string, patch: ApplicationPatch): Promise<Application> {
    const doc = await this.find(userId, id);
    const now = new Date();
    if (patch.status && patch.status !== doc.status) {
      doc.history = [...(doc.history ?? []), { status: patch.status, at: now }];
      if (patch.status === 'applied' && !doc.appliedAt && patch.appliedAt === undefined) {
        doc.appliedAt = now;
      }
      doc.status = patch.status;
    }
    if (patch.notes !== undefined) doc.notes = patch.notes;
    if (patch.appliedAt !== undefined) {
      doc.appliedAt = patch.appliedAt ? new Date(patch.appliedAt) : undefined;
    }
    if (patch.nextAt !== undefined) doc.nextAt = patch.nextAt ? new Date(patch.nextAt) : undefined;
    await doc.save();
    return this.one(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    const doc = await this.find(userId, id);
    await this.apps.deleteOne({ _id: doc._id }).exec();
  }

  /** Asks the worker for CV advice for this job (tailorStatus "pending": poll the card). */
  async tailor(userId: string, id: string): Promise<Application> {
    const doc = await this.find(userId, id);
    if (doc.tailorStatus !== 'pending') {
      await this.apps.updateOne({ _id: doc._id }, { tailorStatus: 'pending' }).exec();
      await this.llmQueue.add(
        APPLICATION_TAILOR_JOB,
        { userId, applicationId: id },
        { lifo: true, removeOnComplete: 200, removeOnFail: 200 },
      );
    }
    return this.one(userId, id);
  }
}
