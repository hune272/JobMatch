import { useState, type FormEvent } from 'react';
import { JOB_SENIORITIES, JOB_SOURCES, SOURCE_META, WORK_MODES } from '@jobmatch/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { JOB_SENIORITY_LABELS, WORK_MODE_LABELS } from '@/lib/labels';

/** Filter values as strings, the way they live in the page URL. */
export type JobFilterValues = Partial<
  Record<
    | 'q'
    | 'city'
    | 'remote'
    | 'seniority'
    | 'skills'
    | 'source'
    | 'company'
    | 'postedAfter'
    | 'includeExpired'
    | 'minScore'
    | 'minSalary'
    | 'sort',
    string
  >
>;

const FIELDS = [
  'q',
  'city',
  'remote',
  'seniority',
  'skills',
  'source',
  'company',
  'postedAfter',
  'includeExpired',
  'minScore',
  'minSalary',
  'sort',
] as const;

export function readFilters(params: URLSearchParams): JobFilterValues {
  const out: JobFilterValues = {};
  for (const f of FIELDS) {
    const v = params.get(f);
    if (v) out[f] = v;
  }
  return out;
}

interface Props {
  value: JobFilterValues;
  onApply: (next: JobFilterValues) => void;
}

export function JobFilters({ value, onApply }: Props) {
  const [draft, setDraft] = useState<JobFilterValues>(value);
  const set = (key: keyof JobFilterValues) => (v: string) => setDraft((d) => ({ ...d, [key]: v }));

  function submit(e: FormEvent) {
    e.preventDefault();
    const clean = Object.fromEntries(
      Object.entries(draft)
        .map(([k, v]) => [k, v?.trim()])
        .filter(([, v]) => v),
    ) as JobFilterValues;
    onApply(clean);
  }

  const field = (id: keyof JobFilterValues, label: string, placeholder?: string, type = 'text') => (
    <div className="flex flex-col gap-1">
      <Label htmlFor={`f-${id}`}>{label}</Label>
      <Input
        id={`f-${id}`}
        type={type}
        value={draft[id] ?? ''}
        placeholder={placeholder}
        onChange={(e) => set(id)(e.target.value)}
      />
    </div>
  );

  const select = (
    id: keyof JobFilterValues,
    label: string,
    options: ReadonlyArray<readonly [string, string]>,
    emptyLabel = 'Toate',
  ) => (
    <div className="flex flex-col gap-1">
      <Label htmlFor={`f-${id}`}>{label}</Label>
      <Select id={`f-${id}`} value={draft[id] ?? ''} onChange={(e) => set(id)(e.target.value)}>
        <option value="">{emptyLabel}</option>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </Select>
    </div>
  );

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" aria-label="Filtre joburi">
      {field('q', 'Caută', 'ex. backend node')}
      {field('city', 'Oraș', 'ex. Cluj-Napoca')}
      {select(
        'remote',
        'Mod de lucru',
        WORK_MODES.map((m) => [m, WORK_MODE_LABELS[m]] as const),
      )}
      {select(
        'seniority',
        'Nivel',
        JOB_SENIORITIES.map((s) => [s, JOB_SENIORITY_LABELS[s]] as const),
      )}
      {field('skills', 'Tehnologii', 'ex. React, Node.js')}
      {select(
        'source',
        'Sursă',
        JOB_SOURCES.map((s) => [s, SOURCE_META[s].label] as const),
      )}
      {field('company', 'Companie')}
      {field('postedAfter', 'Publicat după', undefined, 'date')}
      {field('minScore', 'Scor minim', 'ex. 60', 'number')}
      {field('minSalary', 'Salariu minim (doar cu salariu afișat)', 'ex. 5000', 'number')}
      {select(
        'sort',
        'Sortare',
        [
          ['score', 'Scor (cele mai potrivite)'],
          ['company', 'Companie'],
        ] as const,
        'Cele mai noi',
      )}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={draft.includeExpired === 'true'}
          onChange={(e) => set('includeExpired')(e.target.checked ? 'true' : '')}
        />
        Include joburile expirate
      </label>
      <div className="flex gap-2">
        <Button type="submit">Aplică</Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setDraft({});
            onApply({});
          }}
        >
          Resetează
        </Button>
      </div>
    </form>
  );
}
