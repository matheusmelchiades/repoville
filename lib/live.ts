'use client';
import type { Building } from './store';
import { unpackCity, unpackText, type Packed, type Text } from './wire.mjs';

// Keeps the city fresh, cheaply, in two layers:
//
// 1. Push (when NEXT_PUBLIC_FIREBASE_CONFIG has a databaseURL). The tab listens to one
//    Realtime Database node, /city = { version, last }. When someone adds a repo, the new
//    building arrives in the ping itself and goes straight into the scene: no fetch, no
//    Firestore read. A tab that missed a ping fetches /api/repos?v=<version>, which the CDN
//    keeps forever because a version never changes.
// 2. Poll (fallback). If push is not configured, can't connect (Spark allows 100 live
//    connections), or drops, the tab asks /api/repos/version every 30 s: a few bytes, CDN-cached
//    too, so viewers never multiply database reads. It downloads the city only if it changed.
//
// Hidden tabs disconnect and stop polling; they catch up when shown again.
const POLL_MS = 30000;
const CONNECT_GRACE_MS = 8000;

type Ping = { version: number; last?: Building };

export function watchRepos(onChange: (repos: Building[], version: number) => void, onError?: (e: unknown) => void): { stop: () => void; retry: () => Promise<void> } {
  let repos: Building[] = [];
  let version = 0;
  let seen = false; // the city has arrived at least once
  let alive = true;
  let pushLive = false;
  let pollTimer = 0;
  let polling = false;
  let pushConfigured = false;
  let cleanupPush = () => {};
  let setOnline: (on: boolean) => void = () => {};

  const publish = (next: Building[], v: number) => {
    version = v;
    const changed = !seen || next.length !== repos.length || next.some((r, i) => r.name !== repos[i]?.name);
    seen = true;
    repos = next;
    if (changed) onChange(repos, version);
  };

  const load = async (v?: number) => {
    const res = await fetch(v ? `/api/repos?v=${v}` : '/api/repos');
    if (!res.ok) throw new Error(String(res.status));
    const body = (await res.json()) as Packed & { version?: number };
    if (!alive) return;
    // Never step back: a CDN copy older than a ping we already applied is ignored.
    if ((body.version || 0) >= version) publish(unpackCity(body), body.version || 0);
  };

  // One poll loop at most: every path goes through schedule(), which replaces the timer.
  const schedule = (ms: number) => {
    window.clearTimeout(pollTimer);
    if (alive && !pushLive && !document.hidden) pollTimer = window.setTimeout(poll, ms);
  };
  const poll = async () => {
    window.clearTimeout(pollTimer);
    if (!alive || pushLive || document.hidden || polling) return;
    polling = true;
    try {
      if (!seen) await load();
      else {
        const res = await fetch('/api/repos/version');
        const v = res.ok ? ((await res.json()) as { version: number }).version : 0;
        if (alive && v > version) await load(v);
      }
    } catch { /* offline for a moment */ }
    polling = false;
    schedule(POLL_MS);
  };

  const onPing = (p: Ping | null) => {
    if (!p || !p.version || p.version <= version) return;
    const last = p.last;
    const maxLot = repos.length ? repos[repos.length - 1].lot : -1;
    if (seen && last && last.lot === maxLot + 1 && !repos.some((r) => r.name === last.name)) {
      publish([...repos, last], p.version); // the common case: exactly one new building
    } else {
      load(p.version).catch(() => window.setTimeout(() => load().catch(() => {}), 5000));
    }
  };

  const retry = () => load().catch((e) => { if (alive && !seen) onError?.(e); });

  // First paint from the CDN, then decide between push and poll.
  retry().finally(() => {
    if (!alive) return;
    const cfg = parseConfig();
    if (!cfg?.databaseURL) return schedule(POLL_MS);
    pushConfigured = true;
    schedule(CONNECT_GRACE_MS); // cancelled as soon as push connects
    startPush(cfg).catch(() => schedule(0));
  });

  async function startPush(cfg: Record<string, string>) {
    const { initializeApp, getApps } = await import('firebase/app');
    const { getDatabase, ref, onValue, goOffline, goOnline } = await import('firebase/database');
    if (!alive) return;
    const db = getDatabase(getApps()[0] || initializeApp(cfg));
    setOnline = (on) => (on ? goOnline(db) : goOffline(db));
    const offConn = onValue(ref(db, '.info/connected'), (s) => {
      const was = pushLive;
      pushLive = s.val() === true;
      if (pushLive) window.clearTimeout(pollTimer);
      else if (was) schedule(CONNECT_GRACE_MS); // dropped: poll unless it reconnects soon
    });
    const offCity = onValue(ref(db, 'city'), (s) => onPing(s.val() as Ping | null), () => { pushLive = false; schedule(0); });
    cleanupPush = () => { offConn(); offCity(); goOffline(db); };
  }

  const onVisibility = () => {
    if (document.hidden) {
      window.clearTimeout(pollTimer);
      setOnline(false); // frees a live connection for someone who is looking
    } else {
      setOnline(true);
      if (!pushLive) schedule(pushConfigured ? CONNECT_GRACE_MS : 0);
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  return {
    retry,
    stop() {
      alive = false;
      window.clearTimeout(pollTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      cleanupPush();
    },
  };
}

/** Descriptions and reasons of the whole city, fetched only when someone needs them. */
export async function fetchText(version: number): Promise<Map<string, Text>> {
  const res = await fetch(`/api/repos?v=${version}&text=1`);
  if (!res.ok) throw new Error(String(res.status));
  return unpackText(await res.json());
}

function parseConfig(): Record<string, string> | null {
  try {
    return JSON.parse(process.env.NEXT_PUBLIC_FIREBASE_CONFIG || '');
  } catch {
    return null;
  }
}
