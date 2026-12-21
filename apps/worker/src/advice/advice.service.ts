import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AI_PROVIDER, type AiProvider } from '../ai/ai-provider';
import { JobEntity } from '../jobs/models/job.model';
import { MatchService } from '../match/match.service';
import { ApplicationView, LearningView } from './advice.model';
import { CvTailor } from './cv-tailor';
import { LearningPlanner } from './learning-planner';

const secs = (started: number) => ((Date.now() - started) / 1000).toFixed(1);

/** LLM work for M4: learning plans and CV advice. Both are asked for by you, so they go first. */
@Injectable()
export class AdviceService {
  private readonly log = new Logger(AdviceService.name);
  private readonly planner: LearningPlanner;
  private readonly tailorer: CvTailor;

  constructor(
    @InjectModel(LearningView.name) private readonly learning: Model<LearningView>,
    @InjectModel(ApplicationView.name) private readonly applications: Model<ApplicationView>,
    @InjectModel(JobEntity.name) private readonly jobs: Model<JobEntity>,
    @Inject(AI_PROVIDER) ai: AiProvider,
    private readonly matches: MatchService,
  ) {
    this.planner = new LearningPlanner(ai);
    this.tailorer = new CvTailor(ai);
  }

  async plan(userId: string, skill: string) {
    const uid = new Types.ObjectId(userId);
    const profile = await this.matches.activeProfile(uid);
    if (!profile) {
      await this.learning.updateOne({ userId: uid, skill }, { planStatus: 'failed' });
      return;
    }
    const started = Date.now();
    const result = await this.planner.plan({ skill, profile: profile.parsed });
    await this.learning.updateOne(
      { userId: uid, skill },
      {
        plan: {
          steps: result.steps,
          project: { ...result.project, buildsOn: result.buildsOn },
          resumeVersion: profile.version,
        },
        planStatus: 'ready',
        planSource: result.source,
      },
    );
    this.log.log(
      `Learning plan for ${skill} (${result.source}) in ${secs(started)}s` +
        `${result.rejected ? ` – LLM answer rejected: ${result.rejected}` : ''}`,
    );
  }

  async tailor(userId: string, applicationId: string) {
    const uid = new Types.ObjectId(userId);
    const app = await this.applications
      .findOne({ _id: new Types.ObjectId(applicationId), userId: uid })
      .lean()
      .exec();
    if (!app) return;
    const [job, profile] = await Promise.all([
      this.jobs.findById(app.jobId).select('title company requirements skills').lean().exec(),
      this.matches.activeProfile(uid),
    ]);
    if (!job || !profile) {
      await this.applications.updateOne({ _id: app._id }, { tailorStatus: 'failed' });
      return;
    }
    const started = Date.now();
    const result = await this.tailorer.tailor({
      job: {
        title: job.title,
        company: job.company,
        must: job.requirements?.must ?? [],
        nice: job.requirements?.nice ?? [],
        skills: job.skills ?? [],
      },
      profile: profile.parsed,
    });
    const { source, rejected, ...tailor } = result;
    await this.applications.updateOne(
      { _id: app._id },
      { tailor, tailorStatus: 'ready', tailorSource: source },
    );
    this.log.log(
      `CV advice for "${job.title}" (${source}) in ${secs(started)}s` +
        `${rejected ? ` – LLM answer rejected: ${rejected}` : ''}`,
    );
  }

  async planFailed(userId: string, skill: string) {
    if (!Types.ObjectId.isValid(userId)) return;
    await this.learning.updateOne(
      { userId: new Types.ObjectId(userId), skill, planStatus: 'pending' },
      { planStatus: 'failed' },
    );
  }

  async tailorFailed(applicationId: string) {
    if (!Types.ObjectId.isValid(applicationId)) return;
    await this.applications.updateOne(
      { _id: new Types.ObjectId(applicationId), tailorStatus: 'pending' },
      { tailorStatus: 'failed' },
    );
  }
}
