import { NextResponse } from 'next/server';
import { parseRepo } from '@/lib/classify.mjs';
import { fetchRepo, RepoError } from '@/lib/github';
import { getStore, type Building } from '@/lib/store';
import { announce } from '@/lib/ping';

export const dynamic = 'force-dynamic';

// Every open tab asks for the city every few seconds. The CDN answers repeat requests
// (s-maxage), so at most one request per region every TTL reaches this function, and the
// store then reads one small doc unless something changed. Cost does not grow with visitors.
const TTL_MS = 10000;
let cache: { at: number; version: number; repos: Building[] } | null = null;
const YEAR = 'public, s-maxage=31536000, immutable';

function storeError(e: unknown) {
  const code = (e as { code?: number | string })?.code;
  const msg = String((e as Error)?.message || e);
  console.error('store error', code, msg);
  if (code === 8 || /RESOURCE_EXHAUSTED|quota/i.test(msg)) {
    return NextResponse.json({ error: 'The city database hit its daily quota. It resets at midnight Pacific time.', code: 'quota' }, { status: 503 });
  }
  if (code === 7 || code === 16 || /PERMISSION_DENIED|UNAUTHENTICATED|credential|private key/i.test(msg)) {
    return NextResponse.json({ error: 'The server cannot sign in to the city database. Check FIREBASE_SERVICE_ACCOUNT.', code: 'credentials' }, { status: 500 });
  }
  return NextResponse.json({ error: 'The city database did not answer. Try again in a moment.', code: 'store' }, { status: 503 });
}

// GET /api/repos          the current city, cached by the CDN for 10 s
// GET /api/repos?v=123    the city at version 123. A version never changes, so the CDN
//                         keeps it for a year and the database is read once per version.
export async function GET(req: Request) {
  const want = Number(new URL(req.url).searchParams.get('v')) || 0;
  try {
    const store = getStore();
    if (!cache || Date.now() - cache.at > TTL_MS || (want && want !== cache.version)) {
      cache = { at: Date.now(), ...(await store.city()) };
    }
    const exact = want && want === cache.version;
    return NextResponse.json(
      { repos: cache.repos, version: cache.version },
      { headers: { 'Cache-Control': exact ? YEAR : 'public, s-maxage=10, stale-while-revalidate=60' } },
    );
  } catch (e) {
    if (cache) return NextResponse.json({ repos: cache.repos, version: cache.version, stale: true });
    return storeError(e);
  }
}

export async function POST(req: Request) {
  let body: { url?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  const name = parseRepo(body.url);
  if (!name) return NextResponse.json({ error: 'Paste a GitHub URL, like github.com/owner/repo.', code: 'invalid' }, { status: 400 });
  const store = getStore();
  try {
    const existing = (cache && cache.repos.find((r) => r.name === name)) || (await store.get(name));
    if (existing) return NextResponse.json({ repo: existing, existed: true });
  } catch (e) {
    return storeError(e);
  }
  let info;
  try {
    info = await fetchRepo(name);
  } catch (e) {
    if (e instanceof RepoError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: 'Something went wrong while reading the repository.' }, { status: 500 });
  }
  try {
    const repo = await store.add(info);
    cache = null;
    await announce(await store.version(), repo);
    return NextResponse.json({ repo, existed: false }, { status: 201 });
  } catch (e) {
    return storeError(e);
  }
}
