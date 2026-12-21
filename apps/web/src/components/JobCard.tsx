import { Link } from 'react-router-dom';
import { SOURCE_META, type JobSummary } from '@jobmatch/shared';
import { Badge } from '@/components/ui/badge';
import { JOB_SENIORITY_LABELS, JOB_WORK_MODE_LABELS, relativeDate } from '@/lib/labels';

/** Where the job comes from; sources that ask for it get their name and a link back. */
export function SourceLabel({ source, url }: { source: JobSummary['source']; url: string }) {
  const meta = SOURCE_META[source];
  if (meta.attribution && url) {
    return (
      <a href={url} target="_blank" rel="noreferrer" className="underline underline-offset-2">
        via {meta.attribution.name}
      </a>
    );
  }
  return <span>{meta.label}</span>;
}

export function locationText(job: Pick<JobSummary, 'location'>): string {
  const { city, country, mode, raw } = job.location;
  const place = [city, country].filter(Boolean).join(', ') || (/^remote$/i.test(raw) ? '' : raw);
  const modeLabel = mode !== 'unknown' ? JOB_WORK_MODE_LABELS[mode] : '';
  return [place, modeLabel].filter(Boolean).join(' · ') || raw || 'Locație nespecificată';
}

export function JobCard({ job }: { job: JobSummary }) {
  return (
    <article
      className="rounded-lg border border-border p-4 hover:bg-muted/40"
      data-testid="job-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link to={`/joburi/${job.id}`} className="font-semibold hover:underline">
            {job.title}
          </Link>
          <p className="text-sm text-muted-foreground">
            {job.company} · {locationText(job)}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {job.seniority && <Badge variant="outline">{JOB_SENIORITY_LABELS[job.seniority]}</Badge>}
          {job.expired && <Badge variant="outline">Expirat</Badge>}
          <span>{relativeDate(job.postedAt)}</span>
        </div>
      </div>
      {job.skills.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Skilluri">
          {job.skills.slice(0, 12).map((s) => (
            <li key={s} className="rounded bg-muted px-2 py-0.5 text-xs">
              {s}
            </li>
          ))}
          {job.skills.length > 12 && (
            <li className="px-1 text-xs text-muted-foreground">+{job.skills.length - 12}</li>
          )}
        </ul>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        Sursa: <SourceLabel source={job.source} url={job.url} />
      </p>
    </article>
  );
}
