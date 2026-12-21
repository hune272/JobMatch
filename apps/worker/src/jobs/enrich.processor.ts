import { Inject, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import { Model } from 'mongoose';
import {
  APPLICATION_TAILOR_JOB,
  ApplicationTailorJobSchema,
  ENRICH_QUEUE,
  LEARNING_PLAN_JOB,
  LearningPlanJobSchema,
  JOB_ENRICH_JOB,
  JOB_IMPORT_JOB,
  JobRefSchema,
  MATCH_EXPLAIN_JOB,
  MATCH_JOBS_JOB,
  MATCH_QUEUE,
  MatchExplainJobSchema,
  compact,
  detectSeniority,
  extractSkillsFromText,
  flatText,
  jobFingerprint,
  parseLocation,
} from '@jobmatch/shared';
import { AI_PROVIDER, type AiProvider } from '../ai/ai-provider';
import { HttpClient } from './http/http-client';
import { pageMainText } from './http/html';
import { JobExtractor, toWorkMode } from './job-extractor';
import { JobEntity } from './models/job.model';
import { jobEmbeddingText } from './relevance';
import { MatchService } from '../match/match.service';
import { AdviceService } from '../advice/advice.service';

const message = (err: unknown) => ((err as Error)?.message ?? String(err)).slice(0, 500);

/**
 * LLM work, one job at a time: requirements, manual imports, match explanations, learning plans
 * and CV advice.
 */
@Processor(ENRICH_QUEUE, { concurrency: 1, lockDuration: 300_000 })
export class EnrichProcessor extends WorkerHost {
  private readonly log = new Logger(EnrichProcessor.name);
  private readonly extractor: JobExtractor;

  constructor(
    @InjectModel(JobEntity.name) private readonly jobs: Model<JobEntity>,
    @Inject(AI_PROVIDER) private readonly ai: AiProvider,
    private readonly http: HttpClient,
    private readonly matches: MatchService,
    private readonly advice: AdviceService,
    @Optional() @InjectQueue(MATCH_QUEUE) private readonly matchQueue?: Queue,
  ) {
    super();
    this.extractor = new JobExtractor(ai);
  }

  async process(job: Job) {
    if (job.name === MATCH_EXPLAIN_JOB) {
      const { userId, jobId } = MatchExplainJobSchema.parse(job.data);
      return this.matches.explain(userId, jobId);
    }
    if (job.name === LEARNING_PLAN_JOB) {
      const { userId, skill } = LearningPlanJobSchema.parse(job.data);
      return this.advice.plan(userId, skill);
    }
    if (job.name === APPLICATION_TAILOR_JOB) {
      const { userId, applicationId } = ApplicationTailorJobSchema.parse(job.data);
      return this.advice.tailor(userId, applicationId);
    }
    const { jobId } = JobRefSchema.parse(job.data);
    if (job.name === JOB_ENRICH_JOB) return this.enrich(jobId);
    if (job.name === JOB_IMPORT_JOB) return this.import(jobId);
  }

  private async enrich(jobId: string) {
    const doc = await this.jobs.findById(jobId).exec();
    if (!doc || doc.enrichment === 'llm') return;
    const started = Date.now();
    try {
      const { requirements, dropped } = await this.extractor.requirements(
        doc.title,
        doc.description,
      );
      const skills = [...new Set([...requirements.must, ...requirements.nice, ...doc.skills])];
      await this.jobs.updateOne(
        { _id: doc._id },
        {
          requirements: compact(requirements),
          skills,
          enrichment: 'llm',
          ...(!doc.seniority && requirements.seniority
            ? { seniority: requirements.seniority }
            : {}),
        },
      );
      this.log.log(
        `Requirements for "${doc.title}" (${doc.company}) in ${((Date.now() - started) / 1000).toFixed(1)}s: ` +
          `must ${requirements.must.length}, nice ${requirements.nice.length}` +
          `${dropped.length ? `, dropped (not in text): ${dropped.join(', ')}` : ''}`,
      );
      await this.rescore(jobId);
    } catch (err) {
      await this.jobs.updateOne({ _id: doc._id }, { enrichment: 'failed' });
      this.log.warn(`Requirements for ${jobId} failed: ${message(err)}`);
    }
  }

  /** New requirements (or a new imported job): score it again. */
  private async rescore(jobId: string) {
    await this.matchQueue?.add(
      MATCH_JOBS_JOB,
      { jobIds: [jobId] },
      { removeOnComplete: 1000, removeOnFail: 1000 },
    );
  }

  /** Manual import: pasted text, or the page fetched from the URL (robots.txt respected). */
  private async import(jobId: string) {
    const doc = await this.jobs.findById(jobId).exec();
    if (!doc || doc.importStatus !== 'importing') return;
    try {
      let text = doc.description;
      if (!text && doc.url) {
        text = pageMainText(await this.http.getText(doc.url, { ttlSec: 0 }));
      }
      if (text.length < 80)
        throw new Error('Pagina nu conține textul jobului; lipește textul manual');
      const { posting, requirements } = await this.extractor.posting(text);
      const location = parseLocation(posting.location, { mode: toWorkMode(posting.workMode) });
      const skills = [
        ...new Set([...requirements.must, ...requirements.nice, ...extractSkillsFromText(text)]),
      ];
      const embedding = await this.ai
        .embed(jobEmbeddingText({ ...posting, skills, description: text }))
        .catch(() => undefined);
      await this.jobs.updateOne(
        { _id: doc._id },
        {
          title: posting.title,
          company: posting.company,
          companyKey: flatText(posting.company),
          location,
          description: text,
          requirements: compact(requirements),
          skills,
          seniority: requirements.seniority ?? detectSeniority(posting.title),
          fingerprint: jobFingerprint(posting.company, posting.title, location.city),
          enrichment: 'llm',
          importStatus: 'ready',
          ...(embedding ? { embedding } : {}),
        },
      );
      this.log.log(`Imported "${posting.title}" at ${posting.company}`);
      await this.rescore(jobId);
    } catch (err) {
      await this.jobs.updateOne(
        { _id: doc._id },
        { importStatus: 'failed', importError: message(err) },
      );
      this.log.warn(`Import ${jobId} failed: ${message(err)}`);
    }
  }

  /** Stalled or crashed jobs: do not leave an import "importing" or a job "pending" forever. */
  @OnWorkerEvent('failed')
  async onFailed(job: Job | undefined, err: Error) {
    if (job?.name === MATCH_EXPLAIN_JOB) {
      const data = MatchExplainJobSchema.safeParse(job.data);
      if (data.success) await this.matches.explainFailed(data.data.userId, data.data.jobId);
      return;
    }
    if (job?.name === LEARNING_PLAN_JOB) {
      const data = LearningPlanJobSchema.safeParse(job.data);
      if (data.success) await this.advice.planFailed(data.data.userId, data.data.skill);
      return;
    }
    if (job?.name === APPLICATION_TAILOR_JOB) {
      const data = ApplicationTailorJobSchema.safeParse(job.data);
      if (data.success) await this.advice.tailorFailed(data.data.applicationId);
      return;
    }
    const ref = JobRefSchema.safeParse(job?.data);
    if (!ref.success) return;
    if (job?.name === JOB_IMPORT_JOB) {
      await this.jobs.updateOne(
        { _id: ref.data.jobId, importStatus: 'importing' },
        { importStatus: 'failed', importError: `Job eșuat: ${err.message}`.slice(0, 500) },
      );
    } else {
      await this.jobs.updateOne(
        { _id: ref.data.jobId, enrichment: 'pending' },
        { enrichment: 'failed' },
      );
    }
  }
}
