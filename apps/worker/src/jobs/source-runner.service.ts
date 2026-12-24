import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Model, Types } from 'mongoose';
import {
  ATS_KINDS,
  JOBS_QUEUE,
  SOURCE_RUN_JOB,
  robotsDisabledReason,
  type AtsKind,
  type RunnableSource,
  type RunStatus,
  type SourceRunJob,
} from '@jobmatch/shared';
import { ATS_CONNECTORS } from './connectors/ats';
import { FEED_CONNECTORS } from './connectors/feeds';
import type { ConnectorContext } from './connectors/types';
import { detectCompanyAts } from './company-detector';
import { HttpClient } from './http/http-client';
import { IngestService, type IngestCounts } from './ingest.service';
import { CompanyEntity } from './models/company.model';
import { JobEntity } from './models/job.model';
import { SourceRunEntity } from './models/source-run.model';

const isAts = (s: RunnableSource): s is AtsKind => (ATS_KINDS as readonly string[]).includes(s);
const message = (err: unknown) => ((err as Error)?.message ?? String(err)).slice(0, 300);

@Injectable()
export class SourceRunner implements OnModuleInit {
  private readonly log = new Logger(SourceRunner.name);
  private readonly ttlSec = Number(process.env.HTTP_CACHE_HOURS ?? 6) * 3600;

  constructor(
    private readonly http: HttpClient,
    private readonly ingest: IngestService,
    @InjectModel(CompanyEntity.name) private readonly companies: Model<CompanyEntity>,
    @InjectModel(JobEntity.name) private readonly jobs: Model<JobEntity>,
    @InjectModel(SourceRunEntity.name) private readonly runs: Model<SourceRunEntity>,
    @Optional() @InjectQueue(JOBS_QUEUE) private readonly queue?: Queue,
  ) {}

  /** A run cut short by a restart would stay "running" forever. */
  async onModuleInit() {
    const res = await this.runs.updateMany(
      { status: 'running' },
      {
        status: 'failed',
        finishedAt: new Date(),
        messages: ['Întrerupt: worker-ul a fost repornit'],
      },
    );
    if (res.modifiedCount)
      this.log.warn(`Marked ${res.modifiedCount} interrupted run(s) as failed`);
  }

  private ctx(source: RunnableSource, minTtlSec = 0): ConnectorContext {
    return {
      http: this.http,
      ttlSec: Math.max(this.ttlSec, minTtlSec),
      isKnown: this.ingest.isKnown(source),
    };
  }

