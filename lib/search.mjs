// Ranks the repos already in the city against what the person typed.
// Matches owner, repo name, description, language and building type; tolerates
// separators ("next js" finds next.js), prefixes and small typos.
import { TYPES } from './classify.mjs';

const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const squash = (s) => norm(s).replace(/[^a-z0-9]/g, '');

// Levenshtein distance capped at max (returns max + 1 when over).
function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

function termScore(t, r) {
  const [owner, name] = r.name.split('/');
  const sq = squash(t);
  if (!sq) return 0;
  if (squash(name) === sq) return 100;
  if (squash(r.name) === sq) return 100;
  if (squash(name).startsWith(sq)) return 70;
  if (squash(owner) === sq) return 60;
  if (squash(owner).startsWith(sq)) return 45;
  if (squash(r.name).includes(sq)) return 40;
  const words = norm(`${r.description || ''} ${r.language || ''} ${TYPES[r.kind] || ''}`).split(/[^a-z0-9+#.]+/).filter(Boolean);
  if (words.some((w) => w === sq)) return 30;
  if (sq.length >= 3 && words.some((w) => w.startsWith(sq))) return 22;
  if (sq.length >= 4) {
    const tol = sq.length >= 7 ? 2 : 1;
    const parts = [name, owner, ...name.split(/[-_.]/)].map(squash).filter(Boolean);
    if (parts.some((p) => lev(sq, p, tol) <= tol || lev(sq, p.slice(0, sq.length), tol) <= tol)) return 18;
  }
  return 0;
}

export function searchRepos(query, repos, limit = 8) {
  const q = norm(query).trim();
  if (!q) return [];
  const whole = q.replace(/^https?:\/\//, '').replace(/^github\.com\//, '');
  const terms = whole.split(/[\s/]+/).filter(Boolean);
  const out = [];
  for (const r of repos) {
    let total = 0;
    let ok = true;
    for (const t of terms) {
      const s = termScore(t, r);
      if (!s) { ok = false; break; }
      total += s;
    }
    if (!ok) {
      const s = termScore(whole, r); // "next.js" or "vercel/next.js" as one piece
      if (!s) continue;
      total = s;
    }
    out.push({ r, score: total + Math.log10((r.stars || 0) + 1) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit).map((x) => x.r);
}
