import { z } from 'zod';

export const LoginRequestSchema = z.object({
  email: z.email('Email invalid').trim().toLowerCase(),
  password: z.string().min(8, 'Parola are minim 8 caractere'),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const RefreshRequestSchema = z.object({
  refreshToken: z.string().min(1),
});
export type RefreshRequest = z.infer<typeof RefreshRequestSchema>;

export const TokenPairSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  tokenType: z.literal('Bearer'),
  expiresIn: z.number().int().positive(),
});
export type TokenPair = z.infer<typeof TokenPairSchema>;

export const MeSchema = z.object({
  id: z.string(),
  email: z.email(),
  createdAt: z.string(),
});
export type Me = z.infer<typeof MeSchema>;
