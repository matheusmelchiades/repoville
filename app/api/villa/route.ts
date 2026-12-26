import { NextResponse } from 'next/server';
import { accounts, reposOf } from '@/lib/githubApp';
import { currentUser, signedOutOr } from '@/lib/me';
import { fetchRepo, RepoError } from '@/lib/github';
import { getStore, type Building } from '@/lib/store';
import { announce } from '@/lib/ping';

export const dynamic = 'force-dynamic';
const MAX = 30; // per request, to stay inside a serverless function's time

// POST /api/villa { names: ["owner/repo", ...] } -> build the chosen repos in the person's villa.
// Only repos they shared through the app, and only public ones: a building is seen by everyone.
export async function POST(req: Request) {
  const s = await currentUser();
  if (!s) return NextResponse.json({ error: 'Sign in first.', code: 'signed_out' }, { status: 401 });
  let names: string[], over: string[];
  try {
    const body = await req.json();
    const all: string[] = (Array.isArray(body.names) ? body.names : []).map((n: unknown) => String(n).toLowerCase());
    names = all.slice(0, MAX); over = all.slice(MAX);
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  let shared: Map<string, { private: boolean }>;
  try {
    const acc = await accounts(s);
    shared = new Map((await Promise.all(acc.map((a) => reposOf(s, a.installation)))).flat().map((r) => [r.name, r]));
  } catch (e) {
    return signedOutOr(e);
  }
  const store = getStore(), added: Building[] = [], skipped: { name: string; why: string }[] = over.map((name) => ({ name, why: `more than ${MAX} at once` }));
  for (const name of names) {
    const r = shared.get(name);
    if (!r) { skipped.push({ name, why: 'not shared with RepoVille' }); continue; }
    if (r.private) { skipped.push({ name, why: 'private' }); continue; }
    try {
      const old = await store.get(name);
      if (old) { added.push(old); continue; }
      added.push(await store.add(await fetchRepo(name)));
    } catch (e) {
      skipped.push({ name, why: e instanceof RepoError ? e.message : 'could not be read' });
    }
  }
  if (added.length) await announce(await store.version(), added[added.length - 1]);
  return NextResponse.json({ added, skipped });
}
