import { useQuery } from '@tanstack/react-query';
import { BLOCKER_CAP, MATCH_PARTS, type Match, type MatchPart } from '@jobmatch/shared';
import { ApiError } from '@/lib/api';
import { useJobsApi } from '@/lib/jobs';
import { ScoreBadge } from './ScoreBadge';

const PART_LABELS: Record<MatchPart, string> = {
  must: 'Cerințe obligatorii',
  nice: 'Nice to have',
  semantic: 'Similaritate profil ↔ job',
  level: 'Nivel',
  location: 'Locație / remote',
  language: 'Limbi',
};

function Bar({ part, match }: { part: MatchPart; match: Match }) {
  const value = match.breakdown[part];
  const weight = match.weights[part];
  return (
    <div className="grid grid-cols-[11rem_1fr_6rem] items-center gap-3 text-sm">
      <span>{PART_LABELS[part]}</span>
      <div
        className="h-2 overflow-hidden rounded bg-muted"
        role="meter"
        aria-label={PART_LABELS[part]}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value * 100)}
      >
        <div className="h-full rounded bg-primary" style={{ width: `${value * 100}%` }} />
      </div>
      <span className="text-right tabular-nums text-muted-foreground">
        {Math.round(value * 100)}% × {Math.round(weight * 100)}
      </span>
    </div>
  );
}

function Chips({ title, items, tone }: { title: string; items: string[]; tone: string }) {
  if (!items.length) return null;
  return (
    <div>
      <h3 className="mb-1 text-sm font-medium">{title}</h3>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((s) => (
          <li key={s} className={`rounded px-2 py-0.5 text-xs ${tone}`}>
            {s}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Score, its breakdown, the skills behind it and the explanation (asked for on first open). */
export function MatchPanel({ jobId }: { jobId: string }) {
  const api = useJobsApi();
  const match = useQuery({
    queryKey: ['match', jobId],
    queryFn: () => api.match(jobId),
    retry: false,
    // Still computing (404), or the LLM is writing the explanation.
    refetchInterval: (q) =>
      (q.state.error instanceof ApiError && q.state.error.status === 404) ||
      q.state.data?.explanationStatus === 'pending'
        ? 4000
        : false,
  });

  if (match.isLoading) return <p className="text-sm text-muted-foreground">Se încarcă scorul…</p>;
  if (match.isError) {
    const computing = match.error instanceof ApiError && match.error.status === 404;
    return (
      <p className="text-sm text-muted-foreground">
        {computing
          ? 'Scorul se calculează (după ce ai confirmat un CV)…'
          : `Nu am putut încărca scorul: ${(match.error as Error).message}`}
      </p>
    );
  }
  const m = match.data!;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <ScoreBadge score={m.score} capped={m.capped} size="lg" />
        <span className="text-sm text-muted-foreground">
          din 100, față de profilul v{m.resumeVersion}
        </span>
      </div>
      {m.blockers.length > 0 && (
        <p
          role="alert"
          className="rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900"
        >
          {m.blockers.join('; ')}. {m.capped && `Scorul e limitat la ${BLOCKER_CAP}.`}
        </p>
      )}
      <div className="text-sm leading-relaxed" aria-live="polite">
        {m.explanationStatus === 'ready' && m.explanation}
        {m.explanationStatus === 'pending' && (
          <span className="text-muted-foreground">
            Modelul local scrie explicația (poate dura 1–3 minute pe CPU)…
          </span>
        )}
        {m.explanationStatus === 'failed' && (
          <span className="text-muted-foreground">Explicația nu a putut fi generată.</span>
        )}
      </div>
      <div className="flex flex-col gap-2">
        {MATCH_PARTS.map((p) => (
          <Bar key={p} part={p} match={m} />
        ))}
      </div>
      <Chips title="Ai (obligatorii)" items={m.matched} tone="bg-emerald-100 text-emerald-800" />
      <Chips
        title="Apropiate"
        items={m.partial.map((p) => `${p.skill} ← ${p.via}`)}
        tone="bg-amber-100 text-amber-800"
      />
      <Chips title="Îți lipsesc (obligatorii)" items={m.missing} tone="bg-red-100 text-red-800" />
      <Chips
        title="Ai (nice to have)"
        items={m.matchedNice}
        tone="bg-emerald-50 text-emerald-700"
      />
      <Chips title="Îți lipsesc (nice to have)" items={m.missingNice} tone="bg-muted" />
    </div>
  );
}
