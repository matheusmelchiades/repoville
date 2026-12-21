import { NextResponse } from 'next/server';
import { getStore } from '@/lib/store';

export const dynamic = 'force-dynamic';

// GET /api/repos/version   a few bytes that say whether the city changed, cached by the CDN
// for 10 s. Tabs poll this and download the city only when the version moved.
export async function GET() {
  try {
    return NextResponse.json({ version: await getStore().version() }, { headers: { 'Cache-Control': 'public, s-maxage=10, stale-while-revalidate=60' } });
  } catch (e) {
    console.error('version error', (e as Error).message);
    return NextResponse.json({ error: 'The city database did not answer.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
