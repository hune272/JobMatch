import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { JobCard } from '@/components/JobCard';
import { JobFilters, readFilters, type JobFilterValues } from '@/components/JobFilters';
import { JobImportForm } from '@/components/JobImportForm';
import { SaveSearchForm } from '@/components/SavedSearches';
import { SemanticSearch } from '@/components/SemanticSearch';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useJobsApi } from '@/lib/jobs';

export default function JobsPage() {
  const api = useJobsApi();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [showImport, setShowImport] = useState(false);
  const [showSemantic, setShowSemantic] = useState(false);
  const [showSave, setShowSave] = useState(false);
  const recompute = useMutation({ mutationFn: () => api.recompute() });
  const filters = readFilters(params);
  const page = Math.max(1, Number(params.get('page') ?? 1) || 1);

  const jobs = useQuery({
    queryKey: ['jobs', filters, page],
    queryFn: () => api.list({ ...filters, page }),
    placeholderData: keepPreviousData,
  });

  const apply = (next: JobFilterValues) =>
    setParams(new URLSearchParams(next as Record<string, string>));
  const goTo = (p: number) => {
    const next = new URLSearchParams(params);
    next.set('page', String(p));
    setParams(next);
  };
  const pages = jobs.data ? Math.max(1, Math.ceil(jobs.data.total / jobs.data.pageSize)) : 1;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Joburi</h1>
          <p className="mt-1 text-muted-foreground">
            Joburi adunate din sursele publice și din companiile urmărite, cu scorul de potrivire
            față de profilul tău (0–100). Verde: skilluri cerute pe care le ai; roșu: îți lipsesc.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setShowSemantic((v) => !v)}>
            {showSemantic ? 'Închide căutarea semantică' : 'Căutare semantică'}
          </Button>
          <Button variant="outline" onClick={() => setShowSave((v) => !v)}>
            {showSave ? 'Închide' : 'Salvează căutarea'}
          </Button>
          <Button variant="outline" onClick={() => setShowImport((v) => !v)}>
            {showImport ? 'Închide importul' : 'Importă un job'}
          </Button>
          <Button
            variant="outline"
            disabled={recompute.isPending}
            onClick={() => recompute.mutate()}
            title="Se face singur după ce confirmi CV-ul sau schimbi preferințele"
          >
            {recompute.isSuccess ? 'Scorurile se recalculează…' : 'Recalculează scorurile'}
          </Button>
        </div>
      </div>

      {showSemantic && (
        <Card>
          <CardHeader>
            <CardTitle>Căutare semantică</CardTitle>
          </CardHeader>
          <CardContent>
            <SemanticSearch />
          </CardContent>
        </Card>
      )}

      {showSave && (
        <Card>
          <CardHeader>
            <CardTitle>Salvează căutarea</CardTitle>
          </CardHeader>
          <CardContent>
            <SaveSearchForm
              filters={Object.fromEntries(params.entries())}
              onDone={() => setShowSave(false)}
            />
          </CardContent>
        </Card>
      )}

      {showImport && (
        <Card>
          <CardHeader>
            <CardTitle>Importă un job</CardTitle>
          </CardHeader>
          <CardContent>
            <JobImportForm
              onImport={async (body) => {
                const job = await api.import(body);
                await qc.invalidateQueries({ queryKey: ['jobs'] });
                navigate(`/joburi/${job.id}`);
              }}
            />
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 md:grid-cols-[16rem_1fr]">
        <aside>
          <JobFilters key={params.toString()} value={filters} onApply={apply} />
        </aside>
        <section className="flex flex-col gap-3" aria-label="Lista de joburi">
          {jobs.isLoading && <p className="text-sm text-muted-foreground">Se încarcă…</p>}
          {jobs.isError && (
            <p role="alert" className="text-sm text-red-600">
              Nu am putut încărca joburile: {(jobs.error as Error).message}
            </p>
          )}
          {jobs.data && (
            <p className="text-sm text-muted-foreground">
              {jobs.data.total} {jobs.data.total === 1 ? 'job' : 'joburi'}
            </p>
          )}
          {jobs.data?.items.length === 0 && (
            <Card>
              <CardContent className="pt-6 text-sm">
                Niciun job pentru aceste filtre. Urmărește companii în Setări, rulează o sursă sau
                importă un job găsit de tine.
              </CardContent>
            </Card>
          )}
          {jobs.data?.items.map((job) => (
            <JobCard key={job.id} job={job} />
          ))}
          {pages > 1 && (
            <nav className="flex items-center gap-3 text-sm" aria-label="Pagini">
              <Button variant="outline" disabled={page <= 1} onClick={() => goTo(page - 1)}>
                Înapoi
              </Button>
              <span>
                Pagina {page} din {pages}
              </span>
              <Button variant="outline" disabled={page >= pages} onClick={() => goTo(page + 1)}>
                Înainte
              </Button>
            </nav>
          )}
        </section>
      </div>
    </div>
  );
}
