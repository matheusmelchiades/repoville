import { NextResponse } from 'next/server';
import { parseRepo } from '@/lib/classify.mjs';
import { fetchRepo, RepoError } from '@/lib/github';
import { getStore } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function GET() {
  const repos = await getStore().list();
  return NextResponse.json({ repos });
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
  const existing = await store.get(name);
  if (existing) return NextResponse.json({ repo: existing, existed: true });
  try {
    const info = await fetchRepo(name);
    const repo = await store.add(info);
    return NextResponse.json({ repo, existed: false }, { status: 201 });
  } catch (e) {
    if (e instanceof RepoError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: 'Something went wrong while reading the repository.' }, { status: 500 });
  }
}
