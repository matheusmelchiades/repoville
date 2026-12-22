// Neighborhoods: the repos of one owner (a person or an organization) live side by side in the
// shared city. The plan of the city doesn't change (lot n is always in the same spot); what
// changes is which lot a repo gets.
//
// A neighborhood keeps a few empty lots around it, so the owner's next repos have room to join
// it. An empty lot is kept for the owner of the nearest building if that owner has two repos or
// more. Newcomers of other owners don't take it.
import { LOT, lotAt } from './layout.mjs';

export const ownerOf = (name) => String(name).split('/')[0].toLowerCase();

const REACH = 240; // how far past the edge of the city a newcomer may land to be near its owner's repos
const CLAIM = 2.4 * LOT; // an empty lot this close to a neighborhood is kept for it
const spareCount = (n) => (n < 2 ? 0 : Math.min(6, Math.ceil(n / 3))); // empty lots left for a neighborhood

/** Who each empty lot is kept for. city: the buildings, { name, lot }. Returns k -> owner, or null. */
export function keeper(city) {
  const count = new Map(), grid = new Map(), cell = (x, z) => `${Math.floor(x / CLAIM)},${Math.floor(z / CLAIM)}`;
  for (const b of city) count.set(ownerOf(b.name), (count.get(ownerOf(b.name)) || 0) + 1);
  for (const b of city) {
    const o = ownerOf(b.name); if (count.get(o) < 2) continue;
    const l = lotAt(b.lot), key = cell(l.x, l.z);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push({ x: l.x, z: l.z, o });
  }
  return (k) => {
    const l = lotAt(k), gx = Math.floor(l.x / CLAIM), gz = Math.floor(l.z / CLAIM);
    let best = null, bestD = CLAIM;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of grid.get(`${gx + i},${gz + j}`) || []) {
      const d = Math.hypot(p.x - l.x, p.z - l.z); if (d < bestD) { bestD = d; best = p.o; }
    }
    return best;
  };
}

/**
 * The lot for a newcomer `name`. If its owner has repos in the city, the free lot closest to
 * them: one kept for it, a gap, or one of the next lots at the edge. Otherwise the first free
 * lot that isn't kept for a neighborhood.
 * city: the buildings, { name, lot }; it only says where things are, so a snapshot a few seconds
 * old will do. taken(k): whether lot k is in use. end: no lot from here on is.
 */
export function chooseLot(name, city, taken, end) {
  const me = ownerOf(name), keptFor = keeper(city);
  const homes = city.filter((b) => ownerOf(b.name) === me).map((b) => lotAt(b.lot));
  let best = -1, bestD = Infinity;
  for (let k = 0; best < 0 || (homes.length && k < Math.max(end, best) + REACH); k++) {
    if (taken(k)) continue;
    const o = keptFor(k);
    if (o && o !== me) continue;
    if (!homes.length) return k;
    const l = lotAt(k), d = Math.min(...homes.map((h) => Math.hypot(h.x - l.x, h.z - l.z)));
    if (d < bestD) { bestD = d; best = k; }
  }
  return best;
}

/**
 * For a store that keeps a counter: no lot from `end` on is taken, and below it every lot is
 * except the `holes`. Takes `lot` and returns the new counter and holes.
 */
export function take(end, holes, lot) {
  const rest = new Set(holes);
  if (lot >= end) { for (let k = end; k < lot; k++) rest.add(k); end = lot + 1; } else rest.delete(lot);
  return { nextLot: end, holes: [...rest].sort((a, b) => a - b) };
}

// Position along a Hilbert curve over the map, in cells about a lot wide. Lots close on the curve
// are close on the ground, so a run of lots is a compact patch and not a long strip.
const CELL = 18, SIDE = 1 << 11;
function hilbert(x, z) {
  let gx = Math.max(0, Math.min(SIDE - 1, Math.floor(x / CELL) + SIDE / 2)), gz = Math.max(0, Math.min(SIDE - 1, Math.floor(z / CELL) + SIDE / 2)), d = 0;
  for (let s = SIDE / 2; s > 0; s >>= 1) {
    const rx = (gx & s) > 0 ? 1 : 0, rz = (gz & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ rz);
    if (!rz) { if (rx) { gx = SIDE - 1 - gx; gz = SIDE - 1 - gz; } [gx, gz] = [gz, gx]; }
  }
  return d;
}
const along = (k) => { const l = lotAt(k); return hilbert(l.x, l.z); };

/** The given lots in the order a walk through the city meets them, each next to the one before. */
export function walkOrder(lots) {
  const at = new Map(lots.map((k) => [k, along(k)]));
  return [...lots].sort((a, b) => at.get(a) - at.get(b) || a - b);
}

/**
 * Move buildings that are already in the city so each owner's repos sit together, with a few
 * empty lots kept among them. The city stays a compact disc around the centre. Owners stay
 * roughly where their first repo was, and an owner's biggest repo comes first.
 * Returns name -> new lot.
 */
export function groupByOwner(repos) {
  const owners = new Map();
  for (const r of repos) {
    const o = ownerOf(r.name);
    if (!owners.has(o)) owners.set(o, { at: Infinity, list: [] });
    const g = owners.get(o); g.list.push(r); g.at = Math.min(g.at, along(r.lot));
  }
  const groups = [...owners.values()].sort((a, b) => a.at - b.at);
  const size = groups.reduce((n, g) => n + g.list.length + spareCount(g.list.length), 0);
  const spots = walkOrder(Array.from({ length: size }, (_, k) => k)), out = new Map();
  let i = 0;
  for (const g of groups) {
    // The empty lots go among the owner's buildings, so they are plainly part of the neighborhood.
    const n = g.list.length, s = spareCount(n), t = n + s, empty = new Set(Array.from({ length: s }, (_, j) => Math.round(((j + 0.5) * t) / s)));
    const list = g.list.sort((a, b) => (b.stars || 0) - (a.stars || 0) || a.lot - b.lot);
    for (let j = 0, r = 0; j < t; j++, i++) if (!empty.has(j)) out.set(list[r++].name, spots[i]);
  }
  return out;
}
