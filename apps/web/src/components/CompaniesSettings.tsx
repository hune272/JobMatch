import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FollowCompanySchema, SOURCE_META, type Company } from '@jobmatch/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { JobsApi } from '@/lib/jobs';
import { DETECT_LABELS, relativeDate } from '@/lib/labels';

export function CompanyRow({ company, onUnfollow }: { company: Company; onUnfollow: () => void }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div>
        <p className="font-medium">{company.name}</p>
        <p className="text-xs text-muted-foreground">
          {company.ats
            ? `${SOURCE_META[company.ats].label} (${company.atsToken})`
            : DETECT_LABELS[company.detectStatus]}
          {company.detectStatus === 'detected' && ` · ${company.jobCount} joburi active`}
          {company.lastRunAt && ` · citit ${relativeDate(company.lastRunAt)}`}
        </p>
        {company.detectError && <p className="text-xs text-amber-700">{company.detectError}</p>}
      </div>
      <div className="flex items-center gap-2">
        {company.detectStatus === 'pending' && <Badge variant="outline">În lucru</Badge>}
        <Button variant="outline" onClick={onUnfollow}>
          Nu mai urmări
        </Button>
      </div>
    </li>
  );
}

/** Followed companies: the main source for Cluj (their careers boards, read through the ATS). */
export function CompaniesSettings({ api }: { api: JobsApi }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [careersUrl, setCareersUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const companies = useQuery({
    queryKey: ['companies'],
    queryFn: api.companies,
    refetchInterval: (q) =>
      q.state.data?.some((c) => c.detectStatus === 'pending') ? 3000 : false,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['companies'] });
  const follow = useMutation({ mutationFn: api.follow, onSuccess: refresh });
  const unfollow = useMutation({ mutationFn: api.unfollow, onSuccess: refresh });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = FollowCompanySchema.safeParse({
      name: name.trim() || undefined,
      careersUrl: careersUrl.trim() || undefined,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Date invalide');
      return;
    }
    setError(null);
    try {
      await follow.mutateAsync(parsed.data);
      setName('');
      setCareersUrl('');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        onSubmit={submit}
        className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        aria-label="Urmărește o companie"
      >
        <div className="flex flex-col gap-1">
          <Label htmlFor="company-name">Nume</Label>
          <Input
            id="company-name"
            value={name}
            placeholder="ex. Acme"
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="company-url">Pagina de cariere (opțional)</Label>
          <Input
            id="company-url"
            value={careersUrl}
            placeholder="https://jobs.lever.co/acme"
            onChange={(e) => setCareersUrl(e.target.value)}
          />
        </div>
        <Button type="submit" disabled={follow.isPending}>
          Urmărește
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {companies.isLoading && (
        <p className="text-sm text-muted-foreground">Se încarcă companiile…</p>
      )}
      {companies.isError && (
        <p role="alert" className="text-sm text-red-600">
          Nu am putut încărca companiile: {(companies.error as Error).message}
        </p>
      )}
      {companies.data?.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Nu urmărești încă nicio companie. Aplicația caută singură ATS-ul (Greenhouse, Lever,
          Ashby, SmartRecruiters, Recruitee) după nume sau după pagina de cariere.
        </p>
      )}
      <ul className="divide-y divide-border">
        {companies.data?.map((c) => (
          <CompanyRow key={c.id} company={c} onUnfollow={() => unfollow.mutate(c.id)} />
        ))}
      </ul>
    </div>
  );
}
