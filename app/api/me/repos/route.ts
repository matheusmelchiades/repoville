import { NextResponse } from 'next/server';
import { accounts, appConfig, installFor, places, reposOf } from '@/lib/githubApp';
import { currentUser, signedOutOr } from '@/lib/me';

export const dynamic = 'force-dynamic';

// GET /api/me/repos -> where a villa can come from: the accounts that shared repos with RepoVille
// (with those repos), and the person's other account or orgs, with the link to add or ask for each.
export async function GET() {
  const s = await currentUser();
  if (!s) return NextResponse.json({ error: 'Sign in first.', code: 'signed_out' }, { status: 401 });
  try {
    const [acc, all] = await Promise.all([accounts(s), places(s)]);
    const out = await Promise.all(acc.map(async (a) => ({ ...a, role: all.find((p) => p.owner.toLowerCase() === a.owner.toLowerCase())?.role, repos: await reposOf(s, a.installation) })));
    const shared = new Set(acc.map((a) => a.owner.toLowerCase()));
    const slug = appConfig()!.slug;
    const others = all.filter((p) => !shared.has(p.owner.toLowerCase())).map((p) => ({ ...p, url: installFor(slug, p.id) }));
    return NextResponse.json({ accounts: out, others }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    return signedOutOr(e);
  }
}
