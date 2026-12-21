import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { ATS_KINDS, DETECT_STATUSES, type AtsKind, type DetectStatus } from '@jobmatch/shared';

/** Followed companies (spec: companies). The worker fills ats / atsToken and jobCount. */
@Schema({ collection: 'companies', timestamps: true })
export class Company {
  @Prop({ required: true }) name!: string;
  /** flatText(name): one company per name, whatever the spelling. */
  @Prop({ required: true, unique: true }) nameKey!: string;
  @Prop() careersUrl?: string;
  @Prop({ type: String, enum: ATS_KINDS }) ats?: AtsKind;
  @Prop() atsToken?: string;
  @Prop({ type: String, enum: DETECT_STATUSES, default: 'pending' }) detectStatus!: DetectStatus;
  @Prop() detectError?: string;
  @Prop({ type: [Types.ObjectId], default: [], index: true }) followedBy!: Types.ObjectId[];
  @Prop({ default: 0 }) jobCount!: number;
  @Prop() lastRunAt?: Date;
}

export type CompanyDocument = HydratedDocument<Company>;
export const CompanySchema = SchemaFactory.createForClass(Company);
