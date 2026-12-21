import { cn } from '@/lib/utils';

/** ≥ 70 green, 50–69 amber, below gray: the same colors as the matched / missing skills. */
export function scoreTone(score: number) {
  if (score >= 70) return 'bg-emerald-100 text-emerald-800 border-emerald-300';
  if (score >= 50) return 'bg-amber-100 text-amber-800 border-amber-300';
  return 'bg-muted text-muted-foreground border-border';
}

export function ScoreBadge({
  score,
  capped,
  size = 'sm',
}: {
  score: number;
  capped?: boolean;
  size?: 'sm' | 'lg';
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border font-semibold tabular-nums',
        size === 'lg' ? 'px-3 py-1 text-2xl' : 'px-2 py-0.5 text-sm',
        scoreTone(score),
      )}
      title={capped ? 'Scor limitat: lipsește o cerință blocantă' : 'Scor de potrivire (0–100)'}
      aria-label={`Scor ${score} din 100${capped ? ', limitat' : ''}`}
    >
      {score}
      {capped && <span aria-hidden>*</span>}
    </span>
  );
}
