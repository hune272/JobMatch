import { useRef, useState, type DragEvent } from 'react';
import { RESUME_MAX_BYTES, RESUME_MIME_TYPES } from '@jobmatch/shared';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const ACCEPT = '.pdf,.docx,' + Object.keys(RESUME_MIME_TYPES).join(',');

/** Client-side check (the API checks again, by content). Returns an error message or null. */
export function validateCvFile(file: File): string | null {
  const ext = file.name.toLowerCase().split('.').pop();
  if (ext !== 'pdf' && ext !== 'docx') return 'Sunt acceptate doar fișiere PDF sau DOCX.';
  if (file.size > RESUME_MAX_BYTES) return 'Fișierul are peste 5 MB.';
  if (file.size === 0) return 'Fișierul e gol.';
  return null;
}

interface Props {
  onUpload: (file: File) => Promise<unknown>;
  disabled?: boolean;
}

export function CvUpload({ onUpload, disabled }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handle(file: File | undefined) {
    if (!file) return;
    const invalid = validateCvFile(file);
    setError(invalid);
    if (invalid) return;
    setBusy(true);
    try {
      await onUpload(file);
    } catch (err) {
      setError((err as Error).message || 'Încărcarea a eșuat.');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (!disabled && !busy) void handle(e.dataTransfer.files[0]);
  }

  return (
    <div>
      <div
        data-testid="cv-dropzone"
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          'flex flex-col items-center gap-3 rounded-lg border-2 border-dashed border-border p-10 text-center',
          dragging && 'border-primary bg-muted',
        )}
      >
        <p className="font-medium">Trage CV-ul aici</p>
        <p className="text-sm text-muted-foreground">PDF sau DOCX, maxim 5 MB</p>
        <Button
          type="button"
          variant="outline"
          disabled={disabled || busy}
          onClick={() => input.current?.click()}
        >
          {busy ? 'Se încarcă…' : 'Alege fișierul'}
        </Button>
        <input
          ref={input}
          type="file"
          accept={ACCEPT}
          className="hidden"
          aria-label="Fișier CV"
          onChange={(e) => void handle(e.target.files?.[0])}
        />
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
