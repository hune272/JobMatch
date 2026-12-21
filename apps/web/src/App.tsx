import type { ComponentType } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { RequireAuth } from './auth/RequireAuth';
import { AppLayout } from './layout/AppLayout';
import LoginPage from './pages/LoginPage';
import JobDetailPage from './pages/JobDetailPage';
import JobsPage from './pages/JobsPage';
import OnboardingPage from './pages/OnboardingPage';
import { PlaceholderPage } from './pages/PlaceholderPage';
import ProfilePage from './pages/ProfilePage';
import RecommendationsPage from './pages/RecommendationsPage';
import SkillGapPage from './pages/SkillGapPage';
import TrackerPage from './pages/TrackerPage';
import SettingsPage from './pages/SettingsPage';
import { SCREENS } from './screens';

/** Screens that are built; the others show a placeholder until their milestone. */
const PAGES: Record<string, ComponentType> = {
  onboarding: OnboardingPage,
  profil: ProfilePage,
  joburi: JobsPage,
  'joburi/:id': JobDetailPage,
  recomandari: RecommendationsPage,
  'skill-gap': SkillGapPage,
  tracker: TrackerPage,
  setari: SettingsPage,
};

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route index element={<Navigate to="/onboarding" replace />} />
          {SCREENS.map((s) => {
            const Page = PAGES[s.path];
            return (
              <Route
                key={s.path}
                path={s.path}
                element={Page ? <Page /> : <PlaceholderPage screen={s} />}
              />
            );
          })}
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
