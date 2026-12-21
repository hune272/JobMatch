import { z } from 'zod';

export const HealthSchema = z.object({
  status: z.literal('ok'),
  service: z.string(),
  time: z.string(),
});
export type Health = z.infer<typeof HealthSchema>;

export const PING_QUEUE = 'ping';
export const PingJobSchema = z.object({ message: z.string().default('ping') });
export type PingJob = z.infer<typeof PingJobSchema>;

export * from './auth';
export * from './resume';
export * from './skills/taxonomy';
export * from './skills/normalize';
export * from './jobs';
export * from './job-text';
export * from './skills/extract';
export * from './match-schema';
export * from './match';
export * from './skills/docs';
export * from './advice';
export * from './ai-mock';
export * from './job-query';
