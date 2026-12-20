import { NavLink, Outlet } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/auth/AuthContext';
import { HealthIndicator } from '@/components/HealthIndicator';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { SCREENS } from '@/screens';

export function AppLayout() {
  const { getMe, logout, tokens } = useAuth();
  const me = useQuery({ queryKey: ['me', tokens?.accessToken], queryFn: getMe, retry: false });

  return (
    <div className="flex min-h-screen">
      <aside className="flex w-60 shrink-0 flex-col border-r border-border bg-muted/40 p-4">
        <div className="mb-6 px-2">
          <div className="text-xl font-bold">JobMatch</div>
          <div className="text-xs text-muted-foreground">Joburi potrivite CV-ului tău</div>
        </div>
        <nav aria-label="Navigare principală" className="flex flex-col gap-1">
          {SCREENS.filter((s) => !s.path.includes(':')).map((s) => (
            <NavLink
              key={s.path}
              to={s.href}
              end={s.path === 'joburi'}
              className={({ isActive }) =>
                cn(
                  'rounded-md px-2 py-1.5 text-sm hover:bg-muted',
                  isActive && 'bg-primary text-primary-foreground hover:bg-primary/90',
                )
              }
            >
              {s.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-3 px-2 pt-6">
          <HealthIndicator />
          {me.data && <div className="truncate text-xs">{me.data.email}</div>}
          <Button variant="outline" size="sm" onClick={logout}>
            Deconectare
          </Button>
        </div>
      </aside>
      <main className="flex-1 p-8">
        <Outlet />
      </main>
    </div>
  );
}
