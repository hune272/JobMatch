import { BadRequestException } from '@nestjs/common';
import { PDFParse } from 'pdf-parse';
import mammoth from 'mammoth';

export type ResumeKind = 'pdf' | 'docx';

/** Detects the file type from its first bytes (not the client-supplied MIME type). */
export function sniffKind(buf: Buffer): ResumeKind | null {
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  // DOCX is a ZIP container: "PK\x03\x04" and a word/ entry somewhere inside.
  if (buf.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) {
    return buf.includes(Buffer.from('word/')) ? 'docx' : null;
  }
  return null;
}

/** Plain text, whitespace tidied, so the LLM prompt and evidence checks see the same text. */
export function tidyText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractText(buf: Buffer, kind: ResumeKind): Promise<string> {
  try {
    if (kind === 'pdf') {
      const parser = new PDFParse({ data: new Uint8Array(buf) });
      try {
        return tidyText((await parser.getText()).text);
      } finally {
        await parser.destroy();
      }
    }
    return tidyText((await mammoth.extractRawText({ buffer: buf })).value);
  } catch {
    throw new BadRequestException('Fișierul nu poate fi citit (PDF/DOCX corupt sau protejat).');
  }
}
