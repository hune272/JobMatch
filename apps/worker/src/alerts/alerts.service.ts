import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Model, Types } from 'mongoose';
import { createTransport, type Transporter } from 'nodemailer';
import { ALERTS_QUEUE, ALERTS_RUN_JOB, JobListQuerySchema, buildJobQuery } from '@jobmatch/shared';
import { JobEntity } from '../jobs/models/job.model';
import { UserView } from '../jobs/models/user.model';
import { MatchEntity } from '../match/match.model';
import { SavedSearchView } from './alerts.model';
import { alertDue, alertEmail, unsubscribeToken } from './alert-email';

const MAX_JOBS = 20;

/**
 * E-mail alerts for saved searches: every hour, each daily / weekly search that is due gets the
 * jobs found since its last alert. SMTP comes from the environment (Mailpit locally); without
 * SMTP_HOST nothing is sent, only logged.
 */
@Injectable()
export class AlertsService implements OnModuleInit {
  private readonly log = new Logger(AlertsService.name);
  private readonly mailer?: Transporter;

  constructor(
    private readonly cfg: ConfigService,
    @InjectModel(SavedSearchView.name) private readonly searches: Model<SavedSearchView>,
    @InjectModel(JobEntity.name) private readonly jobs: Model<JobEntity>,
    @InjectModel(UserView.name) private readonly users: Model<UserView>,
    @InjectModel(MatchEntity.name) private readonly matches: Model<MatchEntity>,
    @InjectQueue(ALERTS_QUEUE) private readonly queue: Queue,
  ) {
    const host = cfg.get<string>('SMTP_HOST');
    if (host) {
      const user = cfg.get<string>('SMTP_USER');
      this.mailer = createTransport({
        host,
        port: Number(cfg.get('SMTP_PORT', 1025)),
        secure: cfg.get<string>('SMTP_SECURE') === 'true',
        ...(user ? { auth: { user, pass: cfg.get<string>('SMTP_PASS', '') } } : {}),
      });
    }
  }

  async onModuleInit() {
    await this.queue.upsertJobScheduler(
      'alerts-hourly',
      { every: 3600_000 },
      { name: ALERTS_RUN_JOB, data: {}, opts: { removeOnComplete: 20, removeOnFail: 20 } },
    );
    this.log.log(
      this.mailer
        ? `Saved-search alerts every hour via ${this.cfg.get('SMTP_HOST')}`
        : 'Saved-search alerts: SMTP_HOST is not set, e-mails are only logged',
    );
  }

  /** Sends every alert that is due; returns how many e-mails went out. */
  async run(now = new Date()): Promise<number> {
    const due = (
      await this.searches
        .find({ alertFrequency: { $in: ['daily', 'weekly'] } })
        .lean()
        .exec()
    ).filter((s) => alertDue(s, now));
    let sent = 0;
    for (const s of due) {
      try {
        if (await this.send(s as SavedSearchView & { _id: Types.ObjectId }, now)) sent++;
      } catch (err) {
        this.log.warn(`Alert "${s.name}" failed: ${(err as Error).message}`);
        continue;
      }
      await this.searches.updateOne({ _id: s._id }, { lastAlertAt: now });
    }
    return sent;
  }

  private async send(s: SavedSearchView & { _id: Types.ObjectId }, now: Date): Promise<boolean> {
    const query = JobListQuerySchema.safeParse(s.filters ?? {});
    if (!query.success) return false;
    const since = s.lastAlertAt ?? s.createdAt ?? new Date(now.getTime() - 86_400_000);
    const filter = { ...buildJobQuery(query.data).filter, firstSeenAt: { $gt: since } };
    const [total, docs, user] = await Promise.all([
      this.jobs.countDocuments(filter).exec(),
      this.jobs
        .find(filter)
        .sort({ firstSeenAt: -1 })
        .limit(MAX_JOBS)
        .select('title company location')
        .lean()
        .exec(),
      this.users.findById(s.userId).lean().exec(),
    ]);
    if (!total) return false;
    const scores = new Map(
      (
        await this.matches
          .find({ userId: s.userId, jobId: { $in: docs.map((d) => d._id) } })
          .select('jobId score')
          .lean()
          .exec()
      ).map((m) => [String(m.jobId), m.score]),
    );
    const jobs = docs
      .map((d) => ({
        id: String(d._id),
        title: d.title,
        company: d.company,
        location: d.location?.city ?? d.location?.raw ?? '',
        score: scores.get(String(d._id)),
      }))
      .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    const webUrl = this.cfg.get<string>('WEB_URL', 'http://localhost:5173').replace(/\/$/, '');
    const apiUrl = this.cfg
      .get<string>('API_PUBLIC_URL', 'http://localhost:3000')
      .replace(/\/$/, '');
    const secret =
      this.cfg.get<string>('ALERTS_SECRET') ?? this.cfg.get<string>('JWT_ACCESS_SECRET', '');
    const id = String(s._id);
    const mail = alertEmail({
      searchName: s.name,
      jobs,
      total,
      webUrl,
      unsubscribeUrl: `${apiUrl}/api/v1/saved-searches/${id}/unsubscribe?token=${unsubscribeToken(id, secret)}`,
    });
    const to = user?.email;
    if (!this.mailer || !to) {
      this.log.log(
        `Alert not sent (${!to ? 'no e-mail address' : 'no SMTP_HOST'}): ${mail.subject}`,
      );
      return false;
    }
    await this.mailer.sendMail({
      from: this.cfg.get<string>('MAIL_FROM', 'JobMatch <jobmatch@localhost>'),
      to,
      ...mail,
    });
    this.log.log(`Alert sent to ${to}: ${mail.subject}`);
    return true;
  }
}

@Processor(ALERTS_QUEUE, { concurrency: 1 })
export class AlertsProcessor extends WorkerHost {
  constructor(private readonly alerts: AlertsService) {
    super();
  }

  async process() {
    return this.alerts.run();
  }
}
