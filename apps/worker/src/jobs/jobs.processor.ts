import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import {
  COMPANY_DETECT_JOB,
  CompanyDetectJobSchema,
  INGEST_ALL_JOB,
  JOBS_QUEUE,
  RUNNABLE_SOURCES,
  SOURCE_RUN_JOB,
  SourceRunJobSchema,
  type SourceRunJob,
} from '@jobmatch/shared';
import { SourceRunner } from './source-runner.service';

/** Network work: source runs and ATS detection. Two at a time (different hosts). */
@Processor(JOBS_QUEUE, { concurrency: 2, lockDuration: 300_000 })
export class JobsProcessor extends WorkerHost {
  constructor(
    private readonly runner: SourceRunner,
    @InjectQueue(JOBS_QUEUE) private readonly queue: Queue,
  ) {
    super();
  }

  async process(job: Job) {
    switch (job.name) {
      case INGEST_ALL_JOB:
        await this.queue.addBulk(
          RUNNABLE_SOURCES.map((source) => ({
            name: SOURCE_RUN_JOB,
            data: {
              source,
              trigger: job.data?.trigger === 'manual' ? 'manual' : 'schedule',
            } satisfies SourceRunJob,
            opts: { removeOnComplete: 200, removeOnFail: 200 },
          })),
        );
        return { queued: RUNNABLE_SOURCES.length };
      case SOURCE_RUN_JOB:
        return this.runner.run(SourceRunJobSchema.parse(job.data));
      case COMPANY_DETECT_JOB:
        return this.runner.detect(CompanyDetectJobSchema.parse(job.data).companyId);
    }
  }
}

/** Runs every source every INGEST_EVERY_HOURS hours (default 6; 0 turns it off). */
@Injectable()
export class IngestScheduler implements OnModuleInit {
  private readonly log = new Logger(IngestScheduler.name);

  constructor(@InjectQueue(JOBS_QUEUE) private readonly queue: Queue) {}

  async onModuleInit() {
    const hours = Number(process.env.INGEST_EVERY_HOURS ?? 6);
    if (!(hours > 0)) {
      await this.queue.removeJobScheduler('ingest-all');
      this.log.log('Scheduled ingest is off (INGEST_EVERY_HOURS=0)');
      return;
    }
    await this.queue.upsertJobScheduler(
      'ingest-all',
      { every: hours * 3600_000 },
      { name: INGEST_ALL_JOB, data: {}, opts: { removeOnComplete: 50, removeOnFail: 50 } },
    );
    this.log.log(`Ingest of all sources every ${hours}h`);
  }
}
