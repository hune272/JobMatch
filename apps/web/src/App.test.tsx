import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import App from './App';

function renderAt(path: string) {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

function mockFetch(routes: Record<string, unknown>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const path = new URL(url).pathname.replace(/^\/api\/v1/, '');
      const body = routes[path];
      return { ok: body !== undefined, status: body ? 200 : 401, json: async () => body ?? {} };
    }),
  );
}

const health = { status: 'ok', service: 'api', time: new Date().toISOString() };

beforeEach(() => {
  localStorage.clear();
  mockFetch({ '/health': health });
});
afterEach(() => vi.unstubAllGlobals());

it('renders the login page with the API status', async () => {
  renderAt('/login');
  expect(screen.getByLabelText('Email')).toBeInTheDocument();
  expect(screen.getByLabelText('Parolă')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Intră în cont' })).toBeInTheDocument();
  expect(await screen.findByText('API: ok')).toBeInTheDocument();
});

it('redirects a protected route to /login when not logged in', () => {
  renderAt('/joburi');
  expect(screen.getByRole('button', { name: 'Intră în cont' })).toBeInTheDocument();
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
});

it('shows the layout with the screens in the sidebar when logged in', async () => {
  localStorage.setItem(
    'jobmatch.auth',
    JSON.stringify({ accessToken: 'a', refreshToken: 'r', tokenType: 'Bearer', expiresIn: 900 }),
  );
  mockFetch({
    '/health': health,
    '/me': { id: '1', email: 'eu@jobmatch.local', createdAt: new Date().toISOString() },
    '/applications': [],
  });
  renderAt('/tracker');
  const nav = screen.getByRole('navigation', { name: 'Navigare principală' });
  // 8 screens; "Detaliu job" opens from the job list, so it has no sidebar link.
  expect(nav.querySelectorAll('a')).toHaveLength(7);
  expect(screen.getByRole('heading', { name: 'Tracker' })).toBeInTheDocument();
  expect(await screen.findByText('eu@jobmatch.local')).toBeInTheDocument();
});
