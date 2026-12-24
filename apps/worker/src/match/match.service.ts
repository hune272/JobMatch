import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { Model, Types } from 'mongoose';
import {
  DEFAULT_PREFERENCES,
  MATCH_PARTS,
  compact,
  computeMatch,
  cosineSimilarity,
  parseMatchWeights,
  type MatchBreakdown,
  type MatchProfile,
  type MatchResult,
  type MatchWeights,
  type ParsedResume,
  type Preferences,
  type SimilarSkill,
} from '@jobmatch/shared';
import { AI_PROVIDER, type AiProvider } from '../ai/ai-provider';
import { Resume } from '../resume/resume.model';
import { profileEmbeddingText } from '../resume/resume-parser';
import { JobEntity } from '../jobs/models/job.model';
import { UserView } from '../jobs/models/user.model';
import { jobEmbeddingText } from '../jobs/relevance';
import { MatchEntity, SkillView } from './match.model';
import { MatchExplainer } from './explainer';

export const JOBS_VECTOR_INDEX = 'jobs_vector';
const EMBEDDING_DIMENSIONS = 1024; // bge-m3
const EMBED_BATCH = 32;
const WRITE_BATCH = 200;
const JOB_EMBED_BATCH = 16;

export interface ActiveProfile {
  userId: Types.ObjectId;
  resumeId: Types.ObjectId;
  version: number;
  parsed: ParsedResume;
  preferences: Preferences;
  embedding?: number[];
}

type ScoredJob = Pick<
  JobEntity,
  'title' | 'seniority' | 'location' | 'requirements' | 'skills' | 'salary' | 'embedding'
> & { _id: Types.ObjectId };

const signatureOf = (m: MatchResult) =>
  JSON.stringify([
    m.score,
    m.matched,
    m.missing,
    m.partial,
    m.matchedNice,
    m.missingNice,
    m.blockers,
  ]);

@Injectable()
export class MatchService implements OnModuleInit {
  private readonly log = new Logger(MatchService.name);
  private readonly explainer: MatchExplainer;
  private readonly weights: MatchWeights;
  /** Skill name (lower case) → bge-m3 vector. */
  private readonly skillVectors = new Map<string, number[]>();

  constructor(
    @InjectModel(MatchEntity.name) private readonly matches: Model<MatchEntity>,
    @InjectModel(JobEntity.name) private readonly jobs: Model<JobEntity>,
    @InjectModel(Resume.name) private readonly resumes: Model<Resume>,
    @InjectModel(UserView.name) private readonly users: Model<UserView>,
    @InjectModel(SkillView.name) private readonly skills: Model<SkillView>,
    @Inject(AI_PROVIDER) private readonly ai: AiProvider,
    cfg: ConfigService,
  ) {
    this.explainer = new MatchExplainer(ai);
    this.weights = parseMatchWeights(cfg.get<string>('MATCH_WEIGHTS'));
  }

  /** Atlas Vector Search index on jobs.embedding (semantic search in the API). */
  async onModuleInit() {
    // Older jobs got embedding: [] (Mongoose's array default) when embedding failed.
    const cleaned = await this.jobs
      .updateMany({ embedding: { $size: 0 } }, { $unset: { embedding: 1 } })
      .exec()
      .catch(() => undefined);
    if (cleaned?.modifiedCount) {
      this.log.log(
        `Removed ${cleaned.modifiedCount} empty job embedding(s); they are embedded again`,
      );
    }
    try {
      const existing = await this.jobs.collection.listSearchIndexes(JOBS_VECTOR_INDEX).toArray();
      if (existing.length) return;
      await this.jobs.collection.createSearchIndex({
        name: JOBS_VECTOR_INDEX,
        type: 'vectorSearch',
        definition: {
          fields: [
            {
              type: 'vector',
              path: 'embedding',
              numDimensions: EMBEDDING_DIMENSIONS,
              similarity: 'cosine',
            },
            { type: 'filter', path: 'expired' },
          ],
        },
      });
      this.log.log(`Created the Vector Search index ${JOBS_VECTOR_INDEX}`);
    } catch (err) {
      this.log.warn(`Vector Search index not created: ${(err as Error).message}`);
    }
  }

  // -------------------------------------------------------------------------------------------
  // Profile

  /** The confirmed CV, else the newest parsed one (as the API's GET /me/profile). */
  async activeProfile(userId: Types.ObjectId): Promise<ActiveProfile | null> {
    const doc =
      (await this.resumes.findOne({ userId, status: 'confirmed' }).select('+embedding').exec()) ??
      (await this.resumes
        .findOne({ userId, status: 'parsed' })
        .sort({ version: -1 })
        .select('+embedding')
        .exec());
    if (!doc?.parsed) return null;
    const user = await this.users.findById(userId).lean().exec();
    return {
      userId,
      resumeId: doc._id,
      version: doc.version,
      parsed: doc.parsed,
      preferences: { ...DEFAULT_PREFERENCES, ...(user?.preferences ?? {}) },
      embedding: doc.embedding?.length ? doc.embedding : undefined,
    };
  }

