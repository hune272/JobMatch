import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { ATS_KINDS, DETECT_STATUSES, type AtsKind, type DetectStatus } from '@jobmatch/shared';

/** The worker's view of "companies" (the API creates them when you follow a company). */
@Schema({ collection: 'companies', timestamps: true, strict: false })
export class CompanyEntity {
  @Prop() name!: string;
  @Prop() careersUrl?: string;
  @Prop({ type: String, enum: ATS_KINDS }) ats?: AtsKind;
  @Prop() atsToken?: string;
  @Prop({ type: String, enum: DETECT_STATUSES }) detectStatus!: DetectStatus;
  @Prop() detectError?: string;
  @Prop({ type: [Types.ObjectId], default: [] }) followedBy!: Types.ObjectId[];
  @Prop({ default: 0 }) jobCount!: number;
  @Prop() lastRunAt?: Date;
}

export type CompanyDocument = HydratedDocument<CompanyEntity>;
export const CompanyEntitySchema = SchemaFactory.createForClass(CompanyEntity);
