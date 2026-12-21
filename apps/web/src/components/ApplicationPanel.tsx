import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { APPLICATION_STATUSES, type Application, type ApplicationStatus } from '@jobmatch/shared';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { APPLICATION_STATUS_LABELS, useAdviceApi } from '@/lib/advice';

function TailorView({ app }: { app: Application }) {
  const t = app.tailor;
  if (app.tailorStatus === 'pending') {
    return (
      <p className="text-sm text-muted-foreground">
        Modelul local pregătește sugestiile (pe CPU poate dura 1–2 minute)…
      </p>
    );
  }
  if (app.tailorStatus === 'failed') {
    return (
      <p role="alert" className="text-sm text-red-600">
        Sugestiile nu au putut fi generate.
      </p>
    );
  }
  if (!t) return null;
  return (
    <div className="flex flex-col gap-3 text-sm" aria-label="Sugestii de adaptare a CV-ului">
      {t.skillsFirst.length > 0 && (
        <div>
          <h4 className="font-medium">Pune primele în CV</h4>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {t.skillsFirst.map((s) => (
              <li key={s} className="rounded bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">
                {s}
              </li>
            ))}
          </ul>
        </div>
      )}
      {t.highlights.length > 0 && (
        <div>
          <h4 className="font-medium">Pune în evidență</h4>
          <ul className="mt-1 list-disc pl-5">
            {t.highlights.map((h) => (
              <li key={h.name}>
                {h.kind === 'project' ? 'Proiectul' : 'Experiența'} „{h.name}” – arată{' '}
                {h.skills.join(', ')}
              </li>
            ))}
          </ul>
        </div>
      )}
      {t.tips.length > 0 && (
        <div>
          <h4 className="font-medium">Sfaturi</h4>
          <ul className="mt-1 list-disc pl-5">
            {t.tips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </div>
      )}
      {t.doNotClaim.length > 0 && (
        <p className="text-red-700">
          Nu trece în CV (nu sunt în profilul tău): {t.doNotClaim.join(', ')}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Doar din ce e deja în profilul tău; nimic inventat.
        {app.tailorSource === 'template' &&
          ' Text generic: răspunsul modelului nu a trecut verificările.'}
      </p>
    </div>
  );
}

/** Job page: save / mark applied, the tracker status and CV advice for this job. */
export function ApplicationPanel({ jobId }: { jobId: string }) {
  const api = useAdviceApi();
  const qc = useQueryClient();
  const key = ['applications', 'job', jobId];
  const apps = useQuery({
    queryKey: key,
    queryFn: () => api.applications(jobId),
    refetchInterval: (q) => (q.state.data?.[0]?.tailorStatus === 'pending' ? 4000 : false),
  });
  const done = (app: Application) => {
    qc.setQueryData(key, [app]);
    void qc.invalidateQueries({ queryKey: ['applications'], exact: true });
  };
  const create = useMutation({
    mutationFn: (status: ApplicationStatus) => api.createApplication({ jobId, status }),
    onSuccess: done,
  });
  const update = useMutation({
    mutationFn: ({ id, status }: { id: string; status: ApplicationStatus }) =>
      api.updateApplication(id, { status }),
    onSuccess: done,
  });
  const tailor = useMutation({
    mutationFn: async () => {
      const app = apps.data?.[0] ?? (await api.createApplication({ jobId, status: 'saved' }));
      return api.tailor(app.id);
    },
    onSuccess: done,
  });
  const app = apps.data?.[0];
  const error = create.error ?? update.error ?? tailor.error;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {!app && (
          <>
            <Button
              variant="outline"
              disabled={create.isPending}
              onClick={() => create.mutate('saved')}
            >
              Salvează
            </Button>
            <Button disabled={create.isPending} onClick={() => create.mutate('applied')}>
              Am aplicat
            </Button>
          </>
        )}
        {app && (
          <>
            <span className="text-sm">În tracker:</span>
            <Select
              aria-label="Stare în tracker"
              value={app.status}
              onChange={(e) =>
                update.mutate({ id: app.id, status: e.target.value as ApplicationStatus })
              }
            >
              {APPLICATION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {APPLICATION_STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
            <Link to="/tracker" className="text-sm underline">
              Deschide trackerul
            </Link>
          </>
        )}
        <Button
          variant="outline"
          disabled={tailor.isPending || app?.tailorStatus === 'pending'}
          onClick={() => tailor.mutate()}
        >
          {app?.tailor ? 'Refă sugestiile CV' : 'Sugestii CV'}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {(error as Error).message}
        </p>
      )}
      {app && <TailorView app={app} />}
    </div>
  );
}
