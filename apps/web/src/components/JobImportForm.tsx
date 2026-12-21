import { useState, type FormEvent } from 'react';
import {
  JOB_IMPORT_TEXT_MIN,
  JobImportSchema,
  isBlockedImportUrl,
  type JobImport,
} from '@jobmatch/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

interface Props {
  onImport: (body: JobImport) => Promise<unknown>;
}

/** Add a job you found yourself: a link, or the text copied from the page. */
export function JobImportForm({ onImport }: Props) {
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const blocked = isBlockedImportUrl(url.trim());

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = JobImportSchema.safeParse({
      url: url.trim() || undefined,
      text: text.trim() || undefined,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Date invalide');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await onImport(parsed.data);
      setUrl('');
      setText('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" aria-label="Importă un job">
      <div className="flex flex-col gap-1">
        <Label htmlFor="import-url">Link spre job</Label>
        <Input
          id="import-url"
          value={url}
          placeholder="https://…"
          onChange={(e) => setUrl(e.target.value)}
        />
        {blocked && (
          <p className="text-xs text-amber-700">
            LinkedIn, eJobs și BestJobs nu permit accesul automat: deschide jobul și lipește textul
            mai jos.
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="import-text">
          Textul jobului {blocked ? '(obligatoriu)' : '(opțional dacă dai linkul)'}
        </Label>
        <Textarea
          id="import-text"
          rows={6}
          value={text}
          placeholder={`Copiază descrierea jobului (minim ${JOB_IMPORT_TEXT_MIN} de caractere)`}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <div>
        <Button type="submit" disabled={busy}>
          {busy ? 'Se trimite…' : 'Importă'}
        </Button>
      </div>
    </form>
  );
}
