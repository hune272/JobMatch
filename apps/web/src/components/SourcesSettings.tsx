import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { JobsApi } from '@/lib/jobs';
import { RUN_STATUS_LABELS, relativeDate } from '@/lib/labels';

/** Every source, whether it runs, its last run; "Rulează acum" queues a run. */
export function SourcesSettings({ api }: { api: JobsApi }) {
  const qc = useQueryClient();
  const sources = useQuery({
    queryKey: ['sources'],
    queryFn: api.sources,
    refetchInterval: 10_000,
  });
  const run = useMutation({
    mutationFn: api.runSource,
    onSuccess: () => setTimeout(() => qc.invalidateQueries({ queryKey: ['sources'] }), 1500),
  });

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">
        Toate sursele rulează automat la 6 ore. Răspunsurile rămân în cache 6 ore, deci o rulare
        manuală imediat după alta nu aduce joburi noi.
      </p>
      {sources.isLoading && <p className="text-sm text-muted-foreground">Se încarcă sursele…</p>}
      {sources.isError && (
        <p role="alert" className="text-sm text-red-600">
          Nu am putut încărca sursele: {(sources.error as Error).message}
        </p>
      )}
      {run.isError && (
        <p role="alert" className="text-sm text-red-600">
          Rularea nu a pornit: {(run.error as Error).message}
        </p>
      )}
      <ul className="divide-y divide-border">
        {sources.data?.map((s) => (
          <li key={s.name} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div>
              <p className="font-medium">
                {s.label}{' '}
                <span className="text-xs font-normal text-muted-foreground">
                  {s.kind === 'ats' ? `ATS · ${s.companies ?? 0} companii` : 'agregator'}
                </span>
              </p>
              <p className="text-xs text-muted-foreground">
                {s.lastRun
                  ? `Ultima rulare ${relativeDate(s.lastRun.startedAt)}: ${RUN_STATUS_LABELS[s.lastRun.status]}` +
                    ` · ${s.lastRun.fetched} citite, ${s.lastRun.inserted} noi, ${s.lastRun.expired} expirate`
                  : 'Încă nu a rulat'}
              </p>
              {s.lastRun?.errors.length ? (
                <p className="text-xs text-amber-700">{s.lastRun.errors.slice(0, 2).join(' · ')}</p>
              ) : !s.enabled && s.disabledReason ? (
                <p className="text-xs text-amber-700">{s.disabledReason}</p>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              {!s.enabled && (
                <Badge variant="outline" title={s.disabledReason}>
                  Oprită
                </Badge>
              )}
              <Button
                variant="outline"
                disabled={!s.enabled || run.isPending}
                onClick={() => run.mutate(s.name)}
              >
                Rulează acum
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
