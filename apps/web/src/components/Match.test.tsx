import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { JobSummary, Match } from '@jobmatch/shared';
import { JobCard } from './JobCard';
import { MatchPanel } from './MatchPanel';

const match: Match = {
  jobId: 'j1',
  resumeVersion: 2,
  score: 58,
  breakdown: { must: 0.67, nice: 0.5, semantic: 0.6, level: 1, location: 1, language: 0.5 },
  weights: { must: 0.45, nice: 0.15, semantic: 0.2, level: 0.1, location: 0.05, language: 0.05 },
  matched: ['TypeScript', 'React'],
  partial: [{ skill: 'PostgreSQL', via: 'MySQL', similarity: 0.88 }],
  missing: ['GraphQL'],
  matchedNice: [],
  missingNice: ['Docker'],
  blockers: ['Cere limba germană'],
  capped: true,
  explanation: 'Ai TypeScript și React. Îți lipsește GraphQL.',
  explanationStatus: 'ready',
  computedAt: new Date().toISOString(),
};

vi.mock('@/lib/jobs', () => ({ useJobsApi: () => ({ match: async () => match }) }));

describe('match score in the UI', () => {
  it('shows the score on the card, required skills green / red first', () => {
    const job: JobSummary = {
      id: 'j1',
      source: 'lever',
      url: 'https://jobs.lever.co/x/1',
      company: 'Acme',
      title: 'Junior Frontend Developer',
      location: { raw: 'Cluj-Napoca', city: 'Cluj-Napoca', mode: 'hybrid' },
      skills: ['Docker', 'React', 'GraphQL', 'TypeScript'],
      expired: false,
      match: { score: 82, matched: ['TypeScript', 'React'], missing: ['GraphQL'], capped: false },
    };
    render(
      <MemoryRouter>
        <JobCard job={job} />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText('Scor 82 din 100')).toHaveTextContent('82');
    const chips = within(screen.getByRole('list', { name: 'Skilluri' })).getAllByRole('listitem');
    expect(chips.map((c) => [c.textContent, c.dataset.state])).toEqual([
      ['TypeScript', 'matched'],
      ['React', 'matched'],
      ['GraphQL', 'missing'],
      ['Docker', undefined],
    ]);
  });

  it('shows the breakdown, the blockers and the explanation on the detail page', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MatchPanel jobId="j1" />
      </QueryClientProvider>,
    );
    expect(await screen.findByLabelText('Scor 58 din 100, limitat')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Cere limba germană');
    expect(screen.getByText(/Îți lipsește GraphQL/)).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'Cerințe obligatorii' })).toHaveAttribute(
      'aria-valuenow',
      '67',
    );
    expect(screen.getByText('PostgreSQL ← MySQL')).toBeInTheDocument();
  });
});
