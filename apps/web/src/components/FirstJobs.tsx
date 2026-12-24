import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CompaniesSettings } from '@/components/CompaniesSettings';
import { Button } from '@/components/ui/button';
import type { JobsApi } from '@/lib/jobs';
import { relativeDate } from '@/lib/labels';

/**
 * Onboarding, last step: follow a few companies (their careers pages are the best source for
 * Cluj), collect jobs now instead of waiting for the 6-hour schedule, then see them scored.
 */
export function FirstJobs({ api, profileConfirmed }: { api: JobsApi; profileConfirmed: boolean }) {
  const qc = useQueryClient();
  const sources = useQuery({
    queryKey: ['sources'],
    queryFn: api.sources,
    refetchInterval: 10_000,
  });
  const scored = useQuery({
    queryKey: ['jobs', 'scored-count'],
    queryFn: () => api.list({ sort: 'score', pageSize: 1 }),
    refetchInterval: 10_000,
    enabled: profileConfirmed,
  });
  const runAll = useMutation({
    mutationFn: () => api.runSource('all'),
    onSuccess: () => setTimeout(() => qc.invalidateQueries({ queryKey: ['sources'] }), 2000),
  });

  // The last collection: runs that started within 10 minutes of the newest one, skipped ones aside.
  const runs = (sources.data ?? [])
    .map((s) => s.lastRun)
    .filter((r) => r !== undefined && r.status !== 'skipped');
  const newest = Math.max(0, ...runs.map((r) => Date.parse(r!.startedAt)));
  const batch = runs.filter((r) => newest - Date.parse(r!.startedAt) < 10 * 60_000);
  const lastRun = batch.length
    ? {
        startedAt: new Date(newest).toISOString(),
        fetched: batch.reduce((n, r) => n + r!.fetched, 0),
        inserted: batch.reduce((n, r) => n + r!.inserted, 0),
      }
    : undefined;
  const running = sources.data?.some((s) => s.lastRun?.status === 'running');
  const total = scored.data?.total ?? 0;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">Companii urmărite (opțional, recomandat pentru Cluj)</p>
        <p className="text-sm text-muted-foreground">
          Scrie numele firmei sau linkul paginii de cariere; aplicația găsește singură ATS-ul
          (Greenhouse, Lever, Ashby, SmartRecruiters, Recruitee).
        </p>
        <CompaniesSettings api={api} />
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">Adună joburile</p>
        <p className="text-sm text-muted-foreground">
          Sursele rulează oricum la 6 ore; prima dată le pornești de aici. Joburile noi primesc scor
          imediat; cerințele detaliate (cu modelul local) vin pe rând, în fundal.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={runAll.isPending || running} onClick={() => runAll.mutate()}>
            {running
              ? 'Se adună joburile…'
              : runAll.isSuccess
                ? 'Pornită – mai rulează o dată'
                : 'Adună joburile acum'}
          </Button>
          {lastRun && (
            <span className="text-sm text-muted-foreground" aria-live="polite">
              Ultima rulare {relativeDate(lastRun.startedAt)}: {lastRun.fetched} citite,{' '}
              {lastRun.inserted} noi (din {batch.length} {batch.length === 1 ? 'sursă' : 'surse'})
            </span>
          )}
        </div>
        {runAll.isError && (
          <p role="alert" className="text-sm text-red-600">
            {(runAll.error as Error).message}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-md bg-muted/50 p-3 text-sm">
        {!profileConfirmed ? (
          <span>Confirmă profilul (pasul 1) ca joburile să primească scor.</span>
        ) : total > 0 ? (
          <>
            <span>
              <b>{total}</b> {total === 1 ? 'job are' : 'joburi au'} scor pentru profilul tău.
            </span>
            <Link to="/joburi?sort=score" className="font-medium underline">
              Vezi joburile după scor →
            </Link>
            <Link to="/recomandari" className="font-medium underline">
              Recomandări →
            </Link>
          </>
        ) : (
          <span>
            Încă niciun job cu scor. Pornește colectarea mai sus sau importă un job din Joburi.
          </span>
        )}
      </div>
    </div>
  );
}
