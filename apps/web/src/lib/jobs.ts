import {
  CompanySchema,
  JobListResponseSchema,
  JobSchema,
  MatchSchema,
  SemanticSearchResponseSchema,
  SourceInfoSchema,
  SourceRunSchema,
  type Company,
  type FollowCompany,
  type Job,
  type JobImport,
  type JobListResponse,
  type Match,
  type SemanticSearchInput,
  type SemanticSearchResponse,
  type SourceInfo,
  type SourceRun,
} from '@jobmatch/shared';
import { useMemo } from 'react';
import { useAuth, type AuthFetch } from '@/auth/AuthContext';
import { json } from './api';

const sendJson = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

/** Filter values as they come from the page URL; the API validates them. */
export type JobsQuery = Record<string, string | number | string[] | undefined>;

/** Query string for GET /jobs; empty values are left out. */
export function jobsSearch(query: JobsQuery): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === '' || value === null) continue;
    params.set(key, Array.isArray(value) ? value.join(',') : String(value));
  }
  return params.toString();
}

export function jobsApi(authFetch: AuthFetch) {
  return {
    async list(query: JobsQuery): Promise<JobListResponse> {
      const qs = jobsSearch(query);
      return JobListResponseSchema.parse(await json(await authFetch(`/jobs${qs ? `?${qs}` : ''}`)));
    },
    async get(id: string): Promise<Job> {
      return JobSchema.parse(await json(await authFetch(`/jobs/${encodeURIComponent(id)}`)));
    },
    async import(body: JobImport): Promise<Job> {
      return JobSchema.parse(await json(await authFetch('/jobs/import', sendJson('POST', body))));
    },
    /** Score and breakdown; 404 (ApiError) while it is being computed. */
    async match(jobId: string): Promise<Match> {
      return MatchSchema.parse(
        await json(await authFetch(`/matches/${encodeURIComponent(jobId)}`)),
      );
    },
    async recompute(): Promise<void> {
      await json(await authFetch('/matches/recompute', { method: 'POST' }));
    },
    async semantic(body: SemanticSearchInput): Promise<SemanticSearchResponse> {
      return SemanticSearchResponseSchema.parse(
        await json(await authFetch('/jobs/search/semantic', sendJson('POST', body))),
      );
    },
    async companies(): Promise<Company[]> {
      return CompanySchema.array().parse(await json(await authFetch('/companies')));
    },
    async follow(body: FollowCompany): Promise<Company> {
      return CompanySchema.parse(
        await json(await authFetch('/companies/follow', sendJson('POST', body))),
      );
    },
    async unfollow(id: string): Promise<void> {
      const res = await authFetch(`/companies/${encodeURIComponent(id)}/follow`, {
        method: 'DELETE',
      });
      if (!res.ok) await json(res);
    },
    async sources(): Promise<SourceInfo[]> {
      return SourceInfoSchema.array().parse(await json(await authFetch('/sources')));
    },
    async runSource(name: string): Promise<void> {
      await json(await authFetch(`/sources/${encodeURIComponent(name)}/run`, { method: 'POST' }));
    },
    async runs(): Promise<SourceRun[]> {
      return SourceRunSchema.array().parse(await json(await authFetch('/sources/runs?limit=10')));
    },
  };
}

export type JobsApi = ReturnType<typeof jobsApi>;

export function useJobsApi() {
  const { authFetch } = useAuth();
  return useMemo(() => jobsApi(authFetch), [authFetch]);
}
