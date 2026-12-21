import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ALERT_FREQUENCIES, type AlertFrequency } from '@jobmatch/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { ALERT_LABELS, useAdviceApi } from '@/lib/advice';

/** Jobs page: saves the current filters under a name. */
export function SaveSearchForm({
  filters,
  onDone,
}: {
  filters: Record<string, string>;
  onDone: () => void;
}) {
  const api = useAdviceApi();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [alert, setAlert] = useState<AlertFrequency>('none');
  const save = useMutation({
    mutationFn: () => api.saveSearch({ name, filters, alertFrequency: alert }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['saved-searches'] });
      onDone();
    },
  });
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <label className="flex flex-col gap-1 text-sm">
        Nume
        <Input
          required
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="ex. Backend Cluj"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Alertă
        <Select value={alert} onChange={(e) => setAlert(e.target.value as AlertFrequency)}>
          {ALERT_FREQUENCIES.map((f) => (
            <option key={f} value={f}>
              {ALERT_LABELS[f]}
            </option>
          ))}
        </Select>
      </label>
      <Button type="submit" disabled={save.isPending}>
        Salvează căutarea
      </Button>
      {save.isError && (
        <p role="alert" className="w-full text-sm text-red-600">
          {(save.error as Error).message}
        </p>
      )}
    </form>
  );
}

/** Settings page: saved searches, how many new jobs each has, alert frequency. */
export function SavedSearchesSettings() {
  const api = useAdviceApi();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const list = useQuery({ queryKey: ['saved-searches'], queryFn: api.savedSearches });
  const refresh = () => qc.invalidateQueries({ queryKey: ['saved-searches'] });
  const alert = useMutation({
    mutationFn: ({ id, f }: { id: string; f: AlertFrequency }) => api.setAlert(id, f),
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: api.deleteSearch, onSuccess: refresh });

  if (list.isLoading) return <p className="text-sm text-muted-foreground">Se încarcă…</p>;
  if (!list.data?.length) {
    return (
      <p className="text-sm text-muted-foreground">
        Nicio căutare salvată. Pe pagina Joburi setează filtrele și apasă „Salvează căutarea”.
      </p>
    );
  }
  return (
    <ul className="flex flex-col divide-y divide-border">
      {list.data.map((s) => (
        <li key={s.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
          <div className="min-w-0 flex-1">
            <p className="font-medium">
              {s.name}{' '}
              {s.newCount > 0 && (
                <span className="rounded bg-emerald-100 px-1.5 text-xs text-emerald-800">
                  {s.newCount} noi
                </span>
              )}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {Object.entries(s.filters)
                .map(([k, v]) => `${k}: ${v}`)
                .join(' · ') || 'toate joburile'}
            </p>
          </div>
          <Select
            aria-label={`Alertă ${s.name}`}
            value={s.alertFrequency}
            onChange={(e) => alert.mutate({ id: s.id, f: e.target.value as AlertFrequency })}
          >
            {ALERT_FREQUENCIES.map((f) => (
              <option key={f} value={f}>
                {ALERT_LABELS[f]}
              </option>
            ))}
          </Select>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              await api.seen(s.id);
              void refresh();
              navigate(`/joburi?${new URLSearchParams(s.filters)}`);
            }}
          >
            Deschide
          </Button>
          <Button variant="ghost" size="sm" onClick={() => remove.mutate(s.id)}>
            Șterge
          </Button>
        </li>
      ))}
    </ul>
  );
}
