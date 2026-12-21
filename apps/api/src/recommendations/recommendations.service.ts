import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Model, Types } from 'mongoose';
import {
  ENRICH_QUEUE,
  LEARNING_PLAN_JOB,
  RECOMMENDATION_RULES,
  SkillNormalizer,
  classifyRecommendation,
  compact,
  companiesToWatch,
  flatText,
  skillGaps,
  skillResources,
  type LearningPlan,
  type LearningStatus,
  type RecommendationJob,
  type RecommendationsResponse,
  type ScoredJobFacts,
  type SkillGapsResponse,
} from '@jobmatch/shared';
import { Job } from '../jobs/job.schema';
import { toJobSummary } from '../jobs/jobs.service';
import { Match } from '../matches/match.schema';
import { MatchesService } from '../matches/matches.service';
import { Company } from '../companies/company.schema';
import { Resume, ResumeDocument } from '../resumes/resume.schema';
import { Learning } from './learning.schema';

const normalizer = new SkillNormalizer();
const oid = (id: string) => new Types.ObjectId(id);
type JobDoc = Partial<Job> & { _id: Types.ObjectId };
type MatchDoc = Partial<Match> & { jobId: Types.ObjectId };

/** The canonical name of a skill from the URL; 404 for nonsense. */
export function canonicalSkill(raw: string): string {
  const name = raw.trim();
  if (!name || name.length > 100) throw new NotFoundException('Skill necunoscut');
  return normalizer.match(name).canonical;
}

@Injectable()
export class RecommendationsService {
  constructor(
    @InjectModel(Match.name) private readonly matches: Model<Match>,
    @InjectModel(Job.name) private readonly jobs: Model<Job>,
    @InjectModel(Company.name) private readonly companies: Model<Company>,
    @InjectModel(Resume.name) private readonly resumes: Model<Resume>,
    @InjectModel(Learning.name) private readonly learning: Model<Learning>,
    @InjectQueue(ENRICH_QUEUE) private readonly llmQueue: Queue,
    private readonly matchesService: MatchesService,
  ) {}

  /** Your scored, active, not duplicated jobs with what the rules need. */
  private async scored(userId: string) {
    const matches = (await this.matches
      .find({ userId: oid(userId) })
      .select('jobId score breakdown matched missing missingNice capped')
      .lean()
      .exec()) as MatchDoc[];
    const byJob = new Map(matches.map((m) => [String(m.jobId), m]));
    const jobs = (await this.jobs
      .find({
        _id: { $in: matches.map((m) => m.jobId) },
        expired: false,
        duplicateOf: { $exists: false },
        importStatus: { $nin: ['importing', 'failed'] },
      })
      .select('-description')
      .lean()
      .exec()) as JobDoc[];
    const facts: Array<ScoredJobFacts & { doc: JobDoc; match: MatchDoc }> = jobs.map((doc) => {
      const m = byJob.get(String(doc._id))!;
      return {
        jobId: String(doc._id),
        title: doc.title ?? '',
        company: doc.company ?? '',
        companyKey: doc.companyKey || flatText(doc.company ?? ''),
        postedAt: doc.postedAt,
        firstSeenAt: doc.firstSeenAt,
        expired: !!doc.expired,
        score: m.score ?? 0,
        breakdown: m.breakdown!,
        missing: m.missing ?? [],
        missingNice: m.missingNice ?? [],
        capped: !!m.capped,
        doc,
        match: m,
      };
    });
    return facts.sort((a, b) => b.score - a.score);
  }

  async recommendations(userId: string, now = new Date()): Promise<RecommendationsResponse> {
    const facts = await this.scored(userId);
    const toItem = (f: (typeof facts)[number]): RecommendationJob =>
      compact({
        ...toJobSummary(f.doc),
        match: {
          score: f.score,
          matched: f.match.matched ?? [],
          missing: f.missing,
          capped: f.capped,
        },
        toLearn: f.missing,
        missingNice: f.missingNice,
      });
    const kinds = facts.map((f) => classifyRecommendation(f, now));
    const pick = (kind: string) =>
      facts
        .filter((_, i) => kinds[i] === kind)
        .slice(0, RECOMMENDATION_RULES.sectionLimit)
        .map(toItem);
    const followed = await this.companies
      .find({ followedBy: oid(userId) })
      .select('nameKey')
      .lean()
      .exec();
    return {
      applyNow: pick('applyNow'),
      almost: pick('almost'),
      companies: companiesToWatch(facts, new Set(followed.map((c) => c.nameKey))),
      scored: facts.length,
    };
  }

