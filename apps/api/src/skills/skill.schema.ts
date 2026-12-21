import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SKILL_CATEGORIES, type SkillCategory } from '@jobmatch/shared';

@Schema({ collection: 'skills', timestamps: true })
export class Skill {
  @Prop({ required: true, unique: true }) canonical!: string;
  @Prop({ type: [String], default: [], index: true }) aliases!: string[];
  @Prop({ type: String, enum: SKILL_CATEGORIES, required: true }) category!: SkillCategory;
  @Prop() escoUri?: string;
  /** Filled in M3 (skill similarity for partial credit). */
  @Prop({ type: [Number], select: false, default: undefined }) embedding?: number[];
}

export const SkillSchema = SchemaFactory.createForClass(Skill);
