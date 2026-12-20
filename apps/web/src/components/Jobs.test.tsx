import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { JobSummary } from '@jobmatch/shared';
import { JobCard, locationText } from './JobCard';
import { JobFilters, readFilters } from './JobFilters';
import { JobImportForm } from './JobImportForm';
import { jobsSearch } from '@/lib/jobs';

const job: JobSummary = {
  id: 'j1',
  source: 'remotive',
  url: 'https://remotive.com/remote-jobs/software-development/junior-python-3001',
  company: 'Remote Example',
  title: 'Junior Python Developer',
  location: { raw: 'Europe', mode: 'remote' },
  seniority: 'junior',
  postedAt: new Date().toISOString(),
  skills: ['Python', 'Django'],
  expired: false,
};

describe('<JobCard>', () => {
  it('links to the detail page and credits Remotive with a link back', () => {
    render(
      <MemoryRouter>
        <JobCard job={job} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Junior Python Developer' })).toHaveAttribute(
      'href',
      '/joburi/j1',
    );
    expect(screen.getByRole('link', { name: 'via Remotive' })).toHaveAttribute('href', job.url);
    expect(screen.getByText('Python')).toBeInTheDocument();
    expect(screen.getByText('Junior')).toBeInTheDocument();
  });

  it('formats locations', () => {
    expect(locationText(job)).toBe('Europe · Remote');
    expect(
      locationText({
        location: {
          raw: 'Cluj-Napoca, Romania',
          city: 'Cluj-Napoca',
          country: 'Romania',
          mode: 'hybrid',
        },
      }),
    ).toBe('Cluj-Napoca, Romania · Hibrid');
    expect(locationText({ location: { raw: '', mode: 'unknown' } })).toBe('Locație nespecificată');
  });
});

describe('<JobFilters>', () => {
  it('applies only the filled filters', () => {
    const onApply = vi.fn();
    render(<JobFilters value={{ city: 'Cluj-Napoca' }} onApply={onApply} />);
    fireEvent.change(screen.getByLabelText('Tehnologii'), {
      target: { value: ' React, Node.js ' },
    });
    fireEvent.change(screen.getByLabelText('Nivel'), { target: { value: 'junior' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplică' }));
    expect(onApply).toHaveBeenCalledWith({
      city: 'Cluj-Napoca',
      skills: 'React, Node.js',
      seniority: 'junior',
    });
  });

  it('round-trips through the URL and the API query string', () => {
    const values = readFilters(new URLSearchParams('city=Cluj&skills=React&foo=bar&page=2'));
    expect(values).toEqual({ city: 'Cluj', skills: 'React' });
    expect(jobsSearch({ ...values, page: 2, q: '' })).toBe('city=Cluj&skills=React&page=2');
  });
});

describe('<JobImportForm>', () => {
  it('asks for the text when the link is LinkedIn', async () => {
    const onImport = vi.fn();
    render(<JobImportForm onImport={onImport} />);
    fireEvent.change(screen.getByLabelText('Link spre job'), {
      target: { value: 'https://www.linkedin.com/jobs/view/1' },
    });
    expect(screen.getByText(/nu permit accesul automat/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Importă' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/lipește textul/);
    expect(onImport).not.toHaveBeenCalled();
  });

  it('sends a link from another site', async () => {
    const onImport = vi.fn().mockResolvedValue(undefined);
    render(<JobImportForm onImport={onImport} />);
    fireEvent.change(screen.getByLabelText('Link spre job'), {
      target: { value: 'https://jobs.lever.co/acme/1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Importă' }));
    await waitFor(() =>
      expect(onImport).toHaveBeenCalledWith({ url: 'https://jobs.lever.co/acme/1' }),
    );
  });
});