  async skillGaps(userId: string, limit = 30): Promise<SkillGapsResponse> {
    const [facts, tracked] = await Promise.all([
      this.scored(userId),
      this.learning
        .find({ userId: oid(userId), status: { $exists: true } })
        .select('skill status')
        .lean()
        .exec(),
    ]);
    const status = new Map(tracked.map((t) => [t.skill, t.status!]));
    const { items, considered } = skillGaps(facts);
    return {
      items: items.slice(0, limit).map((g) => compact({ ...g, status: status.get(g.skill) })),
      considered,
      tracked: tracked.map((t) => ({ skill: t.skill, status: t.status! })),
    };
  }

  // -------------------------------------------------------------------------------------------
  // Learning

  private async activeResume(userId: string): Promise<ResumeDocument | null> {
    const uid = oid(userId);
    return (
      (await this.resumes.findOne({ userId: uid, status: 'confirmed' }).exec()) ??
      (await this.resumes.findOne({ userId: uid, status: 'parsed' }).sort({ version: -1 }).exec())
    );
  }

  private inProfile(resume: ResumeDocument | null, skill: string) {
    const key = skill.toLowerCase();
    return !!resume?.parsed?.skills.some((s) => s.canonical.toLowerCase() === key);
  }

  /**
   * Official docs, steps and a portfolio project for one skill. The first call asks the worker
   * for the plan (planStatus "pending": poll); refresh=true asks again.
   */
  async plan(userId: string, rawSkill: string, refresh = false): Promise<LearningPlan> {
    const skill = canonicalSkill(rawSkill);
    const uid = oid(userId);
    const resume = await this.activeResume(userId);
    if (!resume?.parsed) {
      throw new ConflictException('Încarcă și confirmă CV-ul ca planul să pornească de la el.');
    }
    let doc = await this.learning.findOne({ userId: uid, skill }).exec();
    if (!doc) doc = await this.learning.create({ userId: uid, skill, planStatus: 'none' });
    const ask = refresh
      ? doc.planStatus !== 'pending'
      : !doc.planStatus || doc.planStatus === 'none';
    if (ask) {
      await this.learning.updateOne({ _id: doc._id }, { planStatus: 'pending' }).exec();
      doc.planStatus = 'pending';
      await this.llmQueue.add(
        LEARNING_PLAN_JOB,
        { userId, skill },
        { lifo: true, removeOnComplete: 200, removeOnFail: 200 },
      );
    }
    return compact({
      skill,
      status: doc.status,
      resources: skillResources(skill),
      steps: doc.plan?.steps,
      project: doc.plan?.project,
      planStatus: doc.planStatus,
      planSource: doc.planSource,
      inProfile: this.inProfile(resume, skill),
    });
  }

  async setStatus(userId: string, rawSkill: string, status: LearningStatus) {
    const skill = canonicalSkill(rawSkill);
    const uid = oid(userId);
    const doc = await this.learning.findOne({ userId: uid, skill }).exec();
    if (doc) await this.learning.updateOne({ _id: doc._id }, { status }).exec();
    else await this.learning.create({ userId: uid, skill, status, planStatus: 'none' });
    const resume = await this.activeResume(userId);
    return { skill, status, inProfile: this.inProfile(resume, skill) };
  }

  /**
   * Adds a skill you marked as learned to the active profile (only when you ask: the web asks
   * you to confirm), then recomputes the scores.
   */
  async addToProfile(userId: string, rawSkill: string) {
    const skill = canonicalSkill(rawSkill);
    const doc = await this.learning
      .findOne({ userId: oid(userId), skill })
      .lean()
      .exec();
    if (doc?.status !== 'learned') {
      throw new ConflictException('Marchează întâi skillul ca „am învățat”.');
    }
    const resume = await this.activeResume(userId);
    if (!resume?.parsed) throw new ConflictException('Nu ai încă un profil (CV parsat).');
    if (this.inProfile(resume, skill)) throw new ConflictException('Skillul e deja în profil.');
    const m = normalizer.match(skill);
    resume.parsed.skills.push({
      name: skill,
      canonical: m.canonical,
      category: m.category,
      evidence: 'Adăugat de tine din JobMatch (marcat „am învățat”).',
      known: m.known,
    });
    resume.markModified('parsed');
    await resume.save();
    await this.matchesService.recompute('profile');
    return { skill, inProfile: true };
  }
}
