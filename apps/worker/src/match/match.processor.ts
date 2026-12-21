import { Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { MATCH_ALL_JOB, MATCH_JOBS_JOB, MATCH_QUEUE, MatchJobsJobSchema } from '@jobmatch/shared';
import { MatchService } from './match.service';

/** Scoring, one job at a time: embeddings (profile, skill names) and the math. */
@Processor(MATCH_QUEUE, { concurrency: 1, lockDuration: 300_000 })
export class MatchProcessor extends WorkerHost {
  private readonly log = new Logger(MatchProcessor.name);

  constructor(private readonly matches: MatchService) {
    super();
  }

  async process(job: Job) {
    if (job.name === MATCH_ALL_JOB) {
      const n = await this.matches.scoreAll();
      this.log.log(`Recomputed ${n} match(es) (${String(job.data?.reason ?? '')})`);
      return n;
    }
    if (job.name === MATCH_JOBS_JOB) {
      return this.matches.scoreJobs(MatchJobsJobSchema.parse(job.data).jobIds);
    }
  }
}
