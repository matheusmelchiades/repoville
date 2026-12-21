import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LOT, lotAt, piecesFor, piecesUpTo } from './layout.mjs';

const N = 15000;
const first = Array.from({ length: 300 }, (_, n) => ({ ...lotAt(n) })); // read before the plan grows
const lots = Array.from({ length: N }, (_, n) => lotAt(n));
const corners = (l) => { const c = Math.cos(l.angle) * LOT / 2, s = Math.sin(l.angle) * LOT / 2; return [[c + s, c - s], [c - s, -s - c], [-c - s, s - c], [s - c, s + c]].map(([x, z]) => [l.x + x, l.z + z]); };
// Two rotated squares are apart when some side direction separates them.
const apart = (a, b) => [a.angle, a.angle + Math.PI / 2, b.angle, b.angle + Math.PI / 2].some((t) => {
  const on = (l) => corners(l).map(([x, z]) => x * Math.cos(t) - z * Math.sin(t)), p = on(a), q = on(b);
  return Math.max(...p) <= Math.min(...q) + 1e-6 || Math.max(...q) <= Math.min(...p) + 1e-6;
});

test('a lot never moves when the city grows', () => {
  first.forEach((l, n) => assert.deepEqual({ ...lotAt(n) }, l));
});
test('lots never overlap', () => {
  const grid = new Map();
  lots.forEach((l, n) => {
    const gx = Math.floor(l.x / 24), gz = Math.floor(l.z / 24);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const m of grid.get(`${gx + i},${gz + j}`) || []) assert.ok(apart(l, lots[m]), `lots ${m} and ${n} overlap`);
    grid.set(`${gx},${gz}`, [...(grid.get(`${gx},${gz}`) || []), n]);
  });
});
test('plazas and parks stay clear of lots', () => {
  for (const p of piecesUpTo(piecesFor(N - 1))) {
    if (p.kind === 'park') assert.equal(p.lots.length, 0);
    if (p.kind === 'plaza') for (const l of lots) assert.ok(Math.hypot(l.x - p.x, l.z - p.z) > p.road + LOT / 2);
  }
});
test('the city grows as a compact disc', () => {
  for (const n of [100, 500, 3500, N]) {
    const far = Math.max(...lots.slice(0, n).map((l) => Math.hypot(l.x, l.z)));
    assert.ok((Math.PI * far * far) / n < 1100 + 60000 / n, `${n} lots reach ${Math.round(far)}`);
  }
});
test('districts have their own angle and blocks their own size', () => {
  const quarter = Math.PI / 2, angles = new Set(lots.slice(0, 3500).map((l) => Math.round((((l.angle % quarter) + quarter) % quarter) * 20)));
  assert.ok(angles.size >= 8);
  assert.ok(new Set(piecesUpTo(300).map((p) => p.lots.length)).size >= 6);
});
test('newcomers spread over the area being built, whose streets are already there', () => {
  let near = 0;
  for (let n = 12000; n < 12480; n++) {
    assert.ok(lotAt(n).piece < piecesFor(n));
    const a = lotAt(n), b = lotAt(n + 1); if (Math.hypot(a.x - b.x, a.z - b.z) < 2 * LOT) near++;
  }
  assert.ok(near < 48, `${near} of 480 landed next door to the one before`);
});
