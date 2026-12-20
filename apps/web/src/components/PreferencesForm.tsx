import { useState, type FormEvent } from 'react';
import { SENIORITIES, WORK_MODES, type Preferences } from '@jobmatch/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SENIORITY_LABELS, WORK_MODE_LABELS } from '@/lib/labels';

const splitList = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

interface Props {
  value: Preferences;
  onSave: (next: Preferences) => Promise<unknown>;
  submitLabel?: string;
}

export function PreferencesForm({ value, onSave, submitLabel = 'Salvează preferințele' }: Props) {
  const [draft, setDraft] = useState(value);
  const [cities, setCities] = useState(value.cities.join(', '));
  const [languages, setLanguages] = useState(value.languages.join(', '));
  const [exclude, setExclude] = useState(value.excludeSkills.join(', '));
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setState('saving');
    try {
      await onSave({
        ...draft,
        cities: splitList(cities),
        languages: splitList(languages),
        excludeSkills: splitList(exclude),
      });
      setState('saved');
    } catch {
      setState('error');
    }
  }

  return (
    <form onSubmit={submit} className="flex max-w-xl flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Label htmlFor="pref-cities">Orașe (separate prin virgulă)</Label>
        <Input id="pref-cities" value={cities} onChange={(e) => setCities(e.target.value)} />
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Mod de lucru</legend>
        <div className="flex gap-4">
          {WORK_MODES.map((m) => (
            <label key={m} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={draft.workMode.includes(m)}
                onChange={() => setDraft({ ...draft, workMode: toggle(draft.workMode, m) })}
              />
              {WORK_MODE_LABELS[m]}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Nivel</legend>
        <div className="flex gap-4">
          {SENIORITIES.map((s) => (
            <label key={s} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={draft.seniority.includes(s)}
                onChange={() => setDraft({ ...draft, seniority: toggle(draft.seniority, s) })}
              />
              {SENIORITY_LABELS[s]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-col gap-2">
        <Label htmlFor="pref-salary">Salariu minim net (RON/lună, opțional)</Label>
        <Input
          id="pref-salary"
          type="number"
          min={0}
          value={draft.minSalary ?? ''}
          onChange={(e) =>
            setDraft({
              ...draft,
              minSalary:
                e.target.value === '' ? undefined : Math.max(0, Math.round(+e.target.value)),
            })
          }
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="pref-languages">Limbi în care poți lucra</Label>
        <Input
          id="pref-languages"
          value={languages}
          onChange={(e) => setLanguages(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="pref-exclude">Tehnologii de evitat</Label>
        <Input id="pref-exclude" value={exclude} onChange={(e) => setExclude(e.target.value)} />
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={draft.extendedMode}
          onChange={(e) => setDraft({ ...draft, extendedMode: e.target.checked })}
        />
        <span>
          <span className="font-medium">Mod extins</span>
          <span className="block text-muted-foreground">
            Adaugă și mid-level, alte orașe, remote din Europa și roluri înrudite, cu prag de scor
            mai mic.
          </span>
        </span>
      </label>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={state === 'saving'}>
          {state === 'saving' ? 'Se salvează…' : submitLabel}
        </Button>
        {state === 'saved' && <span className="text-sm text-emerald-700">Salvat.</span>}
        {state === 'error' && <span className="text-sm text-red-600">Nu s-a putut salva.</span>}
      </div>
    </form>
  );
}
