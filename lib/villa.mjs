export const ownerOf = (name) => String(name).split('/')[0].toLowerCase();

// The villa view is a scale model: your buildings on a small plan of their own. The real lots
// never change; these spots exist only in that view.
//
// Each owner (you, each org) is a neighbourhood that grows round a roundabout: a round square in
// the middle, then rings of lots, two rows back to back, with a ring road after every two rows.
// A few streets run out from the square like spokes, unevenly spaced. The biggest repos stand
// nearest the square. Neighbourhoods sit round the biggest one, joined by curved avenues.
const LOT = 16, PAD = 3, ROAD = 10, STEP = 20, PLAZA = 18;
const R0 = PLAZA + ROAD + PAD + LOT / 2; // the first row of lots
const PAIR = 2 * LOT + 2 * PAD + ROAD; // two rows and the ring road after them

// 0..1 from a string, so the same villa always gets the same plan.
const rand = (key) => { let h = 2166136261; for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); h = Math.imul(h ^ (h >>> 13), 0x5bd1e995); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
const rowRadius = (i) => R0 + Math.floor(i / 2) * PAIR + (i % 2) * LOT;

/** The rings of one neighbourhood for n buildings, centred on 0, 0. */
export function hoodPlan(owner, n) {
  const count = 3 + Math.min(3, Math.floor(n / 40)), spokes = [];
  for (let k = 0; k < count; k++) spokes.push((k + 0.6 * rand(owner + ':spoke:' + k)) / count * 2 * Math.PI);
  const rows = []; let placed = 0;
  for (let i = 0; placed < n; i++) {
    const r = rowRadius(i), m = Math.floor(2 * Math.PI * r / STEP), at = [];
    for (let k = 0; k < m; k++) {
      const t = (k + (i % 2) / 2) / m * 2 * Math.PI;
      // Keep the lot clear of the spokes: half a road and half a lot, measured along the ring.
      if (spokes.some((a) => Math.abs(Math.atan2(Math.sin(t - a), Math.cos(t - a))) * r < ROAD / 2 + LOT / 2 + 1)) continue;
      at.push(t);
    }
    if (!at.length) continue;
    rows.push({ r, at }); placed += at.length;
  }
  // The outer row keeps only what it needs, spread evenly round the ring.
  const last = rows[rows.length - 1], need = n - (placed - last.at.length);
  last.at = Array.from({ length: need }, (_, k) => last.at[Math.floor(k * last.at.length / need)]);
  const rings = [];
  for (let p = 0; 2 * p + 2 < rows.length; p++) { const inner = rowRadius(2 * p + 1) + LOT / 2 + PAD; rings.push({ inner, outer: inner + ROAD }); }
  const R = rows[rows.length - 1].r + LOT / 2 + PAD; // the edge of the last row's pavement
  return { rows, rings, spokes, plaza: PLAZA, road: ROAD, R };
}

/**
 * Spots for the model of a villa. buildings: { name, stars? }[].
 * Returns { spots: Map name -> { x, z, angle }, hoods: { owner, x, z, R, plaza, road, rings, spokes }[],
 * avenues: { from: {x, z}, via: {x, z}, to: {x, z} }[], R }, where R is how far the plan reaches from 0, 0.
 */
export function modelPlan(buildings) {
  const owners = new Map();
  for (const b of buildings) { const o = ownerOf(b.name); if (!owners.has(o)) owners.set(o, []); owners.get(o).push(b); }
  const order = [...owners].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1));
  const spots = new Map(), hoods = [], avenues = [];
  for (const [owner, list] of order) {
    list.sort((a, b) => (b.stars || 0) - (a.stars || 0) || (a.name < b.name ? -1 : 1));
    const h = hoodPlan(owner, list.length), edge = h.R + h.road;
    // The first neighbourhood is the middle; each next one takes the nearest free place round it,
    // with room for an avenue between.
    let x = 0, z = 0;
    if (hoods.length) {
      const a0 = rand(owner + ':at') * 2 * Math.PI;
      search: for (let d = 0; ; d += 8) for (let k = 0; k < 24; k++) {
        const a = a0 + k / 24 * 2 * Math.PI; x = Math.cos(a) * d; z = Math.sin(a) * d;
        if (hoods.every((o) => Math.hypot(o.x - x, o.z - z) >= o.R + o.road + edge + 2 * ROAD + 8)) break search;
      }
      // An avenue to the nearest neighbourhood, bending a little on the way.
      const near = hoods.reduce((m, o) => (Math.hypot(o.x - x, o.z - z) < Math.hypot(m.x - x, m.z - z) ? o : m));
      const dx = near.x - x, dz = near.z - z, len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len, bend = (rand(owner + ':bend') - 0.5) * 0.5 * len;
      // It starts and ends in the middle of the outer roads, so it joins them without a gap.
      const r0 = h.R + h.road / 2, r1 = near.R + near.road / 2;
      const from = { x: x + ux * r0, z: z + uz * r0 }, to = { x: near.x - ux * r1, z: near.z - uz * r1 };
      avenues.push({ from, to, via: { x: (from.x + to.x) / 2 - uz * bend, z: (from.z + to.z) / 2 + ux * bend } });
    }
    let k = 0;
    for (const row of h.rows) for (const t of row.at) {
      const b = list[k++];
      spots.set(b.name, { x: x + Math.cos(t) * row.r, z: z + Math.sin(t) * row.r, angle: -(t + Math.PI / 2) });
    }
    hoods.push({ owner, x, z, ...h });
  }
  // Centre the plan on 0, 0.
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const o of hoods) { const e = o.R + o.road; x0 = Math.min(x0, o.x - e); x1 = Math.max(x1, o.x + e); z0 = Math.min(z0, o.z - e); z1 = Math.max(z1, o.z + e); }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, move = (p) => { p.x -= cx; p.z -= cz; };
  for (const s of spots.values()) move(s);
  for (const o of hoods) move(o);
  for (const a of avenues) { move(a.from); move(a.via); move(a.to); }
  return { spots, hoods, avenues, R: Math.max(x1 - x0, z1 - z0) / 2 };
}
