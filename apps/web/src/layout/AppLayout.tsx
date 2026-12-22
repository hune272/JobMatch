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
    // Phones and small tablets: the menu is a bar on top (links scroll sideways); from md: a sidebar.
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="flex shrink-0 flex-col border-b border-border bg-muted/40 p-3 md:w-60 md:border-r md:border-b-0 md:p-4">
        <div className="mb-2 px-2 md:mb-6">
          <div className="text-xl font-bold">JobMatch</div>
          <div className="text-xs text-muted-foreground">Joburi potrivite CV-ului tău</div>
        </div>
        <nav
          aria-label="Navigare principală"
          className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 md:mx-0 md:flex-col md:overflow-visible md:px-0 md:pb-0"
        >
          {SCREENS.filter((s) => !s.path.includes(':')).map((s) => (
            <NavLink
              key={s.path}
              to={s.href}
              end={s.path === 'joburi'}
              className={({ isActive }) =>
                cn(
                  'shrink-0 rounded-md px-2 py-1.5 text-sm whitespace-nowrap hover:bg-muted',
                  isActive && 'bg-primary text-primary-foreground hover:bg-primary/90',
                )
              }
            >
              {s.label}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-3 px-2 pt-2 md:mt-auto md:flex-col md:items-stretch md:pt-6">
          <HealthIndicator />
          {me.data && <div className="hidden truncate text-xs sm:block">{me.data.email}</div>}
          <Button variant="outline" size="sm" onClick={logout}>
            Deconectare
          </Button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-8">
        <Outlet />
      </main>
    </div>
  );
}
