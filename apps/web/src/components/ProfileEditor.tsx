import { useState, type FormEvent, type ReactNode } from 'react';
import {
  SKILL_CATEGORIES,
  SkillNormalizer,
  type Education,
  type Experience,
  type Language,
  type ParsedResume,
  type ParsedSkill,
  type Project,
  type SkillCategory,
  type SkillLevel,
} from '@jobmatch/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { CATEGORY_LABELS, LEVEL_LABELS, yearsText } from '@/lib/labels';

const normalizer = new SkillNormalizer();
const lines = (s: string) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
const commaList = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

function replaceAt<T>(list: T[], i: number, value: T): T[] {
  return list.map((x, j) => (j === i ? value : x));
}
const removeAt = <T,>(list: T[], i: number) => list.filter((_, j) => j !== i);

interface Props {
  value: ParsedResume;
  confirmed: boolean;
  onSave: (next: ParsedResume) => Promise<unknown>;
  onConfirm: (next: ParsedResume) => Promise<unknown>;
}

/** Editable view of the parsed CV. Nothing is sent until "Salvează" or "Confirmă profilul". */
export function ProfileEditor({ value, confirmed, onSave, onConfirm }: Props) {
  const [draft, setDraft] = useState<ParsedResume>(value);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<'save' | 'confirm' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const update = (patch: Partial<ParsedResume>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
  };

  async function run(kind: 'save' | 'confirm') {
    setBusy(kind);
    setError(null);
    try {
      const clean = { ...draft, skills: draft.skills.filter((s) => s.name.trim()) };
      await (kind === 'save' ? onSave(clean) : onConfirm(clean));
      setDirty(false);
    } catch (err) {
      setError((err as Error).message || 'A apărut o eroare.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <SkillsSection skills={draft.skills} onChange={(skills) => update({ skills })} />
      <ExperienceSection
        items={draft.experience}
        onChange={(experience) => update({ experience })}
      />
      <ProjectsSection items={draft.projects} onChange={(projects) => update({ projects })} />
      <EducationSection items={draft.education} onChange={(education) => update({ education })} />
      <LanguagesSection items={draft.languages} onChange={(languages) => update({ languages })} />
      <Section title="Roluri dorite">
        <Input
          aria-label="Roluri dorite"
          placeholder="ex. Junior Backend Developer, AI Engineer Intern"
          value={draft.targetRoles.join(', ')}
          onChange={(e) => update({ targetRoles: commaList(e.target.value) })}
        />
      </Section>

      <div className="sticky bottom-0 flex items-center gap-3 border-t border-border bg-background py-4">
        <Button variant="outline" disabled={!dirty || busy !== null} onClick={() => run('save')}>
          {busy === 'save' ? 'Se salvează…' : 'Salvează modificările'}
        </Button>
        <Button disabled={busy !== null || (confirmed && !dirty)} onClick={() => run('confirm')}>
          {busy === 'confirm'
            ? 'Se confirmă…'
            : confirmed && !dirty
              ? 'Profil confirmat'
              : 'Confirmă profilul'}
        </Button>
        {dirty && <span className="text-sm text-muted-foreground">Ai modificări nesalvate.</span>}
        {error && (
          <span role="alert" className="text-sm text-red-600">
            {error}
          </span>
        )}
      </div>
    </div>
  );
}

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>{title}</CardTitle>
        {action}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">{children}</CardContent>
    </Card>
  );
}

