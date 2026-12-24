import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Model, Types } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import {
  ParsedResumeSchema,
  RESUME_MIME_TYPES,
  compact,
  RESUME_PARSE_JOB,
  RESUME_QUEUE,
  SkillNormalizer,
  type ParsedResume,
  type Resume as ResumeDto,
  type ResumeParseJob,
  type ResumeStatusResponse,
} from '@jobmatch/shared';
import { Resume, ResumeDocument } from './resume.schema';
import { encryptFile, uploadKey } from './file-crypto';
import { extractText, sniffKind } from './text-extractor';

export interface UploadedCv {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

const normalizer = new SkillNormalizer();

/** Stored profile, validated; a document that no longer validates is logged, not a 500. */
function readParsed(doc: ResumeDocument): ParsedResume | undefined {
  if (!doc.parsed) return undefined;
  const result = ParsedResumeSchema.safeParse(compact(doc.parsed));
  if (result.success) return result.data;
  new Logger('ResumesService').warn(
    `Resume ${doc._id} has an invalid parsed profile: ${result.error.message}`,
  );
  return undefined;
}

export function toResumeDto(doc: ResumeDocument): ResumeDto {
  return {
    id: String(doc._id),
    version: doc.version,
    fileName: doc.fileName,
    mimeType: doc.mimeType,
    size: doc.size,
    status: doc.status,
    error: doc.error ?? undefined,
    parsed: readParsed(doc),
    parseMs: doc.parseMs ?? undefined,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
    confirmedAt: doc.confirmedAt?.toISOString(),
  };
}

@Injectable()
export class ResumesService {
  private readonly log = new Logger(ResumesService.name);

  constructor(
    @InjectModel(Resume.name) private readonly resumes: Model<Resume>,
    @InjectQueue(RESUME_QUEUE) private readonly queue: Queue<ResumeParseJob>,
    private readonly cfg: ConfigService,
  ) {}

  private get uploadsDir() {
    return resolve(process.cwd(), this.cfg.get<string>('UPLOADS_DIR', '../../.data/uploads'));
  }

  async upload(userId: string, file: UploadedCv | undefined): Promise<ResumeDto> {
    if (!file) throw new BadRequestException('Lipsește fișierul (câmpul "file").');
    const kind = sniffKind(file.buffer);
    const declared = RESUME_MIME_TYPES[file.mimetype as keyof typeof RESUME_MIME_TYPES];
    if (!kind || (declared && declared !== kind)) {
      throw new BadRequestException('Sunt acceptate doar fișiere PDF sau DOCX.');
    }
    const rawText = await extractText(file.buffer, kind);

    // Encrypted at rest (see file-crypto.ts).
    const fileKey = join(userId, `${randomUUID()}.${kind}.enc`);
    await mkdir(join(this.uploadsDir, userId), { recursive: true });
    const key = uploadKey(this.cfg.get('UPLOADS_KEY'), this.cfg.get('JWT_ACCESS_SECRET'));
    await writeFile(join(this.uploadsDir, fileKey), encryptFile(file.buffer, key));

    const last = await this.resumes
      .findOne({ userId: new Types.ObjectId(userId) })
      .sort({ version: -1 })
      .select('version')
      .exec();
    const noText = rawText.length < 50;
    const doc = await this.resumes.create({
      userId: new Types.ObjectId(userId),
      version: (last?.version ?? 0) + 1,
      fileKey,
      fileName: file.originalname.slice(0, 200),
      mimeType: kind === 'pdf' ? 'application/pdf' : file.mimetype,
      size: file.size,
      rawText,
      status: noText ? 'failed' : 'uploaded',
      error: noText
        ? 'Nu am găsit text în fișier (poate e o imagine scanată). Încearcă un PDF cu text.'
        : undefined,
    });
    if (!noText) {
      await this.queue.add(
        RESUME_PARSE_JOB,
        { resumeId: String(doc._id) },
        { attempts: 1, removeOnComplete: 100, removeOnFail: 100 },
      );
      this.log.log(`Resume v${doc.version} queued for parsing (${rawText.length} chars)`);
    }
    return toResumeDto(doc);
  }

  async list(userId: string): Promise<ResumeDto[]> {
    const docs = await this.resumes
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ version: -1 })
      .select('-rawText')
      .exec();
    return docs.map(toResumeDto);
  }

  private async find(userId: string, id: string): Promise<ResumeDocument> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException();
    const doc = await this.resumes
      .findOne({ _id: id, userId: new Types.ObjectId(userId) })
      .select('-rawText')
      .exec();
    if (!doc) throw new NotFoundException();
    return doc;
  }

  async get(userId: string, id: string): Promise<ResumeDto> {
    return toResumeDto(await this.find(userId, id));
  }

  async status(userId: string, id: string): Promise<ResumeStatusResponse> {
    const r = toResumeDto(await this.find(userId, id));
    return { id: r.id, version: r.version, status: r.status, error: r.error, parseMs: r.parseMs };
  }

  /** Saves the user's corrections. Editing a confirmed profile makes it "parsed" again. */
  async updateParsed(userId: string, id: string, edited: ParsedResume): Promise<ResumeDto> {
    const doc = await this.find(userId, id);
    if (doc.status !== 'parsed' && doc.status !== 'confirmed') {
      throw new ConflictException('CV-ul nu este încă parsat.');
    }
    // Re-normalize: renamed or added skills get their canonical name; known skills take the
    // taxonomy category, unknown ones keep the category the user chose.
    const skills = normalizer.normalizeAll(edited.skills);
    doc.parsed = compact(ParsedResumeSchema.parse({ ...edited, skills }));
    doc.markModified('parsed');
    doc.status = 'parsed';
    doc.confirmedAt = undefined;
    await doc.save();
    return toResumeDto(doc);
  }

  /** Marks this version as the active profile; any other confirmed version goes back to parsed. */
  async confirm(userId: string, id: string): Promise<ResumeDto> {
    const doc = await this.find(userId, id);
    if (doc.status !== 'parsed' && doc.status !== 'confirmed') {
      throw new ConflictException('Doar un CV parsat poate fi confirmat.');
    }
    await this.resumes
      .updateMany(
        { userId: new Types.ObjectId(userId), status: 'confirmed', _id: { $ne: doc._id } },
        { status: 'parsed', $unset: { confirmedAt: 1 } },
      )
      .exec();
    doc.status = 'confirmed';
    doc.confirmedAt = new Date();
    await doc.save();
    return toResumeDto(doc);
  }

  /** The active profile: the confirmed version, else the newest parsed one. */
  async current(userId: string): Promise<ResumeDto | null> {
    const uid = new Types.ObjectId(userId);
    const doc =
      (await this.resumes
        .findOne({ userId: uid, status: 'confirmed' })
        .select('-rawText')
        .exec()) ??
      (await this.resumes
        .findOne({ userId: uid, status: 'parsed' })
        .sort({ version: -1 })
        .select('-rawText')
        .exec());
    return doc ? toResumeDto(doc) : null;
  }
}
