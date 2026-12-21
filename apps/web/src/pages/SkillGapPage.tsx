import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { LEARNING_STATUSES, type LearningStatus, type SkillGap } from '@jobmatch/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { LEARNING_STATUS_LABELS, useAdviceApi } from '@/lib/advice';

export function LearningPlanView({ skill }: { skill: string }) {
  const api = useAdviceApi();
  const qc = useQueryClient();
  const [refresh, setRefresh] = useState(false);
  const plan = useQuery({
    queryKey: ['plan', skill, refresh],
    queryFn: () => api.plan(skill, refresh),
    refetchInterval: (q) => (q.state.data?.planStatus === 'pending' ? 4000 : false),
  });
  const add = useMutation({
    mutationFn: () => api.addToProfile(skill),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['plan', skill] });
      void qc.invalidateQueries({ queryKey: ['profile'] });
    },
  });

  if (plan.isLoading) return <p className="text-sm text-muted-foreground">Se încarcă planul…</p>;
  if (plan.isError || !plan.data) {
    return (
      <p role="alert" className="text-sm text-red-600">
        {(plan.error as Error)?.message ?? 'Planul nu a putut fi încărcat.'}
      </p>
    );
  }
  const p = plan.data;
  return (
    <div className="flex flex-col gap-3 text-sm" aria-label={`Plan pentru ${skill}`}>
      <div>
        <h4 className="font-medium">Documentație oficială</h4>
        {p.resources.length ? (
          <ul className="mt-1 list-disc pl-5">
            {p.resources.map((r) => (
              <li key={r.url}>
                <a href={r.url} target="_blank" rel="noreferrer" className="text-primary underline">
                  {r.title}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">
            Nu am un link verificat pentru {skill}: caută documentația oficială a proiectului.
          </p>
        )}
      </div>
      {p.planStatus === 'pending' && (
        <p className="text-muted-foreground">
          Modelul local scrie pașii și ideea de proiect (pe CPU poate dura 1–2 minute)…
        </p>
      )}
      {p.planStatus === 'failed' && (
        <p role="alert" className="text-red-600">
          Planul nu a putut fi generat.{' '}
          <button className="underline" onClick={() => setRefresh(true)}>
            Încearcă din nou
          </button>
        </p>
      )}
      {p.steps && (
        <div>
          <h4 className="font-medium">Pași</h4>
          <ol className="mt-1 list-decimal pl-5">
            {p.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </div>
      )}
      {p.project && (
        <div>
          <h4 className="font-medium">Idee de proiect: {p.project.title}</h4>
          <p className="mt-1">{p.project.description}</p>
          {p.project.buildsOn.length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">
              Pornește de la: {p.project.buildsOn.join(', ')}
            </p>
          )}
          {p.planSource === 'template' && (
            <p className="mt-1 text-xs text-muted-foreground">
              Text generic (răspunsul modelului nu a trecut verificările).
            </p>
          )}
        </div>
      )}
      {p.status === 'learned' && !p.inProfile && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            disabled={add.isPending}
            onClick={() => {
              if (
                window.confirm(
                  `Adaug ${skill} în profilul tău? Scorurile se recalculează. Îl poți șterge din Profil.`,
                )
              ) {
                add.mutate();
              }
            }}
          >
            Adaugă în profil
          </Button>
          {add.isError && (
            <span role="alert" className="text-red-600">
              {(add.error as Error).message}
            </span>
          )}
        </div>
      )}
      {p.inProfile && <p className="text-emerald-700">{skill} e în profilul tău.</p>}
    </div>
  );
}

function GapRow({ gap, open, onToggle }: { gap: SkillGap; open: boolean; onToggle: () => void }) {
  const api = useAdviceApi();
  const qc = useQueryClient();
  const setStatus = useMutation({
    mutationFn: (status: LearningStatus) => api.setLearning(gap.skill, status),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['skill-gaps'] });
      void qc.invalidateQueries({ queryKey: ['plan', gap.skill] });
    },
  });
  return (
    <li className="py-3" data-testid="gap-row">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-medium">{gap.skill}</p>
          <p className="text-sm text-muted-foreground">
            apare în {gap.jobs} {gap.jobs === 1 ? 'job relevant' : 'joburi relevante'}
            {gap.unlocks > 0 &&
              ` · deblochează ${gap.unlocks} ${gap.unlocks === 1 ? 'job' : 'joburi'} (singura cerință lipsă)`}
          </p>
          <p className="text-xs text-muted-foreground">
            {gap.sampleJobs.map((j, i) => (
              <span key={j.id}>
                {i > 0 && ' · '}
                <Link to={`/joburi/${j.id}`} className="hover:underline">
                  {j.title} ({j.company}, {j.score})
                </Link>
              </span>
            ))}
          </p>
        </div>
        <Select
          aria-label={`Status ${gap.skill}`}
          value={gap.status ?? ''}
          onChange={(e) => setStatus.mutate(e.target.value as LearningStatus)}
        >
          <option value="" disabled>
            Marchează…
          </option>
          {LEARNING_STATUSES.map((s) => (
            <option key={s} value={s}>
              {LEARNING_STATUS_LABELS[s]}
            </option>
          ))}
        </Select>
        <Button variant="outline" size="sm" onClick={onToggle} aria-expanded={open}>
          {open ? 'Ascunde planul' : 'Plan de învățare'}
        </Button>
      </div>
      {open && (
        <div className="mt-3 rounded-md border border-border p-3">
          <LearningPlanView skill={gap.skill} />
        </div>
      )}
    </li>
  );
}

