import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { RECOMMENDATION_RULES, type RecommendationJob } from '@jobmatch/shared';
import { JobCard } from '@/components/JobCard';
import { ScoreBadge } from '@/components/ScoreBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAdviceApi } from '@/lib/advice';
import { useJobsApi } from '@/lib/jobs';

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

function JobList({ jobs, almost }: { jobs: RecommendationJob[]; almost?: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      {jobs.map((job) => (
        <div key={job.id}>
          <JobCard job={job} />
          {almost && job.toLearn.length > 0 && (
            <p className="mt-1 text-sm">
              De învățat:{' '}
              {job.toLearn.map((s, i) => (
                <span key={s}>
                  {i > 0 && ', '}
                  <Link
                    to={`/skill-gap?skill=${encodeURIComponent(s)}`}
                    className="font-medium text-primary underline underline-offset-2"
                  >
                    {s}
                  </Link>
                </span>
              ))}
            </p>
          )}
          {!almost && job.missingNice.length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">
              Nice-to-have lipsă: {job.missingNice.join(', ')}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

export default function RecommendationsPage() {
  const api = useAdviceApi();
  const jobsApi = useJobsApi();
  const qc = useQueryClient();
  const recs = useQuery({ queryKey: ['recommendations'], queryFn: api.recommendations });
  const follow = useMutation({
    mutationFn: (name: string) => jobsApi.follow({ name }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['recommendations'] }),
  });
  const r = RECOMMENDATION_RULES;

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Recomandări</h1>
        <p className="mt-1 text-muted-foreground">
          Din scorurile joburilor active: unde merită să aplici acum, ce joburi sunt aproape și ce
          companii să urmărești.
        </p>
      </div>
      {recs.isLoading && <Empty>Se încarcă…</Empty>}
      {recs.isError && (
        <p role="alert" className="text-sm text-red-600">
          Nu am putut încărca recomandările: {(recs.error as Error).message}
        </p>
      )}
      {recs.data && (
        <>
          {recs.data.scored === 0 && (
            <Card>
              <CardContent className="pt-6 text-sm">
                Nu există încă scoruri. Încarcă și confirmă CV-ul, apoi așteaptă calculul scorurilor
                (pagina Joburi).
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader>
              <CardTitle>Aplică acum ({recs.data.applyNow.length})</CardTitle>
              <CardDescription>
                Scor de cel puțin {r.applyNow.minScore}, publicate în ultimele{' '}
                {r.applyNow.maxAgeDays} de zile, fără cerințe obligatorii lipsă și cu cel mult{' '}
                {r.applyNow.maxMissingNice} nice-to-have lipsă.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {recs.data.applyNow.length ? (
                <JobList jobs={recs.data.applyNow} />
              ) : (
                <Empty>Niciun job nu trece acum toate condițiile; vezi „Aproape”.</Empty>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Aproape ({recs.data.almost.length})</CardTitle>
              <CardDescription>
                Joburi din zona ta unde îți lipsesc 1–{r.almost.maxMissing} cerințe obligatorii.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {recs.data.almost.length ? (
                <JobList jobs={recs.data.almost} almost />
              ) : (
                <Empty>Niciun job aproape de profilul tău deocamdată.</Empty>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Companii de urmărit</CardTitle>
              <CardDescription>
                Cel puțin {r.companies.minJobs} joburi cu scor de peste {r.companies.minScore}, la
                companii pe care nu le urmărești încă.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {recs.data.companies.length ? (
                <ul className="flex flex-col divide-y divide-border">
                  {recs.data.companies.map((c) => (
                    <li key={c.companyKey} className="flex flex-wrap items-center gap-3 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">
                          {c.company}{' '}
                          <span className="text-sm font-normal text-muted-foreground">
                            · {c.jobs} joburi potrivite
                          </span>
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {c.topJobs.map((j, i) => (
                            <span key={j.id}>
                              {i > 0 && ' · '}
                              <Link to={`/joburi/${j.id}`} className="hover:underline">
                                {j.title}
                              </Link>{' '}
                              ({j.score})
                            </span>
                          ))}
                        </p>
                      </div>
                      <ScoreBadge score={c.bestScore} />
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={follow.isPending}
                        onClick={() => follow.mutate(c.company)}
                      >
                        Urmărește
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>Nicio companie nouă de urmărit.</Empty>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
