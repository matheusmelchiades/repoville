// The city plan: lot n -> a spot on the ground. Pure and deterministic, and lot n never moves
// when the city grows.
//
// The land is split into districts (Voronoi cells around jittered points) and a long diagonal
// avenue cuts through them. Each district lines its blocks up with one of its own avenues, so
// every neighbourhood has its own angle and the avenues between them are diagonal. Blocks vary
// in length and depth. What the grid can't fill becomes green, and some corners are plazas.
import { hash } from './form.mjs';

export const LOT = 16;
const DISTRICT = 330; // distance between district centres
const GAP = 2, CURB = 1.5, STREET = 8, AVENUE = 14;
const STEP = LOT + GAP;
const SITE = 120; // lots open for building at a time; a newcomer gets any of them
const RING = 72; // lots are handed out ring by ring, and around each ring
const CENTRE_R = 30, PLAZA_R = 20, PLAZA_ROAD = 8;
const DIAGONAL = 0.62; // angle of the long avenue through the centre

// 0..1 from any key.
const rand = (...key) => {
  let h = hash(key.join(':'));
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// ---------- polygons: convex lists of { x, z, id }, id naming the side that starts there ----------
// Keep the part where nx * x + nz * z <= c.
function clip(poly, nx, nz, c, id) {
  const out = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length], da = nx * a.x + nz * a.z - c, db = nx * b.x + nz * b.z - c;
    if (da <= 0) out.push(a);
    if (da <= 0 !== db <= 0) { const t = da / (da - db); out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, id: da <= 0 ? id : a.id }); }
  });
  return out;
}
function centroid(poly) {
  let a = 0, x = 0, z = 0;
  poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], k = p.x * q.z - q.x * p.z; a += k; x += (p.x + q.x) * k; z += (p.z + q.z) * k; });
  return { x: x / (3 * a), z: z / (3 * a), area: Math.abs(a / 2) };
}
// Outward half-planes of a convex polygon.
function sides(poly) {
  const m = centroid(poly);
  return poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length], len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    let nx = (b.z - a.z) / len, nz = (a.x - b.x) / len;
    if (nx * (m.x - a.x) + nz * (m.z - a.z) > 0) { nx = -nx; nz = -nz; }
    return { nx, nz, c: nx * a.x + nz * a.z, len, id: a.id };
  }).filter((s) => s.len > 1e-6); // cutting exactly through a corner leaves an empty side
}
const inset = (poly, d) => sides(poly).reduce((p, s) => (p.length ? clip(p, s.nx, s.nz, s.c - d, s.id) : p), poly);
const contains = (half, x, z, pad = 0) => half.every((s) => s.nx * x + s.nz * z <= s.c - pad);

// ---------- districts ----------
const site = (i, j) => {
  if (!i && !j) return { x: 0, z: 0 };
  return { x: (i + (j & 1) / 2 + (rand('x', i, j) - 0.5) * 0.7) * DISTRICT, z: (j * 0.9 + (rand('z', i, j) - 0.5) * 0.7) * DISTRICT };
};
const cells = new Map();
function cell(i, j) {
  const key = `${i},${j}`;
  if (cells.has(key)) return cells.get(key);
  const s = site(i, j), R = 2 * DISTRICT;
  let poly = [[-R, -R], [R, -R], [R, R], [-R, R]].map(([x, z]) => ({ x: s.x + x, z: s.z + z, id: '' }));
  for (let a = i - 3; a <= i + 3; a++) for (let b = j - 3; b <= j + 3; b++) {
    if (a === i && b === j) continue;
    const o = site(a, b), nx = o.x - s.x, nz = o.z - s.z;
    poly = clip(poly, nx, nz, (o.x ** 2 + o.z ** 2 - s.x ** 2 - s.z ** 2) / 2, `${a},${b}`);
  }
  // Some corners where avenues meet become plazas. The three districts sharing the corner name
  // it the same way, so they agree.
  const plazas = poly.map((p, k) => {
    const id = [key, p.id, poly[(k + poly.length - 1) % poly.length].id].sort().join('|');
    return { x: p.x, z: p.z, r: PLAZA_R, id, rank: rand('plaza', id) };
  }).filter((p) => p.rank < 0.45);
  if (!i && !j) plazas.push({ x: 0, z: 0, r: CENTRE_R, id: 'centre', rank: -1 });
  const c = { poly, plazas }; cells.set(key, c); return c;
}
function plazasNear(i, j) {
  const all = new Map();
  for (let a = i - 2; a <= i + 2; a++) for (let b = j - 2; b <= j + 2; b++) for (const p of cell(a, b).plazas) all.set(p.id, p);
  const list = [...all.values()];
  return list.filter((p) => !list.some((o) => o.rank < p.rank && Math.hypot(o.x - p.x, o.z - p.z) < 110));
}

