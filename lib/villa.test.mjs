import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modelPlan, ownerOf } from './villa.mjs';
test('the model puts each owner in a block of its own, biggest in the middle, nobody on top of anyone', () => {
  const list = [...Array(10)].map((_, i) => ({ name: `me/r${i}`, stars: i })).concat([...Array(4)].map((_, i) => ({ name: `org/r${i}`, stars: i })));
  const { spots, blocks } = modelPlan(list);
  assert.equal(spots.size, 14);
  assert.deepEqual(blocks.map((b) => b.owner), ['me', 'org']);
  const at = [...spots.values()].map((s) => `${s.x},${s.z}`);
  assert.equal(new Set(at).size, 14);
  const mid = blocks[0], best = spots.get('me/r9');
  assert.ok(Math.hypot(best.x - mid.x, best.z - mid.z) <= 11 * Math.SQRT2);
  for (const [name, s] of spots) {
    const b = blocks.find((k) => k.owner === ownerOf(name));
    assert.ok(Math.abs(s.x - b.x) < b.w / 2 && Math.abs(s.z - b.z) < b.d / 2, `${name} inside its block`);
  }
  assert.ok(Math.abs(blocks[0].x - blocks[0].w / 2 + blocks[1].x + blocks[1].w / 2) < 1e-9, 'centred');
});
