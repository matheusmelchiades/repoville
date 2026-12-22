import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/me';
import { fetchRepo, RepoError } from '@/lib/github';
import { parseRepo } from '@/lib/classify.mjs';

export const dynamic = 'force-dynamic';
const MAX = 30;
// What each repo would become, kept for an hour: reading a repo takes a few GitHub calls.
const seen = new Map<string, { kind: string | null; at: number }>();

// POST /api/me/preview { names } -> { kinds: { "owner/repo": "sobrado" | null } }. Reads, never builds.
export async function POST(req: Request) {
  if (!(await currentUser())) return NextResponse.json({ error: 'Sign in first.', code: 'signed_out' }, { status: 401 });
  let names: string[];
  try {
    const body = await req.json();
    names = [...new Set((Array.isArray(body.names) ? body.names : []).map((n: unknown) => parseRepo(String(n))).filter(Boolean) as string[])].slice(0, MAX);
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  const kinds: Record<string, string | null> = {};
  const todo = names.filter((n) => { const c = seen.get(n); if (c && Date.now() - c.at < 3600e3) { kinds[n] = c.kind; return false; } return true; });
  let stop = false;
  const worker = async () => {
    for (let n = todo.shift(); n && !stop; n = todo.shift()) {
      try {
        kinds[n] = (await fetchRepo(n)).kind;
      } catch (e) {
        if (e instanceof RepoError && e.code === 'rate_limit') { stop = true; break; }
        kinds[n] = null;
      }
      seen.set(n, { kind: kinds[n], at: Date.now() });
    }
  };
  await Promise.all(Array.from({ length: 5 }, worker));
  return NextResponse.json({ kinds }, { headers: { 'Cache-Control': 'private, no-store' } });
}
