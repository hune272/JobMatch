import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PreferencesForm } from '@/components/PreferencesForm';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useResumesApi } from '@/lib/resumes';

export default function SettingsPage() {
  const api = useResumesApi();
  const qc = useQueryClient();
  const profile = useQuery({ queryKey: ['profile'], queryFn: api.profile });

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Setări</h1>
        <p className="mt-1 text-muted-foreground">
          Preferințele de căutare. Sursele, companiile urmărite și alertele vin în M2.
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
    </div>
  );
}
