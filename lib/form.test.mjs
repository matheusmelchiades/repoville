import test from 'node:test';
import assert from 'node:assert/strict';
import { form } from './form.mjs';

const f = (o) => form({ name: 'a/b', kind: 'casa', ...o });

test('same repo, same building', () => {
  assert.deepEqual(f({ name: 'x/y', stars: 10 }), f({ name: 'x/y', stars: 10 }));
});
test('similar repos get different variants', () => {
  const names = Array.from({ length: 40 }, (_, i) => `user${i}/app`);
  const roofs = new Set(names.map((n) => f({ name: n }).roof));
  assert.ok(roofs.size >= 3);
});
test('houses grow with stars but stay houses', () => {
  const small = f({ stars: 2 }), big = f({ stars: 250 });
  assert.ok(big.w > small.w && big.floors >= small.floors && big.floors <= 2);
});
test('apartment floors follow the team, 3..15', () => {
  const a = form({ name: 'a/b', kind: 'predio', contributors: 5 }).floors;
  const b = form({ name: 'a/b', kind: 'predio', contributors: 400 }).floors;
  assert.ok(a >= 3 && b <= 15 && b > a);
});
test('skyscrapers 12..36 floors, log scale', () => {
  const s = (stars) => form({ name: 'a/b', kind: 'arranha', stars }).floors;
  assert.ok(s(5000) === 12 && s(400000) === 36 && s(50000) > 20 && s(50000) < 30);
  assert.ok(s(80000) < s(300000) - 3, 'top repos still differ in height');
});
test('condo blocks follow packages, 2..6', () => {
  const c = (packages) => form({ name: 'a/b', kind: 'condominio', packages });
  assert.equal(c(1).blocks, 2);
  assert.equal(c(200).blocks, 6);
  assert.equal(c(200).heights.length, 6);
});
test('footprints fit the lot', () => {
  for (const kind of ['casa', 'sobrado', 'predio', 'arranha'])
    for (const stars of [0, 100, 1e6]) {
      const x = form({ name: 'z/z', kind, stars, contributors: 1000, size: 5e6 });
      assert.ok(x.w <= 12 && (x.d || 0) <= 12, kind);
    }
});

test('towers spread across silhouettes, tones and rhythms', () => {
  const fs = Array.from({ length: 60 }, (_, i) => form({ name: `org${i}/tool${i * 7}`, kind: 'arranha', stars: 20000 }));
  for (const k of ['shape', 'tone', 'rhythm', 'glass']) assert.ok(new Set(fs.map((x) => x[k])).size >= 3, k);
});

test('language picks the material', () => {
  assert.equal(form({ name: 'a/b', kind: 'casa', language: 'Ruby' }).tone, 'terracotta');
  assert.equal(form({ name: 'c/d', kind: 'casa', language: 'Go' }).tone, 'steel');
});
