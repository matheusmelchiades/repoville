'use client';
import type { Building } from './store';

// Keeps the city list live. With NEXT_PUBLIC_FIREBASE_CONFIG set, the browser listens to
// Firestore and a repo added by anyone shows up within a second. Without it (local file
// store) it asks the API every few seconds and only re-renders when something changed.
export function watchRepos(onChange: (repos: Building[]) => void, onError?: (e: unknown) => void): () => void {
  const raw = process.env.NEXT_PUBLIC_FIREBASE_CONFIG;
  if (raw) {
    let stop = () => {};
    let cancelled = false;
    (async () => {
      try {
        const { initializeApp, getApps } = await import('firebase/app');
        const { getFirestore, collection, query, orderBy, onSnapshot } = await import('firebase/firestore');
        const app = getApps()[0] || initializeApp(JSON.parse(raw));
        const q = query(collection(getFirestore(app), 'repos'), orderBy('lot'));
        if (cancelled) return;
        stop = onSnapshot(q, (snap) => onChange(snap.docs.map((d) => d.data() as Building)), (e) => {
          onError?.(e);
          stop = poll(onChange);
        });
      } catch (e) {
        onError?.(e);
        if (!cancelled) stop = poll(onChange);
      }
    })();
    return () => { cancelled = true; stop(); };
  }
  return poll(onChange);
}

function poll(onChange: (repos: Building[]) => void, every = 4000): () => void {
  let last = '';
  let timer = 0;
  let alive = true;
  const tick = async () => {
    try {
      const res = await fetch('/api/repos', { cache: 'no-store' });
      const { repos } = (await res.json()) as { repos: Building[] };
      const sig = repos.map((r) => r.name).join(',');
      if (sig !== last) { last = sig; onChange(repos); }
    } catch {
      // Offline for a moment: try again on the next tick.
    }
    if (alive) timer = window.setTimeout(tick, document.hidden ? every * 4 : every);
  };
  tick();
  return () => { alive = false; window.clearTimeout(timer); };
}
