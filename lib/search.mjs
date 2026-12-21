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

// Which letters and digits a word has, one bit each. A letter of the query missing from a word
// costs at least one typo, so most words are ruled out without measuring the distance.
const bits = (s) => { let m = 0n; for (const c of s) m |= 1n << BigInt(parseInt(c, 36)); return [Number(m & 0x3ffffn), Number(m >> 18n)]; };
const count = (n) => { let c = 0; for (; n; n &= n - 1) c++; return c; };

// What a repo is matched against, worked out once per repo and not on every keystroke.
const indexed = new WeakMap();
function index(r) {
  let x = indexed.get(r);
  if (!x) {
    const [owner, name] = r.name.split('/');
    x = {
      owner: squash(owner), name: squash(name), full: squash(r.name),
      words: ` ${norm(`${r.description || ''} ${r.language || ''} ${TYPES[r.kind] || ''}`).split(/[^a-z0-9+#.]+/).join(' ')} `,
      parts: [...new Set([name, owner, ...name.split(/[-_.]/)].map(squash).filter(Boolean))].map((s) => ({ s, bits: bits(s) })),
    };
    indexed.set(r, x);
  }
  return x;
}

/** Index the city a little at a time while the page is idle, so the first search is fast too. */
export function warmSearch(repos) {
  const idle = globalThis.requestIdleCallback, stop = globalThis.cancelIdleCallback;
  if (!idle) return () => {};
  let i = 0, id = idle(function step(left) {
    while (i < repos.length && left.timeRemaining() > 2) index(repos[i++]);
    if (i < repos.length) id = idle(step);
  });
  return () => stop(id);
}

const term = (t) => { const sq = squash(t); return { sq, bits: bits(sq), tol: sq.length >= 7 ? 2 : sq.length >= 4 ? 1 : 0 }; };

function termScore({ sq, bits: need, tol }, r, typos) {
  if (!sq) return 0;
  const { owner, name, full, words, parts } = index(r);
  if (name === sq || full === sq) return 100;
  if (name.startsWith(sq)) return 70;
  if (owner === sq) return 60;
  if (owner.startsWith(sq)) return 45;
  if (full.includes(sq)) return 40;
  if (words.includes(` ${sq} `)) return 30;
  if (sq.length >= 3 && words.includes(` ${sq}`)) return 22;
  if (typos && tol) for (const { s, bits: has } of parts) {
    if (count(need[0] & ~has[0]) + count(need[1] & ~has[1]) > tol) continue;
    if (lev(sq, s, tol) <= tol || lev(sq, s.slice(0, sq.length), tol) <= tol) return 18;
  }
  return 0;
}

export function searchRepos(query, repos, limit = 8) {
  const q = norm(query).trim();
  if (!q) return [];
  const whole = q.replace(/^https?:\/\//, '').replace(/^github\.com\//, '');
  const terms = whole.split(/[\s/]+/).filter(Boolean).map(term), one = term(whole);
  // Typos rank last and cost the most, so they are tried only when the list isn't full.
  const exact = rank(terms, one, repos, limit, false);
  return exact.length < limit ? rank(terms, one, repos, limit, true) : exact;
}

function rank(terms, one, repos, limit, typos) {
  const out = [];
  for (const r of repos) {
    let total = 0;
    for (const t of terms) {
      const s = termScore(t, r, typos);
      if (!s) { total = 0; break; }
      total += s;
    }
    if (!total) total = termScore(one, r, typos); // "next.js" or "vercel/next.js" as one piece
    if (total) out.push({ r, score: total + Math.log10((r.stars || 0) + 1) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit).map((x) => x.r);
}
