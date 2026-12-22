import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';
import { cookies } from 'next/headers';

// The signed-in person, kept in an encrypted cookie: no session store to pay for. The cookie holds
// their GitHub user token, so it is encrypted (AES-256-GCM, key from SESSION_SECRET), httpOnly,
// and sent only over HTTPS in production.
export type Session = { login: string; avatar: string; token: string; refresh?: string; expires?: number };

const NAME = 'rv_session';
const key = () => {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters.');
  return createHash('sha256').update(secret).digest();
};

export function seal(data: unknown): string {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(data), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url');
}
export function unseal<T>(value: string | undefined): T | null {
  if (!value) return null;
  try {
    const raw = Buffer.from(value, 'base64url'), d = createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8')) as T;
  } catch {
    return null;
  }
}

export const cookieOptions = { httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/' };

export async function getSession(): Promise<Session | null> {
  return unseal<Session>((await cookies()).get(NAME)?.value);
}
export async function setSession(s: Session) {
  (await cookies()).set(NAME, seal(s), { ...cookieOptions, maxAge: 60 * 60 * 24 * 30 });
}
export async function clearSession() {
  (await cookies()).delete(NAME);
}
