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
test('code size drives the size of every type', () => {
  for (const kind of ['casa', 'sobrado', 'predio', 'arranha']) {
    const tiny = form({ name: 'a/b', kind, stars: 6000, size: 30 }), huge = form({ name: 'a/b', kind, stars: 6000, size: 2000000 });
    assert.ok(huge.w > tiny.w + 3, kind + ' footprint');
    assert.ok(huge.floors > tiny.floors, kind + ' floors');
  }
  const c = (size) => form({ name: 'a/b', kind: 'condominio', size });
  assert.ok(c(2000000).blocks > c(30).blocks && Math.max(...c(2000000).heights) > Math.max(...c(30).heights));
});
test('a big unpopular repo is bigger than a small popular one', () => {
  const big = form({ name: 'a/b', kind: 'predio', stars: 10, contributors: 6, size: 1500000 });
  const small = form({ name: 'a/b', kind: 'predio', stars: 4000, contributors: 6, size: 80 });
  assert.ok(big.floors > small.floors && big.w > small.w);
});
test('houses stay small: at most 3 floors', () => {
  assert.ok(f({ size: 5000000, stars: 1000 }).floors <= 3);
});
test('apartment floors 3..22', () => {
  const a = form({ name: 'a/b', kind: 'predio', contributors: 5, size: 20 }).floors;
  const b = form({ name: 'a/b', kind: 'predio', contributors: 400, size: 3000000, stars: 5000 }).floors;
  assert.ok(a >= 3 && b === 22);
});
test('skyscrapers 10..44 floors, log scale', () => {
  const s = (stars) => form({ name: 'a/b', kind: 'arranha', stars }).floors; // no size: popularity only
  assert.ok(s(5000) === 10 && s(400000) === 44 && s(80000) < s(300000) - 3);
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
      assert.ok(x.w <= 13 && (x.d || 0) <= 13, kind);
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

test('source code size wins over the raw repo size', () => {
  const pngs = form({ name: 'a/b', kind: 'casa', size: 900000, code: 12 }); // tiny code, huge assets
  const real = form({ name: 'a/b', kind: 'casa', size: 900000, code: 300000 });
  assert.ok(pngs.w < real.w);
});
