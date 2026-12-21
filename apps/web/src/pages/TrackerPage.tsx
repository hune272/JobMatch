import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  APPLICATION_STATUSES,
  type Application,
  type ApplicationPatch,
  type ApplicationStatus,
} from '@jobmatch/shared';
import { ScoreBadge } from '@/components/ScoreBadge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { APPLICATION_STATUS_LABELS, useAdviceApi } from '@/lib/advice';
import { cn } from '@/lib/utils';

const dateText = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString('ro-RO', { day: 'numeric', month: 'short' }) : '';
const dateInput = (iso?: string) => (iso ? iso.slice(0, 10) : '');

function TrackerCard({
  app,
  onPatch,
  onDelete,
}: {
  app: Application;
  onPatch: (patch: ApplicationPatch) => void;
  onDelete: () => void;
}) {
  const [notes, setNotes] = useState(app.notes);
  return (
    <article
      draggable
      onDragStart={(e) => e.dataTransfer.setData('text/plain', app.id)}
      className="cursor-grab rounded-md border border-border bg-background p-3 text-sm shadow-sm"
      data-testid="tracker-card"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {app.job ? (
            <Link to={`/joburi/${app.jobId}`} className="font-medium hover:underline">
              {app.job.title}
            </Link>
          ) : (
            <span className="font-medium text-muted-foreground">Job șters</span>
          )}
          <p className="text-xs text-muted-foreground">{app.job?.company}</p>
        </div>
        {app.job?.match && <ScoreBadge score={app.job.match.score} capped={app.job.match.capped} />}
      </div>
      <Select
        aria-label="Stare"
        className="mt-2 h-8 w-full"
        value={app.status}
        onChange={(e) => onPatch({ status: e.target.value as ApplicationStatus })}
      >
        {APPLICATION_STATUSES.map((s) => (
          <option key={s} value={s}>
            {APPLICATION_STATUS_LABELS[s]}
          </option>
        ))}
      </Select>
      <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
        <label className="flex flex-col gap-0.5">
          Aplicat pe
          <input
            type="date"
            className="rounded border border-border px-1 py-0.5"
            value={dateInput(app.appliedAt)}
            onChange={(e) => onPatch({ appliedAt: e.target.value || null })}
          />
        </label>
        <label className="flex flex-col gap-0.5">
          Pasul următor
          <input
            type="date"
            className="rounded border border-border px-1 py-0.5"
            value={dateInput(app.nextAt)}
            onChange={(e) => onPatch({ nextAt: e.target.value || null })}
          />
        </label>
      </div>
      <Textarea
        aria-label="Note"
        placeholder="Note (contact, întrebări de interviu…)"
        className="mt-2 min-h-12 text-xs"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        onBlur={() => notes !== app.notes && onPatch({ notes })}
      />
      <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
        <span
          title={app.history
            .map((h) => `${APPLICATION_STATUS_LABELS[h.status]} ${dateText(h.at)}`)
            .join(' → ')}
        >
          {app.history.length > 1
            ? `${app.history.length - 1} schimbări de stare`
            : `adăugat ${dateText(app.createdAt)}`}
        </span>
        <button
          className="underline hover:text-red-600"
          onClick={() => window.confirm('Scot jobul din tracker?') && onDelete()}
        >
          Scoate
        </button>
      </div>
    </article>
  );
}

export default function TrackerPage() {
  const api = useAdviceApi();
  const qc = useQueryClient();
  const apps = useQuery({ queryKey: ['applications'], queryFn: () => api.applications() });
  const [over, setOver] = useState<ApplicationStatus | null>(null);
  const patch = useMutation({
    mutationFn: ({ id, p }: { id: string; p: ApplicationPatch }) => api.updateApplication(id, p),
    onSuccess: (updated) =>
      qc.setQueryData<Application[]>(['applications'], (list) =>
        list?.map((a) => (a.id === updated.id ? updated : a)),
      ),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.deleteApplication(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['applications'] }),
  });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Tracker</h1>
        <p className="mt-1 text-muted-foreground">
          Joburile salvate și aplicările tale. Trage un card în altă coloană sau schimbă-i starea;
          fiecare schimbare rămâne în istoric.
        </p>
      </div>
      {apps.isLoading && <p className="text-sm text-muted-foreground">Se încarcă…</p>}
      {apps.isError && (
        <p role="alert" className="text-sm text-red-600">
          {(apps.error as Error).message}
        </p>
      )}
      {patch.isError && (
        <p role="alert" className="text-sm text-red-600">
          {(patch.error as Error).message}
        </p>
      )}
      {apps.data?.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Niciun job în tracker. Deschide un job și apasă „Salvează” sau „Am aplicat”.{' '}
          <Link to="/recomandari" className="underline">
            Vezi recomandările
          </Link>
        </p>
      )}
      {apps.data && apps.data.length > 0 && (
        // Phones: columns one under the other. Tablets and laptops: a row of fixed-width columns
        // that scrolls sideways (five columns never fit next to the menu). Wide screens: a grid.
        <div className="flex flex-col gap-3 sm:snap-x sm:flex-row sm:overflow-x-auto sm:pb-2 2xl:grid 2xl:grid-cols-5 2xl:overflow-visible">
          {APPLICATION_STATUSES.map((status) => {
            const cards = apps.data.filter((a) => a.status === status);
            return (
              <section
                key={status}
                aria-label={APPLICATION_STATUS_LABELS[status]}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOver(status);
                }}
                onDragLeave={() => setOver(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setOver(null);
                  const id = e.dataTransfer.getData('text/plain');
                  const app = apps.data.find((a) => a.id === id);
                  if (app && app.status !== status) patch.mutate({ id, p: { status } });
                }}
                className={cn(
                  'flex flex-col gap-2 rounded-lg bg-muted/50 p-2 sm:min-h-40 sm:w-72 sm:shrink-0 sm:snap-start 2xl:w-auto',
                  over === status && 'ring-2 ring-primary',
                )}
              >
                <h2 className="px-1 text-sm font-semibold">
                  {APPLICATION_STATUS_LABELS[status]}{' '}
                  <span className="font-normal text-muted-foreground">({cards.length})</span>
                </h2>
                {cards.map((a) => (
                  <TrackerCard
                    key={`${a.id}-${a.updatedAt}`}
                    app={a}
                    onPatch={(p) => patch.mutate({ id: a.id, p })}
                    onDelete={() => remove.mutate(a.id)}
                  />
                ))}
              </section>
            );
          })}
        </div>
      )}
      {apps.data && apps.data.length > 0 && (
        <Button
          variant="outline"
          className="self-start"
          onClick={() => qc.invalidateQueries({ queryKey: ['applications'] })}
        >
          Reîncarcă
        </Button>
      )}
    </div>
  );
}