// ---------- blocks ----------
const LENGTHS = [2, 3, 3, 4, 4, 5, 6, 8];
function district(i, j) {
  const { poly } = cell(i, j), plazas = plazasNear(i, j), out = [];
  const nx = -Math.sin(DIAGONAL), nz = Math.cos(DIAGONAL);
  [clip(poly, nx, nz, 0, 'diagonal'), clip(poly, -nx, -nz, 0, 'diagonal')].forEach((part, half) => {
    if (part.length > 2 && centroid(part).area > 400) out.push(...quarter(part, plazas, `${i},${j},${half}`));
  });
  for (const p of cell(i, j).plazas) if (plazas.includes(p)) out.push(plazaPiece(p));
  return out;
}
function quarter(part, plazas, key) {
  const land = inset(part, AVENUE / 2); if (land.length < 3) return [];
  const half = sides(land), longest = Math.max(...half.map((s) => s.len));
  const long = half.filter((s) => s.len > longest * 0.55), main = long[Math.floor(rand('side', key) * long.length)];
  // Local axes: v points inland from the chosen avenue, u runs along it.
  const vx = -main.nx, vz = -main.nz, ux = vz, uz = -vx, v0 = -main.c, angle = Math.atan2(-uz, ux);
  const at = (u, v) => ({ x: ux * u + vx * (v + v0), z: uz * u + vz * (v + v0) });
  const us = land.map((p) => ux * p.x + uz * p.z), vs = land.map((p) => vx * p.x + vz * p.z - v0);
  const u0 = Math.min(...us), u1 = Math.max(...us), v1 = Math.max(...vs);
  const rect = (from, a, b, c, d) => { let p = clip(from, ux, uz, b, 'b'); p = clip(p, -ux, -uz, -a, 'a'); p = clip(p, vx, vz, d + v0, 'd'); return clip(p, -vx, -vz, -(c + v0), 'c'); };
  const near = plazas.filter((p) => part.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < 2 * DISTRICT));
  const free = (x, z, pad) => near.every((p) => Math.hypot(p.x - x, p.z - z) > p.r + PLAZA_ROAD + pad);
  const aligned = rand('aligned', key) < 0.4; // cross streets run straight through, or stop at each street
  const out = [];
  for (let v = 0, row = 0; v < v1; row++) {
    const rows = rand('depth', key, row) < 0.2 ? 1 : 2, depth = rows * STEP - GAP + 2 * CURB, line = aligned ? 0 : row;
    let u = u0 - rand('shift', key, line) * 60;
    for (let col = 0; u < u1; col++) {
      const id = `${key},${row},${col}`, n = LENGTHS[Math.floor(rand('length', key, line, col) * LENGTHS.length)];
      const length = n * STEP - GAP + 2 * CURB, pad = rect(land, u, u + length, v, v + depth);
      if (pad.length > 2) {
        const c = centroid(pad);
        if (c.area > 25) out.push(block({ id, u, v, n, rows, depth, length, pad, c }));
      }
      u += length + STREET;
    }
    v += depth + STREET;
  }
  return out;

  function block({ id, u, v, n, rows, depth, length, pad, c }) {
    const park = rand('park', id) < 0.05, lots = [], trees = [];
    for (let a = 0; a < n && !park; a++) for (let b = 0; b < rows; b++) {
      const lu = u + CURB + a * STEP + LOT / 2, lv = v + CURB + b * STEP + LOT / 2, h = LOT / 2, p = at(lu, lv);
      const fits = [[-h, -h], [h, -h], [h, h], [-h, h]].every(([x, z]) => { const q = at(lu + x, lv + z); return contains(half, q.x, q.z); });
      if (!fits || !free(p.x, p.z, h * Math.SQRT2)) continue;
      // Fronts (+z of the building) face a street: the long one, or the side one on some corners.
      const end = (a === 0 || a === n - 1) && rand('corner', id, a, b) < 0.4;
      const turn = end ? (a === 0 ? -1 : 1) : b === rows - 1 && (rows === 2 || rand('front', id, a) < 0.5) ? 0 : 2;
      lots.push({ x: p.x, z: p.z, angle: angle + (turn * Math.PI) / 2 });
    }
    const edge = sides(pad), whole = lots.length === n * rows;
    const tree = (p, s) => { if (contains(edge, p.x, p.z, 0.7) && free(p.x, p.z, 1)) trees.push({ x: p.x, z: p.z, s }); };
    if (lots.length) for (let a = 1; a < n; a++) for (const side of [0.9, depth - 0.9]) if (rand('street', id, a, side) < 0.45) tree(at(u + CURB + a * STEP - GAP / 2, v + side), 0.8);
    if (!whole) for (let k = 0; k < Math.min(26, (length * depth) / 55); k++) {
      const p = at(u + rand('tu', id, k) * length, v + rand('tv', id, k) * depth);
      if (lots.every((l) => Math.hypot(l.x - p.x, l.z - p.z) > 12.5)) tree(p, 0.8 + rand('ts', id, k) * 0.8);
    }
    const m = STREET + AVENUE / 2 + 6; // reaches past slivers too thin to be a block
    return { kind: lots.length ? 'block' : 'park', id, x: c.x, z: c.z, r: 0, pad, road: rect(part, u - m, u + length + m, v - m, v + depth + m), green: !whole, lots, trees };
  }
}
function plazaPiece({ x, z, r, id }) {
  const n = Math.round(r / 2.2), trees = [];
  for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; trees.push({ x: x + Math.cos(a) * r * 0.76, z: z + Math.sin(a) * r * 0.76, s: 1 + rand('pt', id, k) * 0.5 }); }
  return { kind: 'plaza', id, x, z, r, road: r + PLAZA_ROAD, centre: id === 'centre', lots: [], trees };
}

