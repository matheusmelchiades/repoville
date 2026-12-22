import { NextResponse } from 'next/server';
import { accounts, reposOf } from '@/lib/githubApp';
import { currentUser, signedOutOr } from '@/lib/me';

export const dynamic = 'force-dynamic';

// GET /api/me/repos -> the repos the person shared with RepoVille, by account.
export async function GET() {
  const s = await currentUser();
  if (!s) return NextResponse.json({ error: 'Sign in first.', code: 'signed_out' }, { status: 401 });
  try {
    const acc = await accounts(s);
    const out = await Promise.all(acc.map(async (a) => ({ ...a, repos: await reposOf(s, a.installation) })));
    return NextResponse.json({ accounts: out }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    return signedOutOr(e);
  }
}
