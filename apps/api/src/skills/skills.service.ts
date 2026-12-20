import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { SKILL_TAXONOMY, type TaxonomySkill } from '@jobmatch/shared';
import { Skill } from './skill.schema';

@Injectable()
export class SkillsService implements OnApplicationBootstrap {
  private readonly log = new Logger(SkillsService.name);

  constructor(@InjectModel(Skill.name) private readonly skills: Model<Skill>) {}

  /** Upserts the built-in taxonomy, so the collection follows the code. */
  async onApplicationBootstrap() {
    try {
      const res = await this.skills.bulkWrite(
        SKILL_TAXONOMY.map((s) => ({
          updateOne: {
            filter: { canonical: s.canonical },
            update: { $set: { aliases: s.aliases, category: s.category } },
            upsert: true,
          },
        })),
        { ordered: false },
      );
      this.log.log(
        `Skill taxonomy: ${SKILL_TAXONOMY.length} skills (${res.upsertedCount} new, ${res.modifiedCount} updated)`,
      );
    } catch (err) {
      this.log.warn(`Could not seed the skill taxonomy: ${(err as Error).message}`);
    }
  }

  async list(): Promise<TaxonomySkill[]> {
    const docs = await this.skills.find().sort({ canonical: 1 }).lean().exec();
    return docs.map((d) => ({ canonical: d.canonical, category: d.category, aliases: d.aliases }));
  }
}
