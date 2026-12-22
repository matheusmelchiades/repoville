import { NextResponse } from 'next/server';
import { appConfig, renew, SignedOut } from './githubApp';
import { clearSession, getSession, setSession, type Session } from './session';

/** The signed-in person with a token that works, or null. */
export async function currentUser(): Promise<Session | null> {
  if (!appConfig()) return null;
  const s = await getSession();
  if (!s) return null;
  const fresh = await renew(s);
  if (!fresh) { await clearSession(); return null; }
  if (fresh !== s) await setSession(fresh);
  return fresh;
}

export async function signedOutOr(e: unknown) {
  if (e instanceof SignedOut) { await clearSession(); return NextResponse.json({ error: 'Sign in again.', code: 'signed_out' }, { status: 401 }); }
  console.error(e);
  return NextResponse.json({ error: "Couldn't reach GitHub. Try again." }, { status: 502 });
}