  /** The profile may have been edited since it was parsed: embed what it says now. */
  private async refreshProfileEmbedding(p: ActiveProfile) {
    try {
      p.embedding = await this.ai.embed(profileEmbeddingText(p.parsed));
      await this.resumes.updateOne({ _id: p.resumeId }, { embedding: p.embedding });
    } catch (err) {
      this.log.warn(`Profile embedding skipped: ${(err as Error).message}`);
    }
  }

  private async userIds(): Promise<Types.ObjectId[]> {
    const users = await this.users.find().select('_id').lean().exec();
    return users.map((u) => u._id as Types.ObjectId);
  }

  // -------------------------------------------------------------------------------------------
  // Skill similarity (partial credit)

  /** Loads stored skill vectors and embeds the missing names (taxonomy ones are saved). */
  private async ensureSkillVectors(names: string[]) {
    if (!this.skillVectors.size) {
      const stored = await this.skills
        .find({ 'embedding.0': { $exists: true } })
        .select('canonical embedding')
        .lean()
        .exec();
      for (const s of stored) {
        if (s.embedding?.length) this.skillVectors.set(s.canonical.toLowerCase(), s.embedding);
      }
    }
    const missing = [...new Set(names)].filter((n) => !this.skillVectors.has(n.toLowerCase()));
    for (let i = 0; i < missing.length; i += EMBED_BATCH) {
      const batch = missing.slice(i, i + EMBED_BATCH);
      try {
        const vectors = await this.ai.embedMany(batch);
        await Promise.all(
          batch.map(async (name, k) => {
            this.skillVectors.set(name.toLowerCase(), vectors[k]);
            await this.skills.updateOne({ canonical: name }, { embedding: vectors[k] });
          }),
        );
      } catch (err) {
        this.log.warn(`Skill embeddings skipped (${batch.length}): ${(err as Error).message}`);
        return;
      }
    }
  }

  /** For a job skill you don't have: your most similar skill. */
  private similarTo(profileSkills: string[]): SimilarSkill {
    const memo = new Map<string, ReturnType<SimilarSkill>>();
    return (jobSkill) => {
      const key = jobSkill.toLowerCase();
      if (memo.has(key)) return memo.get(key);
      const v = this.skillVectors.get(key);
      let best: ReturnType<SimilarSkill>;
      if (v) {
        for (const skill of profileSkills) {
          const w = this.skillVectors.get(skill.toLowerCase());
          if (!w) continue;
          const similarity = cosineSimilarity(v, w);
          if (!best || similarity > best.similarity) best = { skill, similarity };
        }
      }
      memo.set(key, best);
      return best;
    };
  }

  // -------------------------------------------------------------------------------------------
  // Scoring

  /** Every user, every active job: after a confirmed profile or changed preferences. */
  async scoreAll(): Promise<number> {
    let total = 0;
    for (const userId of await this.userIds()) {
      const profile = await this.activeProfile(userId);
      if (!profile) continue;
      await this.refreshProfileEmbedding(profile);
      total += await this.score(profile, { expired: false, duplicateOf: { $exists: false } });
    }
    return total;
  }

  /** These jobs, for every user with a profile. */
  async scoreJobs(jobIds: string[]): Promise<number> {
    const ids = jobIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    if (!ids.length) return 0;
    let total = 0;
    for (const userId of await this.userIds()) {
      const profile = await this.activeProfile(userId);
      if (!profile) continue;
      if (!profile.embedding) await this.refreshProfileEmbedding(profile);
      total += await this.score(profile, { _id: { $in: ids }, duplicateOf: { $exists: false } });
    }
    return total;
  }

