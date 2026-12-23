import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modelPlan, hoodPlan, ownerOf } from './villa.mjs';

const villa = (counts) => Object.entries(counts).flatMap(([o, n]) => [...Array(n)].map((_, i) => ({ name: `${o}/r${i}`, stars: i })));

test('every building gets its own spot, and no two stand on each other', () => {
  for (const counts of [{ me: 1 }, { me: 7 }, { apache: 77, contributte: 49 }, { a: 3, b: 30, c: 12, d: 150 }]) {
    const list = villa(counts), { spots } = modelPlan(list);
    assert.equal(spots.size, list.length);
    const all = [...spots.values()];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++)
      assert.ok(Math.hypot(all[i].x - all[j].x, all[i].z - all[j].z) > 14, `spots ${i} and ${j} overlap in ${JSON.stringify(counts)}`);
  }
});

test('each owner is one neighbourhood round its square, the biggest repo nearest the square', () => {
  const { spots, hoods } = modelPlan(villa({ apache: 77, contributte: 49 }));
  assert.deepEqual(hoods.map((h) => h.owner), ['apache', 'contributte']);
  for (const [name, s] of spots) {
    const h = hoods.find((o) => o.owner === ownerOf(name)), d = Math.hypot(s.x - h.x, s.z - h.z);
    assert.ok(d > h.plaza + h.road && d < h.R, `${name} inside its neighbourhood`);
  }
  for (const h of hoods) {
    const d = (n) => Math.hypot(spots.get(n).x - h.x, spots.get(n).z - h.z);
    const best = d(`${h.owner}/r${h.owner === 'apache' ? 76 : 48}`), worst = d(`${h.owner}/r0`);
    assert.ok(best < worst, `${h.owner}: the biggest stands nearer the square`);
  }
});

test('no lot sits on a spoke or a ring road, and neighbourhoods keep room for an avenue', () => {
  const { spots, hoods, avenues } = modelPlan(villa({ a: 120, b: 60, c: 10 }));
  for (const [name, s] of spots) {
    const h = hoods.find((o) => o.owner === ownerOf(name)), r = Math.hypot(s.x - h.x, s.z - h.z), t = Math.atan2(s.z - h.z, s.x - h.x);
    for (const ring of h.rings) assert.ok(r + 8 <= ring.inner + 0.01 || r - 8 >= ring.outer - 0.01, `${name} clear of a ring road`);
    for (const a of h.spokes) assert.ok(Math.abs(Math.atan2(Math.sin(t - a), Math.cos(t - a))) * r >= 13, `${name} clear of a spoke`);
  }
  for (let i = 0; i < hoods.length; i++) for (let j = i + 1; j < hoods.length; j++) {
    const p = hoods[i], q = hoods[j];
    assert.ok(Math.hypot(p.x - q.x, p.z - q.z) >= p.R + p.road + q.R + q.road + 20, 'room between neighbourhoods');
  }
  assert.equal(avenues.length, hoods.length - 1);
  for (const a of avenues) for (const end of [a.from, a.to])
    assert.ok(hoods.some((h) => Math.abs(Math.hypot(end.x - h.x, end.z - h.z) - (h.R + h.road / 2)) < 0.01), 'an avenue ends on an outer road');
});

test('the same villa always gets the same plan, and a bigger one more rings', () => {
  const a = modelPlan(villa({ me: 40, org: 9 })), b = modelPlan(villa({ me: 40, org: 9 }));
  assert.deepEqual([...a.spots], [...b.spots]);
  assert.ok(hoodPlan('x', 200).R > hoodPlan('x', 20).R);
});
