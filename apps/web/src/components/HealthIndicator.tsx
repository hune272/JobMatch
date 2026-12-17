import { useQuery } from '@tanstack/react-query';
import { fetchHealth } from '@/lib/api';
import { cn } from '@/lib/utils';

/** Small dot + label showing whether the API answers GET /health. */
export function HealthIndicator() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['health'],
    queryFn: fetchHealth,
    retry: false,
    refetchInterval: 30_000,
  });
  const [color, label] = isLoading
    ? ['bg-amber-400', 'API: se verifică…']
    : isError || !data
      ? ['bg-red-500', 'API: offline']
      : ['bg-emerald-500', 'API: ok'];
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
      <span className={cn('size-2 rounded-full', color)} aria-hidden />
      {label}
    </div>
  );
}
