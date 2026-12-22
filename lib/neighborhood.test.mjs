import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lotAt, LOT } from './layout.mjs';
import { chooseLot, groupByOwner, keeper, ownerOf, take, walkOrder } from './neighborhood.mjs';

const gap = (a, b) => { const p = lotAt(a), q = lotAt(b); return Math.hypot(p.x - q.x, p.z - q.z); };
const range = (n) => Array.from({ length: n }, (_, k) => k);
const place = (name, city) => { const t = new Set(city.map((b) => b.lot)); return chooseLot(name, city, (k) => t.has(k), city.reduce((e, b) => Math.max(e, b.lot + 1), 0)); };
// A city where every repo has its own owner, except those given.
const cityOf = (n, owned = {}) => range(n).map((lot) => ({ name: `${owned[lot] || 'solo' + lot}/r${lot}`, lot }));

test('the owner is the part before the slash, in any case', () => {
  assert.equal(ownerOf('Apache/Kafka'), 'apache');
});

test('a newcomer with no repos in the city takes the first free lot', () => {
  assert.equal(place('new/one', cityOf(500)), 500);
  assert.equal(place('new/one', cityOf(4).filter((b) => b.lot !== 2)), 2);
});

test("a newcomer takes the free lot closest to its owner's repos", () => {
  const city = cityOf(3000, { 2990: 'acme' }), k = place('acme/two', city);
  assert.ok(k >= 3000);
  assert.equal(gap(2990, k), Math.min(...range(240).map((i) => gap(2990, 3000 + i))));
});

test('a lot kept for a neighborhood goes to its owner, and no one else', () => {
  const near = range(3000).filter((k) => k !== 1500).sort((a, b) => gap(a, 1500) - gap(b, 1500)).slice(0, 2);
  const city = cityOf(3000, { [near[0]]: 'acme', [near[1]]: 'acme' }).filter((b) => b.lot !== 1500);
  assert.equal(keeper(city)(1500), 'acme');
  assert.equal(place('acme/three', city), 1500);
  assert.equal(place('other/one', city), 3000);
});

test('a store counter remembers the lots it skipped', () => {
  assert.deepEqual(take(10, [], 10), { nextLot: 11, holes: [] });
  let m = take(10, [], 13);
  assert.deepEqual(m, { nextLot: 14, holes: [10, 11, 12] });
  m = take(m.nextLot, m.holes, 11);
  assert.deepEqual(m, { nextLot: 14, holes: [10, 12] });
});

test('walking the city meets every lot once, each next to the one before', () => {
  const order = walkOrder(range(2400));
  assert.deepEqual([...order].sort((a, b) => a - b), range(2400));
  const steps = order.slice(1).map((k, i) => gap(order[i], k)).sort((a, b) => a - b);
  assert.ok(steps[Math.floor(steps.length * 0.9)] < 3 * LOT, 'most steps are to a lot nearby');
  // 76 lots fit in a patch not much wider than a disc of that many lots
  const pts = order.slice(1000, 1076).map(lotAt), cx = pts.reduce((a, p) => a + p.x, 0) / 76, cz = pts.reduce((a, p) => a + p.z, 0) / 76;
  assert.ok(Math.max(...pts.map((p) => Math.hypot(p.x - cx, p.z - cz))) < 320);
});

test("owners' repos end up together, with room kept among them", () => {
  const repos = range(1200).map((lot) => ({ name: `${lot % 40 < 3 ? ['a', 'b', 'c'][lot % 40] : 'solo' + lot}/r${lot}`, lot, stars: lot }));
  const moved = groupByOwner(repos), lots = [...moved.values()];
  assert.equal(new Set(lots).size, 1200, 'no two on one lot');
  assert.ok(Math.max(...lots) < 1200 + 3 * 6, 'the city stays as compact');
  const placed = repos.map((r) => ({ name: r.name, lot: moved.get(r.name) })), kept = keeper(placed), free = range(1218).filter((k) => !lots.includes(k));
  for (const o of ['a', 'b', 'c']) {
    const mine = repos.filter((r) => ownerOf(r.name) === o);
    const spots = mine.map((r) => moved.get(r.name)), order = walkOrder([...lots, ...free]), at = spots.map((k) => order.indexOf(k)).sort((x, y) => x - y);
    assert.ok(at[at.length - 1] - at[0] <= mine.length + 6, `${o} is one run of lots, with a few empty ones in it`);
    assert.equal(moved.get(mine.sort((x, y) => y.stars - x.stars)[0].name), order[at[0]], 'biggest first');
    assert.ok(free.filter((k) => kept(k) === o).length >= 3, `${o} has room to grow`);
  }
});
