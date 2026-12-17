import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

@Schema({ _id: false })
export class Preferences {
  @Prop({ type: [String], default: [] }) cities!: string[];
  @Prop({ type: [String], default: [] }) workMode!: string[];
  @Prop({ type: [String], default: [] }) seniority!: string[];
  @Prop() minSalary?: number;
  @Prop({ type: [String], default: [] }) languages!: string[];
  @Prop({ type: [String], default: [] }) excludeSkills!: string[];
}

@Schema({ collection: 'users', timestamps: { createdAt: true, updatedAt: true } })
export class User {
  @Prop({ required: true, unique: true, lowercase: true, trim: true }) email!: string;
  @Prop({ required: true }) passwordHash!: string;
  @Prop({ type: Preferences, default: () => ({}) }) preferences!: Preferences;
  createdAt!: Date;
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);
