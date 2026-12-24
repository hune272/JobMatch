import { useState } from 'react';
import { DeleteAccountResponseSchema } from '@jobmatch/shared';
import { useAuth } from '@/auth/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { json } from '@/lib/api';

const CONFIRM_WORD = 'ȘTERGE';

/** Your data (GDPR): download everything as JSON, or delete the account and all its data. */
export function AccountSettings() {
  const { authFetch, logout } = useAuth();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function download() {
    setExporting(true);
    setExportError(null);
    try {
      const res = await authFetch('/me/export');
      const data = await json(res);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `jobmatch-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError((err as Error).message);
    } finally {
      setExporting(false);
    }
  }

  async function remove(e: React.FormEvent) {
    e.preventDefault();
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await authFetch('/me', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      DeleteAccountResponseSchema.parse(await json(res));
      logout();
    } catch (err) {
      setDeleteError((err as Error).message);
      setDeleting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">
          Un fișier JSON cu tot ce e salvat despre tine: profilul și versiunile CV-ului, scorurile,
          trackerul, căutările salvate, planurile de învățare și companiile urmărite.
        </p>
        <Button variant="outline" className="self-start" disabled={exporting} onClick={download}>
          {exporting ? 'Se pregătește…' : 'Exportă datele'}
        </Button>
        {exportError && (
          <p role="alert" className="text-sm text-red-600">
            {exportError}
          </p>
        )}
      </div>

      <form onSubmit={remove} className="flex flex-col gap-3 rounded-md border border-red-200 p-4">
        <p className="text-sm font-medium text-red-700">Șterge contul</p>
        <p className="text-sm text-muted-foreground">
          Șterge definitiv contul, CV-urile încărcate (și fișierele lor), scorurile, trackerul,
          căutările salvate și planurile. Joburile colectate rămân (nu sunt date personale). Nu se
          poate anula; exportă datele înainte dacă vrei să le păstrezi.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="delete-password">Parola</Label>
            <Input
              id="delete-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="delete-confirm">Scrie {CONFIRM_WORD} ca să confirmi</Label>
            <Input
              id="delete-confirm"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
        </div>
        <Button
          type="submit"
          variant="destructive"
          className="self-start"
          disabled={deleting || !password || confirm.trim().toUpperCase() !== CONFIRM_WORD}
        >
          {deleting ? 'Se șterge…' : 'Șterge contul și datele'}
        </Button>
        {deleteError && (
          <p role="alert" className="text-sm text-red-600">
            {deleteError}
          </p>
        )}
      </form>
    </div>
  );
}
