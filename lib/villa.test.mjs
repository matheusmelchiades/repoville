import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hull } from './villa.mjs';

test('hull keeps the corners and drops what is inside', () => {
  const h = hull([{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 1, z: 1 }, { x: 2, z: 2 }, { x: 0, z: 2 }]);
  assert.equal(h.length, 4);
  assert.ok(!h.some((p) => p.x === 1 && p.z === 1));
});
test('hull of one or two points is those points', () => {
  assert.equal(hull([{ x: 1, z: 1 }]).length, 1);
});