function SkillsSection({
  skills,
  onChange,
}: {
  skills: ParsedSkill[];
  onChange: (s: ParsedSkill[]) => void;
}) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<SkillCategory>('other');

  function add(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const m = normalizer.match(name, category);
    if (skills.some((s) => s.canonical.toLowerCase() === m.canonical.toLowerCase())) {
      setName('');
      return;
    }
    onChange([...skills, { name: name.trim(), ...m, evidence: '' }]);
    setName('');
  }

  function rename(i: number, newName: string) {
    const m = normalizer.match(newName, skills[i].category);
    onChange(replaceAt(skills, i, { ...skills[i], name: newName, ...(newName.trim() ? m : {}) }));
  }

  const groups = SKILL_CATEGORIES.map((c) => ({
    category: c,
    items: skills.map((s, i) => ({ s, i })).filter(({ s }) => s.category === c),
  })).filter((g) => g.items.length > 0);

  return (
    <Section title={`Skilluri (${skills.length})`}>
      {groups.length === 0 && <p className="text-sm text-muted-foreground">Niciun skill încă.</p>}
      {groups.map((g) => (
        <div key={g.category}>
          <h3 className="mb-2 text-sm font-semibold text-muted-foreground">
            {CATEGORY_LABELS[g.category]}
          </h3>
          <ul className="flex flex-col gap-2">
            {g.items.map(({ s, i }) => (
              <li key={i} className="flex flex-wrap items-center gap-2" data-testid="skill-row">
                <Input
                  aria-label={`Nume skill ${s.canonical}`}
                  className="w-48"
                  value={s.name}
                  onChange={(e) => rename(i, e.target.value)}
                />
                {s.canonical !== s.name && s.known && (
                  <span className="text-xs text-muted-foreground">→ {s.canonical}</span>
                )}
                {!s.known && (
                  <span
                    className="text-xs text-amber-700"
                    title="Nu e în taxonomie; e păstrat așa cum e."
                  >
                    necunoscut
                  </span>
                )}
                <Select
                  aria-label={`Nivel ${s.canonical}`}
                  value={s.level ?? ''}
                  onChange={(e) =>
                    onChange(
                      replaceAt(skills, i, {
                        ...s,
                        level: (e.target.value || undefined) as SkillLevel | undefined,
                      }),
                    )
                  }
                >
                  <option value="">Nivel?</option>
                  {(Object.keys(LEVEL_LABELS) as SkillLevel[]).map((l) => (
                    <option key={l} value={l}>
                      {LEVEL_LABELS[l]}
                    </option>
                  ))}
                </Select>
                {!!s.years && (
                  <span className="text-xs text-muted-foreground">{yearsText(s.years)}</span>
                )}
                <span
                  className="cursor-help rounded-full border border-border px-2 text-xs text-muted-foreground"
                  title={s.evidence ? `Din CV: „${s.evidence}”` : 'Adăugat manual'}
                >
                  {s.evidence ? 'dovadă' : 'manual'}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Șterge ${s.canonical}`}
                  onClick={() => onChange(removeAt(skills, i))}
                >
                  ✕
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <form
        onSubmit={add}
        className="mt-2 flex flex-wrap items-center gap-2 border-t border-border pt-4"
      >
        <Input
          aria-label="Skill nou"
          placeholder="Skill nou, ex. Docker"
          className="w-56"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Select
          aria-label="Categorie skill nou"
          value={category}
          onChange={(e) => setCategory(e.target.value as SkillCategory)}
        >
          {SKILL_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </option>
          ))}
        </Select>
        <Button type="submit" variant="outline" size="sm">
          Adaugă skill
        </Button>
      </form>
    </Section>
  );
}

function AddButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <Button variant="outline" size="sm" onClick={onClick}>
      {label}
    </Button>
  );
}

function ExperienceSection({
  items,
  onChange,
}: {
  items: Experience[];
  onChange: (x: Experience[]) => void;
}) {
  const set = (i: number, patch: Partial<Experience>) =>
    onChange(replaceAt(items, i, { ...items[i], ...patch }));
  return (
    <Section
      title="Experiență"
      action={
        <AddButton
          label="Adaugă"
          onClick={() => onChange([...items, { title: 'Rol nou', company: '', bullets: [] }])}
        />
      }
    >
      {items.length === 0 && <p className="text-sm text-muted-foreground">Nicio experiență.</p>}
      {items.map((x, i) => (
        <div key={i} className="grid grid-cols-2 gap-2 rounded-md border border-border p-3">
          <Input
            aria-label="Rol"
            value={x.title}
            onChange={(e) => set(i, { title: e.target.value })}
          />
          <Input
            aria-label="Companie"
            placeholder="Companie"
            value={x.company}
            onChange={(e) => set(i, { company: e.target.value })}
          />
          <Input
            aria-label="Început"
            placeholder="Început"
            value={x.start ?? ''}
            onChange={(e) => set(i, { start: e.target.value || undefined })}
          />
          <Input
            aria-label="Sfârșit"
            placeholder="Sfârșit"
            value={x.end ?? ''}
            onChange={(e) => set(i, { end: e.target.value || undefined })}
          />
          <Textarea
            aria-label="Realizări (una pe rând)"
            className="col-span-2"
            value={x.bullets.join('\n')}
            onChange={(e) => set(i, { bullets: lines(e.target.value) })}
          />
          <Button
            variant="ghost"
            size="sm"
            className="col-span-2 justify-self-end"
            onClick={() => onChange(removeAt(items, i))}
          >
            Șterge experiența
          </Button>
        </div>
      ))}
    </Section>
  );
}

function ProjectsSection({
  items,
  onChange,
}: {
  items: Project[];
  onChange: (x: Project[]) => void;
}) {
  const set = (i: number, patch: Partial<Project>) =>
    onChange(replaceAt(items, i, { ...items[i], ...patch }));
  return (
    <Section
      title="Proiecte"
      action={
        <AddButton
          label="Adaugă"
          onClick={() => onChange([...items, { name: 'Proiect nou', description: '', tech: [] }])}
        />
      }
    >
      {items.length === 0 && <p className="text-sm text-muted-foreground">Niciun proiect.</p>}
      {items.map((x, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-md border border-border p-3">
          <Input
            aria-label="Nume proiect"
            value={x.name}
            onChange={(e) => set(i, { name: e.target.value })}
          />
          <Textarea
            aria-label="Descriere"
            value={x.description}
            onChange={(e) => set(i, { description: e.target.value })}
          />
          <Input
            aria-label="Tehnologii (separate prin virgulă)"
            placeholder="Tehnologii, separate prin virgulă"
            value={x.tech.join(', ')}
            onChange={(e) => set(i, { tech: commaList(e.target.value) })}
          />
          <Button
            variant="ghost"
            size="sm"
            className="self-end"
            onClick={() => onChange(removeAt(items, i))}
          >
            Șterge proiectul
          </Button>
        </div>
      ))}
    </Section>
  );
}

function EducationSection({
  items,
  onChange,
}: {
  items: Education[];
  onChange: (x: Education[]) => void;
}) {
  const set = (i: number, patch: Partial<Education>) =>
    onChange(replaceAt(items, i, { ...items[i], ...patch }));
  return (
    <Section
      title="Educație"
      action={
        <AddButton
          label="Adaugă"
          onClick={() => onChange([...items, { institution: 'Instituție' }])}
        />
      }
    >
      {items.length === 0 && <p className="text-sm text-muted-foreground">Nimic adăugat.</p>}
      {items.map((x, i) => (
        <div key={i} className="grid grid-cols-2 gap-2 rounded-md border border-border p-3">
          <Input
            aria-label="Instituție"
            className="col-span-2"
            value={x.institution}
            onChange={(e) => set(i, { institution: e.target.value })}
          />
          <Input
            aria-label="Diplomă"
            placeholder="Diplomă"
            value={x.degree ?? ''}
            onChange={(e) => set(i, { degree: e.target.value || undefined })}
          />
          <Input
            aria-label="Domeniu"
            placeholder="Domeniu"
            value={x.field ?? ''}
            onChange={(e) => set(i, { field: e.target.value || undefined })}
          />
          <Input
            aria-label="Început studii"
            placeholder="Început"
            value={x.start ?? ''}
            onChange={(e) => set(i, { start: e.target.value || undefined })}
          />
          <Input
            aria-label="Sfârșit studii"
            placeholder="Sfârșit"
            value={x.end ?? ''}
            onChange={(e) => set(i, { end: e.target.value || undefined })}
          />
          <Button
            variant="ghost"
            size="sm"
            className="col-span-2 justify-self-end"
            onClick={() => onChange(removeAt(items, i))}
          >
            Șterge
          </Button>
        </div>
      ))}
    </Section>
  );
}

function LanguagesSection({
  items,
  onChange,
}: {
  items: Language[];
  onChange: (x: Language[]) => void;
}) {
  const set = (i: number, patch: Partial<Language>) =>
    onChange(replaceAt(items, i, { ...items[i], ...patch }));
  return (
    <Section
      title="Limbi"
      action={
        <AddButton
          label="Adaugă"
          onClick={() => onChange([...items, { name: 'Limbă', level: '' }])}
        />
      }
    >
      {items.length === 0 && <p className="text-sm text-muted-foreground">Nicio limbă.</p>}
      {items.map((x, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input
            aria-label="Limbă"
            className="w-48"
            value={x.name}
            onChange={(e) => set(i, { name: e.target.value })}
          />
          <Input
            aria-label="Nivel limbă"
            placeholder="Nivel (ex. B2)"
            className="w-40"
            value={x.level}
            onChange={(e) => set(i, { level: e.target.value })}
          />
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Șterge ${x.name}`}
            onClick={() => onChange(removeAt(items, i))}
          >
            ✕
          </Button>
        </div>
      ))}
    </Section>
  );
}
