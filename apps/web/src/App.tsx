import { Navigate, Route, Routes } from 'react-router-dom';
import { RequireAuth } from './auth/RequireAuth';
import { AppLayout } from './layout/AppLayout';
import LoginPage from './pages/LoginPage';
import { PlaceholderPage } from './pages/PlaceholderPage';
import { SCREENS } from './screens';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route index element={<Navigate to="/onboarding" replace />} />
          {SCREENS.map((s) => (
            <Route key={s.path} path={s.path} element={<PlaceholderPage screen={s} />} />
          ))}
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
