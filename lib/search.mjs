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

// What a repo is matched against, worked out once per repo and not on every keystroke.
const indexed = new WeakMap();
function index(r) {
  let x = indexed.get(r);
  if (!x) {
    const [owner, name] = r.name.split('/');
    x = {
      owner: squash(owner), name: squash(name), full: squash(r.name),
      words: norm(`${r.description || ''} ${r.language || ''} ${TYPES[r.kind] || ''}`).split(/[^a-z0-9+#.]+/).filter(Boolean),
      parts: [...new Set([name, owner, ...name.split(/[-_.]/)].map(squash).filter(Boolean))],
    };
    indexed.set(r, x);
  }
  return x;
}

// sq: the term, already squashed
function termScore(sq, r) {
  if (!sq) return 0;
  const { owner, name, full, words, parts } = index(r);
  if (name === sq) return 100;
  if (full === sq) return 100;
  if (name.startsWith(sq)) return 70;
  if (owner === sq) return 60;
  if (owner.startsWith(sq)) return 45;
  if (full.includes(sq)) return 40;
  if (words.some((w) => w === sq)) return 30;
  if (sq.length >= 3 && words.some((w) => w.startsWith(sq))) return 22;
  if (sq.length >= 4) {
    const tol = sq.length >= 7 ? 2 : 1;
    if (parts.some((p) => lev(sq, p, tol) <= tol || lev(sq, p.slice(0, sq.length), tol) <= tol)) return 18;
  }
  return 0;
}

export function searchRepos(query, repos, limit = 8) {
  const q = norm(query).trim();
  if (!q) return [];
  const whole = q.replace(/^https?:\/\//, '').replace(/^github\.com\//, '');
  const terms = whole.split(/[\s/]+/).filter(Boolean).map(squash), one = squash(whole);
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
      const s = termScore(one, r); // "next.js" or "vercel/next.js" as one piece
      if (!s) continue;
      total = s;
    }
    out.push({ r, score: total + Math.log10((r.stars || 0) + 1) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit).map((x) => x.r);
}
