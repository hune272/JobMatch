import { Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { PING_QUEUE, PingJobSchema } from '@jobmatch/shared';

@Processor(PING_QUEUE)
export class PingProcessor extends WorkerHost {
  private readonly log = new Logger(PingProcessor.name);
  async process(job: Job) {
    const data = PingJobSchema.parse(job.data);
    this.log.log(`pong: ${data.message}`);
    return { pong: true };
  }
}
