import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useJobsApi } from '@/lib/jobs';
import { JobCard } from './JobCard';

/** Search by meaning (bge-m3 + Vector Search): a free text, or "like my profile". */
export function SemanticSearch() {
  const api = useJobsApi();
  const [query, setQuery] = useState('');
  const search = useMutation({ mutationFn: (q?: string) => api.semantic(q ? { query: q } : {}) });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (query.trim().length >= 2) search.mutate(query.trim());
  }

  return (
    <div className="flex flex-col gap-3">
      <form
        onSubmit={submit}
        className="flex flex-wrap items-end gap-2"
        aria-label="Căutare semantică"
      >
        <div className="flex min-w-64 flex-1 flex-col gap-1">
          <Label htmlFor="semantic-q">Descrie jobul căutat</Label>
          <Input
            id="semantic-q"
            value={query}
            placeholder="ex. aplicații web cu React pentru clienți din retail"
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <Button type="submit" disabled={search.isPending || query.trim().length < 2}>
          Caută după sens
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={search.isPending}
          onClick={() => search.mutate(undefined)}
        >
          Joburi apropiate de profilul meu
        </Button>
      </form>
      {search.isPending && <p className="text-sm text-muted-foreground">Se caută…</p>}
      {search.isError && (
        <p role="alert" className="text-sm text-red-600">
          {(search.error as Error).message}
        </p>
      )}
      {search.data && search.data.items.length === 0 && (
        <p className="text-sm text-muted-foreground">Niciun job cu embedding încă.</p>
      )}
      {search.data?.items.map((job) => (
        <div key={job.id} className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">
            Similaritate {Math.round(job.similarity * 100)}%
          </span>
          <JobCard job={job} />
        </div>
      ))}
    </div>
  );
}
