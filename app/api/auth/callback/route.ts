import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { appConfig, signIn } from '@/lib/githubApp';
import { setSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

// GitHub sends the person back here after signing in, and after installing the app.
export async function GET(req: Request) {
  const url = new URL(req.url), code = url.searchParams.get('code'), state = url.searchParams.get('state');
  const home = new URL('/', req.url);
  if (!appConfig() || !code) return NextResponse.redirect(home);
  const jar = await cookies();
  // An install that started on GitHub comes back without our state; it still signs in.
  const expected = jar.get('rv_state')?.value;
  if (state && expected !== state) return NextResponse.redirect(new URL('/?signin=failed', req.url));
  jar.delete('rv_state');
  try {
    await setSession(await signIn(code, new URL('/api/auth/callback', req.url).toString()));
  } catch (e) {
    console.error('sign-in failed', e);
    return NextResponse.redirect(new URL('/?signin=failed', req.url));
  }
  home.searchParams.set('villa', url.searchParams.get('setup_action') === 'install' ? 'pick' : 'home');
  return NextResponse.redirect(home);
}
