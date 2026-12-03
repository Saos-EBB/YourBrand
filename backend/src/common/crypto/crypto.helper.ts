import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'crypto';

function getKey(): Buffer {
  if (!process.env.APP_ENCRYPTION_KEY)
    throw new Error('APP_ENCRYPTION_KEY not set');
  return Buffer.from(process.env.APP_ENCRYPTION_KEY, 'hex');
}

// v2: AES-256-GCM, Format "v2:" | IV (12) | Tag (16) | Chiffrat. Der Tag erkennt jede Manipulation.
// Werte ohne Praefix sind Altbestand (AES-256-CBC, IV (16) | Chiffrat) und werden weiter gelesen.
const V2_PREFIX = Buffer.from('v2:');

export function encryptField(value: string): Buffer {
  const key = getKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(value, 'utf8'),
    cipher.final(),
  ]);
  return Buffer.concat([V2_PREFIX, iv, cipher.getAuthTag(), encrypted]);
}

export function decryptField(buf: Buffer | null): string | null {
  if (!buf) return null;
  if (buf.subarray(0, V2_PREFIX.length).equals(V2_PREFIX)) {
    // Kein stilles null: ein falscher Tag heisst manipuliert oder falscher Schluessel
    try {
      const body = buf.subarray(V2_PREFIX.length);
      const decipher = createDecipheriv(
        'aes-256-gcm',
        getKey(),
        body.subarray(0, 12),
      );
      decipher.setAuthTag(body.subarray(12, 28));
      return (
        decipher.update(body.subarray(28)).toString('utf8') +
        decipher.final().toString('utf8')
      );
    } catch (err) {
      throw new Error(
        `Feld nicht entschluesselbar (v2): ${(err as Error).message}`,
        { cause: err },
      );
    }
  }
  try {
    const key = getKey();
    const iv = buf.subarray(0, 16);
    const encrypted = buf.subarray(16);
    const decipher = createDecipheriv('aes-256-cbc', key, iv);
    return (
      decipher.update(encrypted).toString('utf8') +
      decipher.final().toString('utf8')
    );
  } catch {
    return null;
  }
}

/** @deprecated use decryptField */
export function decryptEmail(buf: Buffer | null): string | null {
  return decryptField(buf);
}

export function hashEmail(email: string): string {
  if (!process.env.EMAIL_SALT) throw new Error('EMAIL_SALT env var is not set');
  return createHash('sha256')
    .update(email.toLowerCase().trim() + process.env.EMAIL_SALT)
    .digest('hex');
}