// ---------- the order the city fills in ----------
// Everything inside `reach` is known, so a longer plan always starts with the shorter one.
const districts = new Map(); // kept, so a longer plan only works out what is new
let plan = { reach: 0, pieces: [], lots: [] };
function extend() {
  const reach = plan.reach ? plan.reach * 2 : RING * 8, span = Math.ceil((reach + 2 * DISTRICT) / (DISTRICT * 0.9)), all = [];
  for (let i = -span - 1; i <= span + 1; i++) for (let j = -span; j <= span; j++) {
    const s = site(i, j); if (Math.hypot(s.x, s.z) < reach + 1.5 * DISTRICT) {
      const key = `${i},${j}`; if (!districts.has(key)) districts.set(key, district(i, j));
      all.push(...districts.get(key));
    }
  }
  const pieces = all.map((p) => ({ p, ring: Math.floor(Math.hypot(p.x, p.z) / RING), a: Math.atan2(p.z, p.x) }))
    .filter((e) => (e.ring + 1) * RING <= reach)
    .sort((a, b) => a.ring - b.ring || a.a - b.a || (a.p.id < b.p.id ? -1 : 1)).map((e) => e.p);
  const lots = [];
  pieces.forEach((p, i) => p.lots.forEach((l) => { l.piece = i; lots.push(l); }));
  // The edge of the city is a building site of SITE lots. Newcomers land all over it, in a
  // fixed random order, and the next site opens when it is full. An incomplete last site is
  // dropped, because its order would change once the plan grows.
  lots.length -= lots.length % SITE;
  for (let from = 0; from < lots.length; from += SITE) for (let k = SITE - 1; k > 0; k--) {
    const a = from + k, b = from + Math.floor(rand('lot', from, k) * (k + 1)); [lots[a], lots[b]] = [lots[b], lots[a]];
  }
  plan = { reach, pieces, lots };
}

export function lotAt(n) {
  while (n >= plan.lots.length) extend();
  return plan.lots[Math.max(0, n)];
}
/** How many pieces to lay out for lot n: all those of the site it is in. */
export function piecesFor(n) {
  const from = Math.floor(n / SITE) * SITE; let last = 0;
  for (let k = 0; k < SITE; k++) last = Math.max(last, lotAt(from + k).piece);
  return last + 1;
}
/** The first `count` blocks, parks and plazas, in the order the city reaches them. */
export function piecesUpTo(count) {
  while (count > plan.pieces.length) extend();
  return plan.pieces.slice(0, count);
}
