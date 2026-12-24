import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/**
 * Uploaded CVs are encrypted at rest (AES-256-GCM). File layout: "JMENC1" | iv (12) | tag (16) |
 * ciphertext. The key is UPLOADS_KEY (32 bytes, base64 or hex) or, without it, derived from
 * JWT_ACCESS_SECRET; changing that secret then makes older files unreadable (the app never reads
 * them back: the text is extracted at upload).
 */
const MAGIC = Buffer.from('JMENC1');

export function uploadKey(uploadsKey?: string, fallbackSecret?: string): Buffer {
  if (uploadsKey) {
    const raw = /^[0-9a-f]{64}$/i.test(uploadsKey)
      ? Buffer.from(uploadsKey, 'hex')
      : Buffer.from(uploadsKey, 'base64');
    if (raw.length !== 32) throw new Error('UPLOADS_KEY must be 32 bytes (base64 or hex)');
    return raw;
  }
  return createHash('sha256')
    .update(`jobmatch-uploads:${fallbackSecret ?? ''}`)
    .digest();
}

export function encryptFile(plain: Buffer, key: Buffer): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body]);
}

/** For a manual recovery: returns the original file (plain files from before M5 as they are). */
export function decryptFile(stored: Buffer, key: Buffer): Buffer {
  if (!stored.subarray(0, MAGIC.length).equals(MAGIC)) return stored;
  const iv = stored.subarray(6, 18);
  const tag = stored.subarray(18, 34);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(stored.subarray(34)), decipher.final()]);
}
