import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CompaniesSettings } from '@/components/CompaniesSettings';
import { PreferencesForm } from '@/components/PreferencesForm';
import { SavedSearchesSettings } from '@/components/SavedSearches';
import { SourcesSettings } from '@/components/SourcesSettings';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useJobsApi } from '@/lib/jobs';
import { useResumesApi } from '@/lib/resumes';

export default function SettingsPage() {
  const api = useResumesApi();
  const jobsApi = useJobsApi();
  const qc = useQueryClient();
  const profile = useQuery({ queryKey: ['profile'], queryFn: api.profile });

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Setări</h1>
        <p className="mt-1 text-muted-foreground">
          Preferințele de căutare, căutările salvate, companiile urmărite și sursele de joburi.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Preferințe</CardTitle>
          <CardDescription>Folosite la filtrare și la scorul de potrivire.</CardDescription>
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
          <CardTitle>Căutări salvate</CardTitle>
          <CardDescription>
            Câte joburi noi a găsit fiecare de când ai deschis-o ultima dată. Frecvența alertei se
            salvează acum; trimiterea pe e-mail vine în M5.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SavedSearchesSettings />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Companii urmărite</CardTitle>
          <CardDescription>
            Joburile lor vin direct de pe pagina de cariere (API-ul public al ATS-ului).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CompaniesSettings api={jobsApi} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Surse</CardTitle>
        </CardHeader>
        <CardContent>
          <SourcesSettings api={jobsApi} />
        </CardContent>
      </Card>
    </div>
  );
}
