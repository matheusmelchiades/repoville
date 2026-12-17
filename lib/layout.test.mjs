import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spiral, ringOf } from './layout.mjs';

test('spiral fills each ring without gaps or repeats', () => {
  const seen = new Set();
  for (let n = 0; n < 121; n++) {
    const [x, y] = spiral(n);
    const key = `${x},${y}`;
    assert.ok(!seen.has(key), `repeat at ${n}`);
    seen.add(key);
    assert.equal(Math.max(Math.abs(x), Math.abs(y)), ringOf(n));
  }
  // 121 lots = rings 0..5 exactly: an 11 x 11 square.
  for (let x = -5; x <= 5; x++) for (let y = -5; y <= 5; y++) assert.ok(seen.has(`${x},${y}`));
});
test('neighbours in order are adjacent', () => {
  for (let n = 1; n < 80; n++) {
    const [a, b] = spiral(n - 1), [c, d] = spiral(n);
    if (ringOf(n) === ringOf(n - 1)) assert.equal(Math.abs(a - c) + Math.abs(b - d), 1);
  }
});
