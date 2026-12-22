import { NextResponse } from 'next/server';
import { accounts, appConfig, installUrl } from '@/lib/githubApp';
import { currentUser, signedOutOr } from '@/lib/me';

export const dynamic = 'force-dynamic';

// GET /api/me -> who is signed in and which owners make their villa (them and their orgs).
// Private to the person: never cached.
export async function GET() {
  const cfg = appConfig();
  const headers = { 'Cache-Control': 'private, no-store' };
  if (!cfg) return NextResponse.json({ signIn: false }, { headers });
  const s = await currentUser();
  if (!s) return NextResponse.json({ signIn: true, user: null, installUrl: installUrl(cfg.slug) }, { headers });
  try {
    const acc = await accounts(s);
    const owners = [s.login, ...acc.map((a) => a.owner)].map((o) => o.toLowerCase()).filter((o, i, all) => all.indexOf(o) === i);
    return NextResponse.json({ signIn: true, user: { login: s.login, avatar: s.avatar }, owners, accounts: acc, installUrl: installUrl(cfg.slug) }, { headers });
  } catch (e) {
    return signedOutOr(e);
  }
}
