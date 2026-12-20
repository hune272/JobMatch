import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Model, Types } from 'mongoose';
import {
  COMPANY_DETECT_JOB,
  JOBS_QUEUE,
  compact,
  detectAtsFromUrl,
  flatText,
  type Company as CompanyDto,
  type FollowCompany,
} from '@jobmatch/shared';
import { Company, CompanyDocument } from './company.schema';

export function toCompanyDto(doc: CompanyDocument): CompanyDto {
  return compact({
    id: String(doc._id),
    name: doc.name,
    careersUrl: doc.careersUrl,
    ats: doc.ats,
    atsToken: doc.atsToken,
    detectStatus: doc.detectStatus ?? 'pending',
    detectError: doc.detectError,
    jobCount: doc.jobCount ?? 0,
    lastRunAt: doc.lastRunAt ? new Date(doc.lastRunAt).toISOString() : undefined,
  });
}

/** A name for a company given only by its careers URL: the ATS board token or the domain. */
export function nameFromUrl(url: string): string {
  const ats = detectAtsFromUrl(url);
  const raw =
    ats?.token ?? new URL(url).hostname.replace(/^(www|careers|jobs|cariere)\./, '').split('.')[0];
  return raw
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}

@Injectable()
export class CompaniesService {
  constructor(
    @InjectModel(Company.name) private readonly companies: Model<Company>,
    @InjectQueue(JOBS_QUEUE) private readonly queue: Queue,
  ) {}

  async list(userId: string): Promise<CompanyDto[]> {
    const docs = await this.companies
      .find({ followedBy: new Types.ObjectId(userId) })
      .sort({ name: 1 })
      .exec();
    return docs.map(toCompanyDto);
  }

  /** Follows a company by name and/or careers URL, then lets the worker find its ATS. */
  async follow(userId: string, body: FollowCompany): Promise<CompanyDto> {
    const name = body.name ?? nameFromUrl(body.careersUrl!);
    const nameKey = flatText(name);
    const user = new Types.ObjectId(userId);
    let doc = await this.companies.findOne({ nameKey }).exec();
    let detect: boolean;
    if (!doc) {
      doc = await this.companies.create({
        name,
        nameKey,
        careersUrl: body.careersUrl,
        detectStatus: 'pending',
        followedBy: [user],
      });
      detect = true;
    } else {
      const urlChanged = !!body.careersUrl && body.careersUrl !== doc.careersUrl;
      detect = urlChanged || doc.detectStatus !== 'detected';
      const set = detect
        ? { detectStatus: 'pending', ...(urlChanged ? { careersUrl: body.careersUrl } : {}) }
        : undefined;
      await this.companies
        .updateOne(
          { _id: doc._id },
          { $addToSet: { followedBy: user }, ...(set ? { $set: set } : {}) },
        )
        .exec();
      doc = (await this.companies.findById(doc._id).exec())!;
    }
    if (detect) {
      await this.queue.add(
        COMPANY_DETECT_JOB,
        { companyId: String(doc._id) },
        { removeOnComplete: 200, removeOnFail: 200 },
      );
    }
    return toCompanyDto(doc);
  }

  async unfollow(userId: string, id: string): Promise<void> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Companie inexistentă');
    const user = new Types.ObjectId(userId);
    const res = await this.companies
      .updateOne({ _id: new Types.ObjectId(id), followedBy: user }, { $pull: { followedBy: user } })
      .exec();
    if (!res.modifiedCount) throw new NotFoundException('Nu urmărești această companie');
  }
}
