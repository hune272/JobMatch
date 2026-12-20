import type { ResumeStatus } from '@jobmatch/shared';
import { Badge } from '@/components/ui/badge';
import { STATUS_LABELS } from '@/lib/labels';
import { cn } from '@/lib/utils';

const COLORS: Record<ResumeStatus, string> = {
  uploaded: 'bg-amber-100 text-amber-900',
  parsing: 'bg-amber-100 text-amber-900',
  parsed: 'bg-sky-100 text-sky-900',
  confirmed: 'bg-emerald-100 text-emerald-900',
  failed: 'bg-red-100 text-red-900',
};

export function ResumeStatusBadge({ status }: { status: ResumeStatus }) {
  return (
    <Badge className={cn('border-transparent', COLORS[status])}>{STATUS_LABELS[status]}</Badge>
  );
}
