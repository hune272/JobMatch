import {
  ApplicationSchema,
  LearningPlanSchema,
  RecommendationsResponseSchema,
  SavedSearchSchema,
  SkillGapsResponseSchema,
  type AlertFrequency,
  type Application,
  type ApplicationCreateInput,
  type ApplicationPatch,
  type ApplicationStatus,
  type LearningPlan,
  type LearningStatus,
  type RecommendationsResponse,
  type SavedSearch,
  type SavedSearchCreateInput,
  type SkillGapsResponse,
} from '@jobmatch/shared';
import { useMemo } from 'react';
import { useAuth, type AuthFetch } from '@/auth/AuthContext';
import { json } from './api';

const sendJson = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const enc = encodeURIComponent;

async function noContent(res: Response) {
  if (!res.ok) await json(res);
}

/** M4: recommendations, skill gaps, learning, tracker, saved searches. */
export function adviceApi(authFetch: AuthFetch) {
  return {
    async recommendations(): Promise<RecommendationsResponse> {
      return RecommendationsResponseSchema.parse(await json(await authFetch('/recommendations')));
    },
    async skillGaps(): Promise<SkillGapsResponse> {
      return SkillGapsResponseSchema.parse(
        await json(await authFetch('/recommendations/skill-gaps')),
      );
    },
    async plan(skill: string, refresh = false): Promise<LearningPlan> {
      return LearningPlanSchema.parse(
        await json(await authFetch(`/skill-gaps/${enc(skill)}/plan${refresh ? '?refresh=1' : ''}`)),
      );
    },
    async setLearning(skill: string, status: LearningStatus): Promise<void> {
      await json(await authFetch(`/skill-gaps/${enc(skill)}`, sendJson('PATCH', { status })));
    },
    async addToProfile(skill: string): Promise<void> {
      await json(await authFetch(`/skill-gaps/${enc(skill)}/add-to-profile`, { method: 'POST' }));
    },
    async applications(jobId?: string): Promise<Application[]> {
      return ApplicationSchema.array().parse(
        await json(await authFetch(`/applications${jobId ? `?jobId=${enc(jobId)}` : ''}`)),
      );
    },
    async createApplication(body: ApplicationCreateInput): Promise<Application> {
      return ApplicationSchema.parse(
        await json(await authFetch('/applications', sendJson('POST', body))),
      );
    },
    async updateApplication(id: string, patch: ApplicationPatch): Promise<Application> {
      return ApplicationSchema.parse(
        await json(await authFetch(`/applications/${enc(id)}`, sendJson('PATCH', patch))),
      );
    },
    async deleteApplication(id: string): Promise<void> {
      await noContent(await authFetch(`/applications/${enc(id)}`, { method: 'DELETE' }));
    },
    async tailor(id: string): Promise<Application> {
      return ApplicationSchema.parse(
        await json(await authFetch(`/applications/${enc(id)}/tailor`, { method: 'POST' })),
      );
    },
    async savedSearches(): Promise<SavedSearch[]> {
      return SavedSearchSchema.array().parse(await json(await authFetch('/saved-searches')));
    },
    async saveSearch(body: SavedSearchCreateInput): Promise<SavedSearch> {
      return SavedSearchSchema.parse(
        await json(await authFetch('/saved-searches', sendJson('POST', body))),
      );
    },
    async setAlert(id: string, alertFrequency: AlertFrequency): Promise<SavedSearch> {
      return SavedSearchSchema.parse(
        await json(
          await authFetch(`/saved-searches/${enc(id)}`, sendJson('PATCH', { alertFrequency })),
        ),
      );
    },
    async seen(id: string): Promise<SavedSearch> {
      return SavedSearchSchema.parse(
        await json(await authFetch(`/saved-searches/${enc(id)}/seen`, { method: 'POST' })),
      );
    },
    async deleteSearch(id: string): Promise<void> {
      await noContent(await authFetch(`/saved-searches/${enc(id)}`, { method: 'DELETE' }));
    },
  };
}

export type AdviceApi = ReturnType<typeof adviceApi>;

export function useAdviceApi() {
  const { authFetch } = useAuth();
  return useMemo(() => adviceApi(authFetch), [authFetch]);
}

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  saved: 'Salvat',
  applied: 'Aplicat',
  interview: 'Interviu',
  offer: 'Ofertă',
  rejected: 'Respins',
};

export const LEARNING_STATUS_LABELS: Record<LearningStatus, string> = {
  'to-learn': 'De învățat',
  learning: 'Învăț',
  learned: 'Am învățat',
};

export const ALERT_LABELS: Record<AlertFrequency, string> = {
  none: 'Fără alertă',
  daily: 'Zilnic',
  weekly: 'Săptămânal',
};
