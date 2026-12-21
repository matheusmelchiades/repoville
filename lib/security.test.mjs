import test from 'node:test';
import assert from 'node:assert/strict';
import { HOUR, HOLD, SAMPLE_FLAW as flaw, canHold, clock, deadline, nextProtection, start, step } from './security.mjs';

const run = (...actions) => actions.reduce(step, start());
const attack = { type: 'attack', flaw }, fix = { type: 'push', version: flaw.good };
const wait = (h) => ({ type: 'wait', ms: h * HOUR }), protect = (id) => ({ type: 'protect', id });

test('a worse flaw gives less time, and protections give more', () => {
  assert.ok(deadline('critical', []) < deadline('high', []) && deadline('high', []) < deadline('medium', []));
  assert.equal(run(attack).left, 48 * HOUR);
  assert.equal(run(protect('camera'), attack).left, 72 * HOUR);
});

test('a protection counts once and only when the repo is calm', () => {
  assert.deepEqual(run(protect('camera'), protect('camera')).have, ['camera']);
  assert.deepEqual(run(attack, protect('camera')).have, []);
  assert.deepEqual(run(protect('moat')).have, []);
  assert.equal(nextProtection(run(protect('camera'))).id, 'gate');
});

test('holding the gate buys time once, and never ends the attack', () => {
  assert.equal(canHold(run(attack)), false);
  const s = run(protect('gate'), attack, { type: 'hold' });
  assert.equal(s.left, (48 + HOLD) * HOUR);
  assert.equal(s.phase, 'attack');
  assert.equal(step(s, { type: 'hold' }), s);
});

test('only the fixed version sends the intruder away', () => {
  const s = run(attack, { type: 'push', version: flaw.bad });
  assert.equal(s.phase, 'attack');
  assert.equal(s.emptyPush, true);
  assert.equal(step(s, fix).phase, 'fixed');
});

test('reputation is the speed of the answer', () => {
  assert.equal(run(attack, wait(6), fix).reputation, 'fast');
  assert.equal(run(attack, wait(30), fix).reputation, 'steady');
  assert.equal(run(attack, wait(48), fix).reputation, 'late');
});

test('when time runs out the building is invaded, and the fix still works', () => {
  const s = run(attack, wait(100));
  assert.equal(s.phase, 'invaded');
  assert.equal(s.left, 0);
  assert.equal(step(s, wait(5)).phase, 'invaded');
  const done = [fix, { type: 'done' }].reduce(step, s);
  assert.equal(done.phase, 'calm');
  assert.equal(done.reputation, 'late');
});

test('nothing happens out of turn', () => {
  const s = start();
  for (const a of [fix, wait(1), { type: 'hold' }, { type: 'done' }]) assert.equal(step(s, a), s);
});

test('clock', () => {
  assert.equal(clock(72 * HOUR), '72:00:00');
  assert.equal(clock(HOUR + 61000), '01:01:01');
  assert.equal(clock(0), '00:00:00');
});