  private async score(profile: ActiveProfile, filter: Record<string, unknown>): Promise<number> {
    const started = Date.now();
    const jobs = (await this.jobs
      .find({ ...filter, importStatus: { $nin: ['importing', 'failed'] } })
      .select('title seniority location requirements skills salary +embedding')
      .lean()
      .exec()) as ScoredJob[];
    if (!jobs.length) return 0;
    await this.embedMissing(jobs);

    const profileSkills = profile.parsed.skills.map((s) => s.canonical);
    const jobSkills = jobs.flatMap((j) => [
      ...(j.requirements?.must ?? []),
      ...(j.requirements?.nice ?? []),
      ...j.skills,
    ]);
    await this.ensureSkillVectors([...profileSkills, ...jobSkills]);
    const similar = this.similarTo(profileSkills);

    const input: MatchProfile = {
      skills: profile.parsed.skills,
      experience: profile.parsed.experience,
      languages: profile.parsed.languages,
      preferences: profile.preferences,
      embedding: profile.embedding,
    };
    const existing = new Map(
      (
        await this.matches
          .find({ userId: profile.userId, jobId: { $in: jobs.map((j) => j._id) } })
          .select('jobId signature')
          .lean()
          .exec()
      ).map((m) => [String(m.jobId), m.signature]),
    );
    const weights = Object.fromEntries(
      MATCH_PARTS.map((k) => [k, Math.round(this.weights[k] * 100) / 100]),
    ) as MatchBreakdown;
    const now = new Date();

    const ops = jobs.map((job) => {
      const result = computeMatch(
        input,
        {
          title: job.title,
          seniority: job.seniority,
          location: job.location,
          requirements: job.requirements,
          skills: job.skills,
          salary: job.salary,
          embedding: job.embedding?.length ? job.embedding : undefined,
        },
        { weights: this.weights, similar, now },
      );
      const signature = `${profile.version}|${signatureOf(result)}`;
      const changed = existing.get(String(job._id)) !== signature;
      return {
        updateOne: {
          filter: { userId: profile.userId, jobId: job._id },
          update: {
            $set: compact({
              ...result,
              resumeVersion: profile.version,
              weights,
              signature,
              computedAt: now,
              ...(changed ? { explanationStatus: 'none' as const } : {}),
            }),
            ...(changed ? { $unset: { explanation: 1, explanationSource: 1 } } : {}),
          },
          upsert: true,
        },
      };
    });
    for (let i = 0; i < ops.length; i += WRITE_BATCH) {
      await this.matches.bulkWrite(ops.slice(i, i + WRITE_BATCH), { ordered: false });
    }
    this.log.log(
      `Scored ${jobs.length} job(s) for profile v${profile.version} in ${Date.now() - started} ms`,
    );
    return jobs.length;
  }

  /** Jobs whose embedding failed at ingest (Ollama busy): embed them now, for the semantic part. */
  private async embedMissing(jobs: ScoredJob[]) {
    const missing = jobs.filter((j) => !j.embedding?.length);
    if (!missing.length) return;
    const started = Date.now();
    let done = 0;
    for (let i = 0; i < missing.length; i += JOB_EMBED_BATCH) {
      const batch = missing.slice(i, i + JOB_EMBED_BATCH);
      const texts = await this.jobs
        .find({ _id: { $in: batch.map((j) => j._id) } })
        .select('title company skills description')
        .lean()
        .exec();
      const byId = new Map(texts.map((t) => [String(t._id), t]));
      try {
        const vectors = await this.ai.embedMany(
          batch.map((j) => {
            const t = byId.get(String(j._id));
            return jobEmbeddingText({
              title: t?.title ?? j.title,
              company: t?.company ?? '',
              skills: t?.skills ?? j.skills,
              description: t?.description ?? '',
            });
          }),
        );
        await Promise.all(
          batch.map((j, k) => {
            j.embedding = vectors[k];
            return this.jobs.updateOne({ _id: j._id }, { embedding: vectors[k] });
          }),
        );
        done += batch.length;
      } catch (err) {
        this.log.warn(`Job embeddings skipped (${batch.length}): ${(err as Error).message}`);
        break;
      }
    }
    this.log.log(
      `Embedded ${done}/${missing.length} job(s) without embedding in ${Date.now() - started} ms`,
    );
  }

  // -------------------------------------------------------------------------------------------
  // Explanation

  async explain(userId: string, jobId: string) {
    const uid = new Types.ObjectId(userId);
    const jid = new Types.ObjectId(jobId);
    let match = await this.matches.findOne({ userId: uid, jobId: jid }).lean().exec();
    if (!match) {
      await this.scoreJobs([jobId]);
      match = await this.matches.findOne({ userId: uid, jobId: jid }).lean().exec();
    }
    const [job, profile] = await Promise.all([
      this.jobs.findById(jid).select('title company').lean().exec(),
      this.activeProfile(uid),
    ]);
    if (!match || !job || !profile) {
      await this.matches.updateOne({ userId: uid, jobId: jid }, { explanationStatus: 'failed' });
      return;
    }
    const started = Date.now();
    const result = await this.explainer.explain({
      job: { title: job.title, company: job.company },
      match: match as unknown as MatchResult,
      profileSkills: profile.parsed.skills.map((s) => s.canonical),
      targetRoles: profile.parsed.targetRoles,
    });
    // Only if the score has not changed in the meantime.
    await this.matches.updateOne(
      { userId: uid, jobId: jid, signature: match.signature },
      {
        explanation: result.text,
        explanationSource: result.source,
        explanationStatus: 'ready',
      },
    );
    this.log.log(
      `Explanation for "${job.title}" (${result.source}) in ${((Date.now() - started) / 1000).toFixed(1)}s` +
        `${result.rejected ? ` – LLM answer rejected: ${result.rejected}` : ''}`,
    );
  }

  async explainFailed(userId: string, jobId: string) {
    if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(jobId)) return;
    await this.matches.updateOne(
      {
        userId: new Types.ObjectId(userId),
        jobId: new Types.ObjectId(jobId),
        explanationStatus: 'pending',
      },
      { explanationStatus: 'failed' },
    );
  }
}