export default function SkillGapPage() {
  const api = useAdviceApi();
  const [params, setParams] = useSearchParams();
  const gaps = useQuery({ queryKey: ['skill-gaps'], queryFn: api.skillGaps });
  const openSkill = params.get('skill');
  const [open, setOpen] = useState<string | null>(openSkill);
  useEffect(() => setOpen(openSkill), [openSkill]);
  const toggle = (skill: string) => {
    const next = open === skill ? null : skill;
    setOpen(next);
    setParams(next ? { skill: next } : {}, { replace: true });
  };
  const listed = new Set(gaps.data?.items.map((g) => g.skill));
  const extraOpen = open && gaps.data && !listed.has(open) ? open : null;

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Skill gap</h1>
        <p className="mt-1 text-muted-foreground">
          Skillurile obligatorii care îți lipsesc în joburile din zona ta, ordonate după cât de bune
          sunt joburile pe care le deblochează.
        </p>
      </div>
      {gaps.isLoading && <p className="text-sm text-muted-foreground">Se încarcă…</p>}
      {gaps.isError && (
        <p role="alert" className="text-sm text-red-600">
          {(gaps.error as Error).message}
        </p>
      )}
      {gaps.data && (
        <Card>
          <CardHeader>
            <CardTitle>Ce să înveți</CardTitle>
            <CardDescription>
              Din {gaps.data.considered} joburi active apropiate de profilul tău.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {gaps.data.items.length ? (
              <ul className="flex flex-col divide-y divide-border">
                {gaps.data.items.map((g) => (
                  <GapRow
                    key={g.skill}
                    gap={g}
                    open={open === g.skill}
                    onToggle={() => toggle(g.skill)}
                  />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                Niciun skill obligatoriu lipsă în joburile din zona ta.
              </p>
            )}
          </CardContent>
        </Card>
      )}
      {extraOpen && (
        <Card>
          <CardHeader>
            <CardTitle>{extraOpen}</CardTitle>
          </CardHeader>
          <CardContent>
            <LearningPlanView skill={extraOpen} />
          </CardContent>
        </Card>
      )}
      {gaps.data && gaps.data.tracked.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Skillurile tale în lucru</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-wrap gap-2 text-sm">
              {gaps.data.tracked.map((t) => (
                <li key={t.skill}>
                  <button
                    className="rounded border border-border px-2 py-0.5 hover:bg-muted"
                    onClick={() => toggle(t.skill)}
                  >
                    {t.skill} · {LEARNING_STATUS_LABELS[t.status]}
                  </button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
