import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { SOURCE_META, type Job } from '@jobmatch/shared';
import { SourceLabel, locationText } from '@/components/JobCard';
import { ApplicationPanel } from '@/components/ApplicationPanel';
import { MatchPanel } from '@/components/MatchPanel';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useJobsApi } from '@/lib/jobs';
import { JOB_SENIORITY_LABELS, relativeDate, yearsText } from '@/lib/labels';

function SkillList({ title, skills }: { title: string; skills: string[] }) {
  if (!skills.length) return null;
  return (
    <div>
      <h3 className="mb-1 text-sm font-medium">{title}</h3>
      <ul className="flex flex-wrap gap-1.5">
        {skills.map((s) => (
          <li key={s} className="rounded bg-muted px-2 py-0.5 text-xs">
            {s}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Requirements({ job }: { job: Job }) {
  const r = job.requirements;
  if (!r) {
    return (
      <div className="flex flex-col gap-2 text-sm">
        <SkillList title="Tehnologii găsite în text" skills={job.skills} />
        <p className="text-muted-foreground">
          {job.enrichment === 'pending'
            ? 'Modelul local extrage cerințele (must / nice-to-have)…'
            : job.enrichment === 'failed'
              ? 'Extragerea cerințelor cu modelul local a eșuat; tehnologiile de mai sus sunt găsite după cuvinte cheie.'
              : 'Cerințele detaliate se extrag doar pentru joburile potrivite preferințelor tale; tehnologiile de mai sus sunt găsite după cuvinte cheie.'}
        </p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3 text-sm">
      <SkillList title="Obligatorii" skills={r.must} />
      <SkillList title="Nice to have" skills={r.nice} />
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {r.minYears !== undefined && (
          <>
            <dt className="text-muted-foreground">Experiență minimă</dt>
            <dd>{yearsText(r.minYears)}</dd>
          </>
        )}
        {r.seniority && (
          <>
            <dt className="text-muted-foreground">Nivel cerut</dt>
            <dd>{JOB_SENIORITY_LABELS[r.seniority]}</dd>
          </>
        )}
        {r.languages.length > 0 && (
          <>
            <dt className="text-muted-foreground">Limbi</dt>
            <dd>{r.languages.join(', ')}</dd>
          </>
        )}
      </dl>
    </div>
  );
}

export default function JobDetailPage() {
  const { id = '' } = useParams();
  const api = useJobsApi();
  const job = useQuery({
    queryKey: ['job', id],
    queryFn: () => api.get(id),
    // A manual import or a pending extraction fills in by itself.
    refetchInterval: (q) =>
      q.state.data?.importStatus === 'importing' || q.state.data?.enrichment === 'pending'
        ? 3000
        : false,
  });

  if (job.isLoading) return <p className="text-sm text-muted-foreground">Se încarcă…</p>;
  if (job.isError || !job.data) {
    return (
      <p role="alert" className="text-sm text-red-600">
        Jobul nu a fost găsit.{' '}
        <Link to="/joburi" className="underline">
          Înapoi la joburi
        </Link>
      </p>
    );
  }
  const j = job.data;
  const attribution = SOURCE_META[j.source].attribution;

  if (j.importStatus === 'importing') {
    return (
      <Card className="max-w-2xl">
        <CardContent className="pt-6 text-sm">
          Se importă jobul: modelul local citește textul (poate dura câteva minute pe CPU)…
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <div>
        <Link to="/joburi" className="text-sm text-muted-foreground hover:underline">
          ← Joburi
        </Link>
        <h1 className="mt-2 text-2xl font-bold">{j.title}</h1>
        <p className="mt-1 text-muted-foreground">
          {j.company} · {locationText(j)}
          {j.postedAt && <> · publicat {relativeDate(j.postedAt)}</>}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          {j.seniority && <Badge variant="outline">{JOB_SENIORITY_LABELS[j.seniority]}</Badge>}
          {j.expired && <Badge variant="outline">Expirat</Badge>}
          {j.salary && (
            <Badge variant="outline">
              {j.salary.text ??
                `${[j.salary.min, j.salary.max].filter(Boolean).join('–')} ${j.salary.currency ?? ''}${j.salary.period ? ` / ${j.salary.period}` : ''}`}
            </Badge>
          )}
          <span className="text-muted-foreground">
            Sursa: <SourceLabel source={j.source} url={j.url} />
          </span>
        </div>
        {j.importStatus === 'failed' && (
          <p role="alert" className="mt-2 text-sm text-red-600">
            Importul a eșuat: {j.importError}
          </p>
        )}
        {j.url && (
          <a
            href={j.url}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-block text-sm font-medium text-primary underline underline-offset-2"
          >
            Deschide pe site-ul original{attribution ? ` (${attribution.name})` : ''} ↗
          </a>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Aplicare</CardTitle>
        </CardHeader>
        <CardContent>
          <ApplicationPanel jobId={j.id} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Potrivire cu profilul tău</CardTitle>
        </CardHeader>
        <CardContent>
          <MatchPanel jobId={j.id} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Cerințe extrase</CardTitle>
        </CardHeader>
        <CardContent>
          <Requirements job={j} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Descriere</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="whitespace-pre-line text-sm leading-relaxed">
            {j.description || 'Fără descriere.'}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
