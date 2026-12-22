import { randomBytes } from 'crypto';
import { NextResponse } from 'next/server';
import { appConfig, authorizeUrl } from '@/lib/githubApp';
import { cookieOptions } from '@/lib/session';

export const dynamic = 'force-dynamic';

// GET /api/auth/login -> GitHub's sign-in page. A random state in a cookie ties the answer to this browser.
export async function GET(req: Request) {
  const cfg = appConfig();
  if (!cfg) return NextResponse.json({ error: 'Sign-in is not set up on this server.' }, { status: 501 });
  const state = randomBytes(16).toString('hex');
  const res = NextResponse.redirect(authorizeUrl(cfg.id, new URL('/api/auth/callback', req.url).toString(), state));
  res.cookies.set('rv_state', state, { ...cookieOptions, maxAge: 600 });
  return res;
}
