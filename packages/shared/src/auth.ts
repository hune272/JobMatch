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

// ---------------------------------------------------------------------------------------------
// Your data (GDPR): export and account deletion

/** DELETE /me: the password again, so a stolen session alone cannot wipe the account. */
export const DeleteAccountSchema = z.object({ password: z.string().min(1).max(200) }).strict();
export type DeleteAccount = z.infer<typeof DeleteAccountSchema>;

/** What DELETE /me removed, per collection (and the uploaded CV files). */
export const DeleteAccountResponseSchema = z.object({
  deleted: z.record(z.string(), z.number().int()),
  files: z.number().int(),
});
export type DeleteAccountResponse = z.infer<typeof DeleteAccountResponseSchema>;

/** Collections with the account's own data, as they appear in GET /me/export. */
export const USER_DATA_COLLECTIONS = [
  'resumes',
  'matches',
  'applications',
  'savedSearches',
  'learning',
] as const;
