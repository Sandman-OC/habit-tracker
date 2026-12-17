// Intent (the second-round games plan, part 9, Résumé Shuriken), from the owner's words:
// "have the shuriken stay in the centre, like when you throw pokeballs in
// pokemon go, allow clicking and spinning the shuriken to make it rotate and
// curve. One shuriken throw at a time obviously. People should be able to
// obtain max speed of the shuriken and throw. Have the speed be visually
// indicated by colours, to reflect the tier of spin. Make the effects more
// dramatic for both an increased spin speed as well as hitting the target
// with the increased spin speed."
// The plan set the numbers: a full circle adds 1.5 turns a second, up to 8;
// with no finger on it, it loses 1 turn a second each second; tiers white,
// SPIN green from 1.5, FAST blue from 3, BLAZING purple from 5, MAX crimson
// at 8; damage 1, 2, 3, 4, 6; the Ghoster has 12 health.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  circleSpin,
  drainSpin,
  fly,
  GHOSTER_HP,
  isFlickUp,
  landed,
  takeThrow,
  throwFromFlick,
  tierOf,
  type Flight,
} from '../src/effects/resume/rules.ts';

const CIRCLE = Math.PI * 2;

test('each full circle round the shuriken adds 1.5 turns a second in its direction, up to 8 either way', () => {
  assert.equal(circleSpin(0, CIRCLE), 1.5);
  assert.equal(circleSpin(0, CIRCLE / 2), 0.75);
  assert.equal(circleSpin(0, -2 * CIRCLE), -3);
  // Six circles would make 9: held at 8.
  assert.equal(circleSpin(0, 6 * CIRCLE), 8);
  assert.equal(circleSpin(0, -6 * CIRCLE), -8);
  // Circling against a clockwise 3 slows it, then turns it round.
  assert.equal(circleSpin(3, -CIRCLE), 1.5);
  assert.equal(circleSpin(3, -3 * CIRCLE), -1.5);
});

test('lifted, it keeps spinning and loses 1 turn a second each second, stopping at 0', () => {
  assert.equal(drainSpin(8, 0.5), 7.5);
  assert.equal(drainSpin(-5, 2), -3);
  assert.equal(drainSpin(1.5, 3), 0);
  assert.equal(drainSpin(-1, 3), 0);
});

test('the spin picks the colour tier: white, SPIN green at 1.5, FAST blue at 3, BLAZING purple at 5, MAX crimson at 8', () => {
  const at = (s: number) => [tierOf(s).name, tierOf(s).word, tierOf(s).colour.toString(16)];
  assert.deepEqual(at(0), ['none', '', 'ffffff']);
  assert.deepEqual(at(1.49), ['none', '', 'ffffff']);
  assert.deepEqual(at(1.5), ['spin', 'SPIN', '3dff6e']);
  assert.deepEqual(at(2.99), ['spin', 'SPIN', '3dff6e']);
  assert.deepEqual(at(3), ['fast', 'FAST', '3d9bff']);
  assert.deepEqual(at(5), ['blazing', 'BLAZING', 'b24dff']);
  assert.deepEqual(at(7.99), ['blazing', 'BLAZING', 'b24dff']);
  assert.deepEqual(at(8), ['max', 'MAX', 'ff1f3d']);
  // Anticlockwise spins sit in the same tiers.
  assert.deepEqual(at(-8), ['max', 'MAX', 'ff1f3d']);
  assert.deepEqual(at(-3.2), ['fast', 'FAST', '3d9bff']);
});

test('circling at 2.5 circles a second reaches MAX within 3 seconds', () => {
  // A finger circling at 2.5 a second, stepped at 60 frames a second, as the game reads it.
  const step = 1 / 60;
  let spin = 0;
  let t = 0;
  while (tierOf(spin).name !== 'max' && t < 10) {
    spin = circleSpin(spin, 2.5 * CIRCLE * step);
    t += step;
  }
  assert.equal(tierOf(spin).name, 'max');
  // 8 / (2.5 x 1.5) is 2.13 seconds.
  assert.ok(t <= 3, `took ${t.toFixed(2)} s`);
  assert.ok(Math.abs(t - 8 / 3.75) < 2 * step, `took ${t.toFixed(2)} s`);
});

