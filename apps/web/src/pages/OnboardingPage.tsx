import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Resume } from '@jobmatch/shared';
import { CvUpload } from '@/components/CvUpload';
import { PreferencesForm } from '@/components/PreferencesForm';
import { ResumeStatusBadge } from '@/components/ResumeStatusBadge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useResumesApi } from '@/lib/resumes';
import { useJobsApi } from '@/lib/jobs';
import { FirstJobs } from '@/components/FirstJobs';

const POLL_MS = 2000;

export default function OnboardingPage() {
  const api = useResumesApi();
  const jobsApi = useJobsApi();
  const qc = useQueryClient();
  const [uploaded, setUploaded] = useState<Resume | null>(null);
  const [startedAt, setStartedAt] = useState(0);

  const upload = useMutation({
    mutationFn: api.upload,
    onSuccess: (r) => {
      setUploaded(r);
      setStartedAt(Date.now());
    },
  });

  // The CV uploaded now, else the latest version (the page also works after a reload).
  const versions = useQuery({ queryKey: ['resumes'], queryFn: api.list });
  const latest = versions.data?.reduce<Resume | undefined>(
    (best, r) => (!best || r.version > best.version ? r : best),
    undefined,
  );
  const tracked = uploaded ?? latest;
  const status = useQuery({
    queryKey: ['resume-status', tracked?.id],
    queryFn: () => api.status(tracked!.id),
    enabled: !!tracked,
    initialData: tracked ?? undefined,
    refetchInterval: (q) => {
      const s = q.state.data?.status;
      return s === 'uploaded' || s === 'parsing' ? POLL_MS : false;
    },
  });
  const current = status.data;
  const done = current?.status === 'parsed' || current?.status === 'confirmed';
  useEffect(() => {
    if (done) void qc.invalidateQueries({ queryKey: ['profile'] });
  }, [done, qc]);

  const profile = useQuery({ queryKey: ['profile'], queryFn: api.profile });

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Onboarding</h1>
        <p className="mt-1 text-muted-foreground">
          Încarci CV-ul, modelul local extrage profilul, îl verifici, îți setezi preferințele, apoi
          aduci primele joburi.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>1. Încarcă CV-ul</CardTitle>
          <CardDescription>
            Fișierul rămâne pe calculatorul tău, criptat (în .data/uploads); analiza rulează local,
            cu Ollama.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <CvUpload onUpload={(f) => upload.mutateAsync(f)} />
          {current && (
            <div className="flex flex-wrap items-center gap-3 text-sm" aria-live="polite">
              <span>CV v{current.version}:</span>
              <ResumeStatusBadge status={current.status} />
              {(current.status === 'uploaded' || current.status === 'parsing') && (
                <span className="text-muted-foreground">
                  {Math.round(
                    (Date.now() -
                      (startedAt || Date.parse(tracked?.createdAt ?? '') || Date.now())) /
                      1000,
                  )}{' '}
                  s · pe CPU durează 3–6 minute, pe GPU sub un minut
                </span>
              )}
              {current.parseMs !== undefined && done && (
                <span className="text-muted-foreground">
                  în {(current.parseMs / 1000).toFixed(0)} s
                </span>
              )}
              {done && (
                <Link to="/profil" className="font-medium underline">
                  Verifică profilul →
                </Link>
              )}
              {current.status === 'failed' && (
                <span role="alert" className="text-red-600">
                  {current.error}
                </span>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>2. Preferințe</CardTitle>
          <CardDescription>Implicit: Cluj-Napoca + remote, internship și junior.</CardDescription>
        </CardHeader>
        <CardContent>
          {profile.data && (
            <PreferencesForm
              value={profile.data.preferences}
              onSave={async (p) => {
                await api.savePreferences(p);
                await qc.invalidateQueries({ queryKey: ['profile'] });
              }}
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>3. Primele joburi</CardTitle>
          <CardDescription>
            Urmărește câteva companii, adună joburile și vezi-le ordonate după potrivire.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FirstJobs
            api={jobsApi}
            profileConfirmed={profile.data?.resume?.status === 'confirmed'}
          />
        </CardContent>
      </Card>
    </div>
  );
}
