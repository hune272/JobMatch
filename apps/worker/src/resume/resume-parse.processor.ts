import { Inject, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Model } from 'mongoose';
import { RESUME_PARSE_JOB, RESUME_QUEUE, ResumeParseJobSchema, compact } from '@jobmatch/shared';
import { AI_PROVIDER, type AiProvider } from '../ai/ai-provider';
import { ResumeParser, profileEmbeddingText } from './resume-parser';
import { Resume } from './resume.model';

// One CV at a time: the local LLM uses the whole machine anyway.
@Processor(RESUME_QUEUE, { concurrency: 1, lockDuration: 120_000 })
export class ResumeParseProcessor extends WorkerHost {
  private readonly log = new Logger(ResumeParseProcessor.name);
  private readonly parser: ResumeParser;

  constructor(
    @InjectModel(Resume.name) private readonly resumes: Model<Resume>,
    @Inject(AI_PROVIDER) private readonly ai: AiProvider,
  ) {
    super();
    this.parser = new ResumeParser(ai);
  }

  async process(job: Job) {
    if (job.name !== RESUME_PARSE_JOB) return;
    const { resumeId } = ResumeParseJobSchema.parse(job.data);
    const doc = await this.resumes.findById(resumeId).exec();
    if (!doc) {
      this.log.warn(`Resume ${resumeId} not found`);
      return;
    }
    const started = Date.now();
    await this.resumes.updateOne({ _id: doc._id }, { status: 'parsing', $unset: { error: 1 } });
    try {
      const { parsed, dropped, repaired } = await this.parser.parse(doc.rawText);
      let embedding: number[] | undefined;
      try {
        embedding = await this.ai.embed(profileEmbeddingText(parsed));
      } catch (err) {
        this.log.warn(`Embedding failed (parse kept): ${(err as Error).message}`);
      }
      const parseMs = Date.now() - started;
      await this.resumes.updateOne(
        { _id: doc._id },
        { status: 'parsed', parsed: compact(parsed), parseMs, ...(embedding ? { embedding } : {}) },
      );
      this.log.log(
        `Resume v${doc.version} parsed in ${(parseMs / 1000).toFixed(1)}s: ${parsed.skills.length} skills` +
          `${dropped.length ? `, dropped (no evidence): ${dropped.join(', ')}` : ''}` +
          `${repaired ? ', after one repair' : ''}${embedding ? `, embedding ${embedding.length}d` : ''}`,
      );
      return { skills: parsed.skills.length, parseMs };
    } catch (err) {
      const message = (err as Error).message ?? String(err);
      this.log.error(`Resume v${doc.version} failed: ${message}`);
      await this.resumes.updateOne(
        { _id: doc._id },
        { status: 'failed', error: message.slice(0, 500), parseMs: Date.now() - started },
      );
    }
  }

  /** A job that failed outside process() (e.g. stalled too often): do not leave it 'parsing'. */
  @OnWorkerEvent('failed')
  async onFailed(job: Job | undefined, err: Error) {
    const parsed = ResumeParseJobSchema.safeParse(job?.data);
    if (!parsed.success) return;
    await this.resumes.updateOne(
      { _id: parsed.data.resumeId, status: { $in: ['uploaded', 'parsing'] } },
      { status: 'failed', error: `Job eșuat: ${err.message}`.slice(0, 500) },
    );
  }
}
