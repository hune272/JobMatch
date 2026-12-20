import {
  PreferencesSchema,
  ProfileSchema,
  ResumeSchema,
  ResumeStatusResponseSchema,
  type ParsedResume,
  type Preferences,
  type PreferencesPatch,
  type Profile,
  type Resume,
  type ResumeStatusResponse,
} from '@jobmatch/shared';
import { useMemo } from 'react';
import { useAuth, type AuthFetch } from '@/auth/AuthContext';
import { json } from './api';

const sendJson = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export function resumesApi(authFetch: AuthFetch) {
  return {
    async upload(file: File): Promise<Resume> {
      const form = new FormData();
      form.append('file', file);
      return ResumeSchema.parse(
        await json(await authFetch('/resumes', { method: 'POST', body: form })),
      );
    },
    async list(): Promise<Resume[]> {
      return ResumeSchema.array().parse(await json(await authFetch('/resumes')));
    },
    async status(id: string): Promise<ResumeStatusResponse> {
      return ResumeStatusResponseSchema.parse(await json(await authFetch(`/resumes/${id}/status`)));
    },
    async saveParsed(id: string, parsed: ParsedResume): Promise<Resume> {
      return ResumeSchema.parse(
        await json(await authFetch(`/resumes/${id}/parsed`, sendJson('PATCH', parsed))),
      );
    },
    async confirm(id: string): Promise<Resume> {
      return ResumeSchema.parse(
        await json(await authFetch(`/resumes/${id}/confirm`, { method: 'POST' })),
      );
    },
    async profile(): Promise<Profile> {
      return ProfileSchema.parse(await json(await authFetch('/me/profile')));
    },
    async savePreferences(patch: PreferencesPatch): Promise<Preferences> {
      return PreferencesSchema.parse(
        await json(await authFetch('/me/preferences', sendJson('PATCH', patch))),
      );
    },
  };
}

export function useResumesApi() {
  const { authFetch } = useAuth();
  return useMemo(() => resumesApi(authFetch), [authFetch]);
}
