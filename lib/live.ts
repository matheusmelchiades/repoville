'use client';
import type { Building } from './store';

// Keeps the city list fresh by asking the API every few seconds. The API answer is cached
// by the CDN, so a thousand open tabs cost the database the same as one. A hidden tab stops
// asking and catches up the moment it is shown again.
export function watchRepos(onChange: (repos: Building[]) => void, onError?: (e: unknown) => void, every = 10000): () => void {
  let last = '';
  let timer = 0;
  let alive = true;
  let first = true;
  const tick = async () => {
    window.clearTimeout(timer);
    if (!alive || document.hidden) return;
    try {
      const res = await fetch('/api/repos');
      if (!res.ok) throw new Error(String(res.status));
      const { repos } = (await res.json()) as { repos: Building[] };
      const sig = repos.map((r) => r.name).join(',');
      if (sig !== last) { last = sig; onChange(repos); }
    } catch (e) {
      if (first) onError?.(e);
    }
    first = false;
    if (alive && !document.hidden) timer = window.setTimeout(tick, every);
  };
  const wake = () => { if (!document.hidden) tick(); };
  document.addEventListener('visibilitychange', wake);
  tick();
  return () => { alive = false; window.clearTimeout(timer); document.removeEventListener('visibilitychange', wake); };
}