/** Where a straight-up throw from (0, 0) with `spin` is after `seconds`, at 120 steps a second. */
function sideAfter(spin: number, seconds: number): number {
  let f: Flight = { x: 0, y: 0, vx: 0, vy: -1500, spin };
  for (let i = 0; i < seconds * 120; i++) f = fly(f, 1 / 120);
  return f.x;
}

test('spin bends the flight: clockwise to the right, anticlockwise to the left, further the faster it spins', () => {
  assert.equal(sideAfter(0, 0.25), 0);
  const spinRight = sideAfter(1.5, 0.25);
  const fastRight = sideAfter(3, 0.25);
  const maxRight = sideAfter(8, 0.25);
  assert.ok(spinRight > 0);
  assert.ok(fastRight > spinRight);
  assert.ok(maxRight > fastRight);
  // At MAX it bends a long way: over 80 units sideways in a quarter second (the Ghoster is 96 wide).
  assert.ok(maxRight > 80, `${maxRight}`);
  assert.ok(sideAfter(-3, 0.25) < 0);
  assert.equal(sideAfter(-8, 0.25), -maxRight);
});

test('damage grows with the tier: 1, 2, 3, 4 and 6, against the Ghoster\'s 12 health', () => {
  assert.deepEqual([0, 1.5, 3, 5, 8].map((s) => tierOf(s).damage), [1, 2, 3, 4, 6]);
  assert.equal(GHOSTER_HP, 12);
  // Two MAX throws shred it; twelve unspun ones do too.
  assert.equal(GHOSTER_HP / tierOf(8).damage, 2);
  assert.equal(GHOSTER_HP / tierOf(0).damage, 12);
});

test('hits grow with the tier: Light for white, Heavy for SPIN and FAST, Heavy and a crack for BLAZING, the Finisher for MAX', () => {
  assert.deepEqual([0, 1.5, 3, 5, 8].map((s) => tierOf(s).hit), ['light', 'heavy', 'heavy', 'heavy-crack', 'finisher']);
});

test('one throw at a time: the shuriken in hand flies with its spin, and the next is ready only after it lands', () => {
  const first = takeThrow({ ready: true, spin: 8 });
  assert.ok(first);
  assert.equal(first.spin, 8);
  assert.equal(takeThrow(first.hand), null);
  const next = takeThrow(landed());
  assert.ok(next);
  assert.equal(next.spin, 0);
});

test('a flick throws along its own line, its speed held between 900 and 2300 units a second', () => {
  // 120 up and 50 right in 0.1 s is 1300 units a second along a 5-12-13 line: kept as it is.
  assert.deepEqual(throwFromFlick(50, -120, 0.1), { vx: 500, vy: -1200 });
  const fast = throwFromFlick(50, -120, 0.02);
  assert.deepEqual({ vx: Math.round(fast.vx), vy: Math.round(fast.vy) }, { vx: 885, vy: -2123 });
  assert.deepEqual(throwFromFlick(0, -60, 0.2), { vx: 0, vy: -900 });
  // A tap throws straight up at 1500.
  assert.deepEqual(throwFromFlick(0, 0, 0.05), { vx: 0, vy: -1500 });
});

test('lifting a finger after circling throws only when the last stroke rises fast; a sideways or slow lift does not', () => {
  assert.equal(isFlickUp(10, -60, 0.05), true);
  assert.equal(isFlickUp(60, -10, 0.05), false);
  assert.equal(isFlickUp(0, 40, 0.05), false);
  assert.equal(isFlickUp(0, -10, 0.1), false);
});
