// Intent (HAT-41 plan, Eat within diet piece): Craving Cutter. The Craving
// hurls burgers, fries and doughnuts at your plate; swipe through each to cut
// it into two halves; ten cuts and the Craving deflates and pops, then puffs
// back up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterCut, cutsThrough, isSlash, junkAt, lob, partVelocities } from '../src/effects/diet/rules.ts';

test('a swipe cuts a piece its line passes through, even when its two samples land either side of it', () => {
  // A piece at (100, 100), radius 26. A step from (60, 100) to (140, 100) has both ends 40 away but crosses the centre.
  assert.equal(cutsThrough({ x: 60, y: 100 }, { x: 140, y: 100 }, { x: 100, y: 100 }, 26), true);
  // The same step 20 units lower still passes within 26.
  assert.equal(cutsThrough({ x: 60, y: 120 }, { x: 140, y: 120 }, { x: 100, y: 100 }, 26), true);
  // 30 units lower misses.
  assert.equal(cutsThrough({ x: 60, y: 130 }, { x: 140, y: 130 }, { x: 100, y: 100 }, 26), false);
  // A step that stops short of the piece misses, though its line, carried on, would hit.
  assert.equal(cutsThrough({ x: 0, y: 100 }, { x: 50, y: 100 }, { x: 100, y: 100 }, 26), false);
});

test('a resting or dragging finger cuts nothing; a swipe does', () => {
  // 40 units in 0.1 s is 400 a second: a drag.
  assert.equal(isSlash({ x: 0, y: 0 }, { x: 40, y: 0 }, 0.1), false);
  // 30 and 40 make 50 units in 0.1 s, 500 a second: a swipe.
  assert.equal(isSlash({ x: 0, y: 0 }, { x: 30, y: 40 }, 0.1), true);
  assert.equal(isSlash({ x: 5, y: 5 }, { x: 5, y: 5 }, 0.016), false);
});

test('the two halves part sideways from the cut, one to each side', () => {
  // A piece falling straight down at 200, cut by a swipe to the right: the halves part up and down from it, 140 each way.
  assert.deepEqual(partVelocities({ x: 0, y: 200 }, { x: 80, y: 0 }), [
    { x: 0, y: 340 },
    { x: 0, y: 60 },
  ]);
  // A downward swipe parts them left and right.
  assert.deepEqual(partVelocities({ x: 0, y: 200 }, { x: 0, y: 50 }), [
    { x: -140, y: 200 },
    { x: 140, y: 200 },
  ]);
});

test('a lobbed piece lands where it was aimed', () => {
  // From (180, 150) to (200, 600) in 1.8 s under 400 units a second squared.
  const from = { x: 180, y: 150 };
  const v = lob(from, { x: 200, y: 600 }, 1.8, 400);
  const x = from.x + v.x * 1.8;
  const y = from.y + v.y * 1.8 + 0.5 * 400 * 1.8 * 1.8;
  assert.ok(Math.abs(x - 200) < 1e-9);
  assert.ok(Math.abs(y - 600) < 1e-9);
  // 450 down over 1.8 s is 250 a second, less half of gravity's 720 over that time: it leaves upward at 110, a lob, not a drop.
  assert.ok(Math.abs(v.y + 110) < 1e-9);
});

test('burgers, fries and doughnuts come in turn', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(junkAt), ['burger', 'fries', 'doughnut', 'burger', 'fries', 'doughnut']);
});

test('the tenth cut, and no earlier one, deflates the Craving', () => {
  let cuts = 0;
  const deflated: number[] = [];
  for (let i = 0; i < 10; i++) {
    const r = afterCut(cuts);
    cuts = r.cuts;
    if (r.deflate) deflated.push(cuts);
  }
  assert.deepEqual(deflated, [10]);
});