  async run({ source, trigger, companyId }: SourceRunJob) {
    const run = await this.runs.create({
      source,
      trigger,
      status: 'running',
      startedAt: new Date(),
    });
    const total: IngestCounts = {
      fetched: 0,
      inserted: 0,
      updated: 0,
      expired: 0,
      duplicates: 0,
      skipped: 0,
    };
    const errors: string[] = [];
    let status: RunStatus = 'ok';
    let company: string | undefined;
    const add = (c: IngestCounts) => {
      for (const k of Object.keys(total) as Array<keyof IngestCounts>) total[k] += c[k];
    };

    const robotsReason = robotsDisabledReason(source, process.env);
    try {
      if (robotsReason) {
        status = 'skipped';
        errors.push(robotsReason);
      } else if (isAts(source)) {
        const filter: Record<string, unknown> = {
          ats: source,
          detectStatus: 'detected',
          'followedBy.0': { $exists: true },
        };
        if (companyId) filter._id = new Types.ObjectId(companyId);
        const list = await this.companies.find(filter).exec();
        if (!list.length) {
          status = 'skipped';
          errors.push('Nicio companie urmărită pe acest ATS');
        }
        if (companyId && list[0]) company = list[0].name;
        const connector = ATS_CONNECTORS.find((c) => c.kind === source)!;
        let ok = 0;
        for (const c of list) {
          try {
            const raws = await connector.fetchJobs(c.atsToken!, this.ctx(source));
            add(
              await this.ingest.ingest(
                { source, snapshotOf: { companyId: c._id, companyName: c.name } },
                raws,
              ),
            );
            const jobCount = await this.jobs.countDocuments({
              companyId: c._id,
              expired: false,
              duplicateOf: { $exists: false },
            });
            await this.companies.updateOne({ _id: c._id }, { lastRunAt: new Date(), jobCount });
            ok++;
          } catch (err) {
            errors.push(`${c.name}: ${message(err)}`);
          }
        }
        if (errors.length && status !== 'skipped') status = ok ? 'partial' : 'failed';
      } else {
        const connector = FEED_CONNECTORS.find((c) => c.name === source)!;
        const reason = connector.disabledReason(process.env);
        if (reason) {
          status = 'skipped';
          errors.push(reason);
        } else {
          const prefs = await this.ingest.preferences();
          const raws = await connector.fetchJobs(
            this.ctx(source, connector.minTtlSec),
            {
              cities: (prefs?.cities ?? []).filter((c) => !/^remote$/i.test(c)),
              keywords: (process.env.JOOBLE_KEYWORDS ?? 'junior developer,internship software')
                .split(',')
                .map((k) => k.trim())
                .filter(Boolean),
            },
            process.env,
          );
          add(await this.ingest.ingest({ source }, raws));
        }
      }
    } catch (err) {
      status = 'failed';
      errors.push(message(err));
    }

    const { skipped, ...counts } = total;
    await this.runs.updateOne(
      { _id: run._id },
      {
        ...counts,
        status,
        finishedAt: new Date(),
        messages: errors,
        ...(company ? { company } : {}),
      },
    );
    this.log.log(
      `${source} (${trigger}) ${status}: fetched ${total.fetched}, new ${total.inserted}, updated ${total.updated}, ` +
        `expired ${total.expired}, duplicates ${total.duplicates}${skipped ? `, not tech ${skipped}` : ''}` +
        `${errors.length ? ` – ${errors.join(' | ')}` : ''}`,
    );
    return { status, ...total };
  }

  /** Finds a followed company's ATS, then reads its jobs right away. */
  async detect(companyId: string) {
    const c = await this.companies.findById(companyId).exec();
    if (!c) return;
    try {
      const found = await detectCompanyAts(
        { name: c.name, careersUrl: c.careersUrl },
        {
          http: this.http,
          ttlSec: this.ttlSec,
        },
      );
      if (!found) {
        await this.companies.updateOne(
          { _id: c._id },
          {
            detectStatus: 'not_found',
            detectError:
              process.env.STRICT_ROBOTS === 'false'
                ? 'Niciun ATS public găsit (Greenhouse, Lever, Ashby, SmartRecruiters, Recruitee). Poți importa joburile manual din Joburi.'
                : 'Niciun ATS public găsit (Greenhouse, Lever, Ashby, Recruitee; SmartRecruiters nu e verificat din cauza robots.txt, vezi Setări → Surse). Poți importa joburile manual din Joburi.',
          },
        );
        this.log.log(`${c.name}: no public ATS found`);
        return;
      }
      await this.companies.updateOne(
        { _id: c._id },
        {
          ats: found.ats,
          atsToken: found.token,
          detectStatus: 'detected',
          $unset: { detectError: 1 },
        },
      );
      this.log.log(`${c.name}: ${found.ats}/${found.token} (via ${found.via})`);
      await this.queue?.add(
        SOURCE_RUN_JOB,
        { source: found.ats, trigger: 'follow', companyId } satisfies SourceRunJob,
        { removeOnComplete: 100, removeOnFail: 100 },
      );
    } catch (err) {
      await this.companies.updateOne(
        { _id: c._id },
        { detectStatus: 'failed', detectError: message(err) },
      );
      this.log.warn(`${c.name}: detection failed: ${message(err)}`);
    }
  }
}
