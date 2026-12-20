import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ProfileEditor } from '@/components/ProfileEditor';
import { ResumeStatusBadge } from '@/components/ResumeStatusBadge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useResumesApi } from '@/lib/resumes';

export default function ProfilePage() {
  const api = useResumesApi();
  const qc = useQueryClient();
  const profile = useQuery({ queryKey: ['profile'], queryFn: api.profile });
  const versions = useQuery({ queryKey: ['resumes'], queryFn: api.list });
  const resume = profile.data?.resume;

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['profile'] }),
      qc.invalidateQueries({ queryKey: ['resumes'] }),
    ]);

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Profil</h1>
        <p className="mt-1 text-muted-foreground">
          Ce a extras modelul din CV. Corectează, apoi confirmă: profilul confirmat e sursa de
          adevăr pentru potrivirea cu joburile.
        </p>
      </div>

      {profile.isLoading && <p className="text-sm text-muted-foreground">Se încarcă…</p>}
      {profile.isError && (
        <p role="alert" className="text-sm text-red-600">
          Nu am putut încărca profilul.
        </p>
      )}
      {profile.data && !resume && (
        <Card>
          <CardContent className="pt-6 text-sm">
            Nu ai încă un CV analizat.{' '}
            <Link to="/onboarding" className="font-medium underline">
              Încarcă CV-ul
            </Link>
          </CardContent>
        </Card>
      )}
      {resume?.parsed && (
        <>
          <div className="flex items-center gap-3 text-sm">
            <span>
              CV v{resume.version} · {resume.fileName}
            </span>
            <ResumeStatusBadge status={resume.status} />
          </div>
          <ProfileEditor
            key={`${resume.id}-${resume.updatedAt}`}
            value={resume.parsed}
            confirmed={resume.status === 'confirmed'}
            onSave={async (p) => {
              await api.saveParsed(resume.id, p);
              await refresh();
            }}
            onConfirm={async (p) => {
              await api.saveParsed(resume.id, p);
              await api.confirm(resume.id);
              await refresh();
            }}
          />
        </>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Istoricul versiunilor</CardTitle>
        </CardHeader>
        <CardContent>
          {versions.data?.length ? (
            <ul className="flex flex-col gap-2 text-sm">
              {versions.data.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center gap-3">
                  <span className="w-10 font-medium">v{v.version}</span>
                  <span className="min-w-48">{v.fileName}</span>
                  <span className="text-muted-foreground">
                    {new Date(v.createdAt).toLocaleString('ro-RO')}
                  </span>
                  <ResumeStatusBadge status={v.status} />
                  {v.parsed && (
                    <span className="text-muted-foreground">{v.parsed.skills.length} skilluri</span>
                  )}
                  {v.error && <span className="text-red-600">{v.error}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nicio versiune încă.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
