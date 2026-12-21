import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type {
  Application,
  JobSummary,
  LearningPlan,
  RecommendationsResponse,
  SkillGapsResponse,
} from '@jobmatch/shared';
import RecommendationsPage from '@/pages/RecommendationsPage';
import SkillGapPage from '@/pages/SkillGapPage';
import TrackerPage from '@/pages/TrackerPage';
import { ApplicationPanel } from './ApplicationPanel';

const job = (id: string, title: string, score: number, missing: string[] = []): JobSummary => ({
  id,
  source: 'lever',
  url: 'https://jobs.lever.co/x/1',
  company: 'Acme',
  title,
  location: { raw: 'Cluj-Napoca', city: 'Cluj-Napoca', mode: 'hybrid' },
  skills: ['TypeScript', ...missing],
  expired: false,
  match: { score, matched: ['TypeScript'], missing, capped: false },
});

const recs: RecommendationsResponse = {
  applyNow: [{ ...job('j1', 'Junior Backend', 81), toLearn: [], missingNice: ['Redis'] }],
  almost: [{ ...job('j2', 'Fullstack', 67, ['Vue.js']), toLearn: ['Vue.js'], missingNice: [] }],
  companies: [
    {
      company: 'GitLab',
      companyKey: 'gitlab',
      jobs: 4,
      bestScore: 67,
      topJobs: [{ id: 'j2', title: 'Fullstack', score: 67 }],
    },
  ],
  scored: 10,
};

const gaps: SkillGapsResponse = {
  items: [
    {
      skill: 'Kubernetes',
      jobs: 5,
      unlocks: 2,
      weight: 2.9,
      sampleJobs: [{ id: 'j3', title: 'Infra', company: 'Endava', score: 61 }],
    },
  ],
  considered: 40,
  tracked: [],
};

const plan: LearningPlan = {
  skill: 'Kubernetes',
  status: 'learned',
  resources: [{ title: 'Kubernetes – tutoriale', url: 'https://kubernetes.io/docs/tutorials/' }],
  steps: ['Pasul unu din tutorial.', 'Pasul doi.', 'Pasul trei.'],
  project: { title: 'Chat pe Kubernetes', description: 'Rulezi Chat în k3d.', buildsOn: ['Chat'] },
  planStatus: 'ready',
  planSource: 'llm',
  inProfile: false,
};

const app = (over: Partial<Application> = {}): Application => ({
  id: 'a1',
  jobId: 'j1',
  job: job('j1', 'Junior Backend', 81),
  status: 'saved',
  notes: '',
  history: [{ status: 'saved', at: '2026-12-20T10:00:00Z' }],
  tailorStatus: 'none',
  createdAt: '2026-12-20T10:00:00Z',
  updatedAt: '2026-12-20T10:00:00Z',
  ...over,
});

const api = {
  recommendations: vi.fn(async () => recs),
  skillGaps: vi.fn(async () => gaps),
  plan: vi.fn(async () => plan),
  setLearning: vi.fn(async () => undefined),
  addToProfile: vi.fn(async () => undefined),
  applications: vi.fn(async (): Promise<Application[]> => [app()]),
  createApplication: vi.fn(async () => app({ status: 'applied' })),
  updateApplication: vi.fn(async (_id: string, p: Partial<Application>) => app(p)),
  deleteApplication: vi.fn(),
  tailor: vi.fn(async () =>
    app({
      tailorStatus: 'ready',
      tailorSource: 'llm',
      tailor: {
        skillsFirst: ['TypeScript'],
        highlights: [{ kind: 'project', name: 'Chat', skills: ['TypeScript'] }],
        tips: ['Pune TypeScript primul.'],
        doNotClaim: ['Kubernetes'],
      },
    }),
  ),
};

vi.mock('@/lib/advice', async (orig) => ({
  ...(await orig<typeof import('@/lib/advice')>()),
  useAdviceApi: () => api,
}));
vi.mock('@/lib/jobs', () => ({ useJobsApi: () => ({ follow: vi.fn() }) }));

function show(ui: React.ReactNode, path = '/') {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('M4 screens', () => {
  it('recommendations: three sections, what to learn links to the skill gap', async () => {
    show(<RecommendationsPage />);
    expect(await screen.findByText('Aplică acum (1)')).toBeInTheDocument();
    expect(screen.getByText('Nice-to-have lipsă: Redis')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Vue.js' })).toHaveAttribute(
      'href',
      '/skill-gap?skill=Vue.js',
    );
    expect(screen.getByText(/4 joburi potrivite/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Urmărește' })).toBeInTheDocument();
  });

  it('skill gap: ranked list, plan with official docs, add to profile after confirming', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    show(<SkillGapPage />, '/skill-gap?skill=Kubernetes');
    expect(
      await screen.findByText(/apare în 5 joburi relevante · deblochează 2 joburi/),
    ).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Kubernetes – tutoriale' })).toHaveAttribute(
      'href',
      'https://kubernetes.io/docs/tutorials/',
    );
    expect(screen.getByText('Idee de proiect: Chat pe Kubernetes')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Adaugă în profil' }));
    expect(confirm).toHaveBeenCalled();
    await waitFor(() => expect(api.addToProfile).toHaveBeenCalledWith('Kubernetes'));
  });

  it('tracker: a column per status; changing the status patches the card', async () => {
    show(<TrackerPage />);
    const saved = await screen.findByRole('region', { name: 'Salvat' });
    const card = within(saved).getByTestId('tracker-card');
    expect(card).toHaveTextContent('Junior Backend');
    fireEvent.change(within(card).getByLabelText('Stare'), { target: { value: 'interview' } });
    await waitFor(() =>
      expect(api.updateApplication).toHaveBeenCalledWith('a1', { status: 'interview' }),
    );
    expect(screen.getAllByRole('region')).toHaveLength(5);
  });

  it('job page: save or mark applied, then CV advice that lists what not to claim', async () => {
    api.applications.mockResolvedValueOnce([]);
    show(<ApplicationPanel jobId="j1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Am aplicat' }));
    await waitFor(() =>
      expect(api.createApplication).toHaveBeenCalledWith({ jobId: 'j1', status: 'applied' }),
    );
    expect(await screen.findByLabelText('Stare în tracker')).toHaveValue('applied');
    fireEvent.click(screen.getByRole('button', { name: 'Sugestii CV' }));
    expect(await screen.findByText('Pune TypeScript primul.')).toBeInTheDocument();
    expect(screen.getByText(/Nu trece în CV.*Kubernetes/)).toBeInTheDocument();
  });
});
