// Intent (the nine-habits plan, Eat within diet piece): Craving Cutter. The Craving
// hurls burgers, fries and doughnuts at your plate; swipe through each to cut
// it into two halves.
// Intent (the second-round games plan, part 4): the owner asked for "freeze/more impact
// frames when cutting junk food. When you win, another interactive. have the
// text 'finish him' be above the enemy, you do one slice to the enemy ...
// enemy falls into two pieces where you cut him." The plan: a third cut within
// a second is Heavy; FINISH HIM comes at ten cuts; one swipe through the body
// is the slice, a miss does nothing, and the cut follows the swipe's line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterCut, chainCut, CRAVING_BODY, cutFrame, cutsThrough, isSlash, junkAt, lob, partVelocities, sideOf, slicesBody } from '../src/effects/diet/rules.ts';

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

test('FINISH HIM comes on the tenth cut, and no earlier one', () => {
  let cuts = 0;
  const finish: number[] = [];
  for (let i = 0; i < 10; i++) {
    const r = afterCut(cuts);
    cuts = r.cuts;
    if (r.finishHim) finish.push(cuts);
  }
  assert.deepEqual(finish, [10]);
});

test('a third cut within a second is Heavy; slower cuts stay Light', () => {
  // Cuts at 0, 0.4 and 0.9 s: the third lands 0.9 s after the first.
  let c = chainCut([], 0);
  c = chainCut(c.chain, 0.4);
  assert.equal(c.heavy, false);
  c = chainCut(c.chain, 0.9);
  assert.equal(c.heavy, true);
  // The Heavy one starts a fresh count: the next two quick cuts are Light again.
  c = chainCut(c.chain, 1.0);
  assert.equal(c.heavy, false);
  c = chainCut(c.chain, 1.1);
  assert.equal(c.heavy, false);
  // Cuts at 5, 5.6 and 6.2 s: the first has dropped out of the second by the third.
  c = chainCut([], 5);
  c = chainCut(c.chain, 5.6);
  c = chainCut(c.chain, 6.2);
  assert.equal(c.heavy, false);
});

test("a swipe through the Craving's body slices it; one that misses or only clips its rim does not", () => {
  // The body is the ellipse at (0, -16), 70 across and 58 tall each way from there.
  // Straight across its middle.
  assert.equal(slicesBody({ x: -120, y: -16 }, { x: 120, y: -16 }, CRAVING_BODY), true);
  // A diagonal through it, from above its left horn to below its right side.
  assert.equal(slicesBody({ x: -100, y: -120 }, { x: 100, y: 80 }, CRAVING_BODY), true);
  // 40 below the middle is 40/58 = 0.69 of the way to the edge: still through.
  assert.equal(slicesBody({ x: -120, y: 24 }, { x: 120, y: 24 }, CRAVING_BODY), true);
  // 52 below is 0.9 of the way: a rim clip, not a slice.
  assert.equal(slicesBody({ x: -120, y: 36 }, { x: 120, y: 36 }, CRAVING_BODY), false);
  // Well above its head.
  assert.equal(slicesBody({ x: -120, y: -150 }, { x: 120, y: -150 }, CRAVING_BODY), false);
  // A swipe that stops short of the body, though carried on it would cross it.
  assert.equal(slicesBody({ x: -200, y: -16 }, { x: -90, y: -16 }, CRAVING_BODY), false);
});

test("the slice's line splits the body into two sides, the top piece above it", () => {
  // A swipe from upper left to lower right through the middle.
  const a = { x: -100, y: -100 };
  const b = { x: 100, y: 68 };
  // The body's top (0, -74) and bottom (0, 42) fall on opposite sides of the line.
  const top = sideOf(a, b, { x: 0, y: -74 });
  const bottom = sideOf(a, b, { x: 0, y: 42 });
  assert.notEqual(top, 0);
  assert.equal(bottom, -top);
  // The top piece's side is where the normal points; it slides off downhill, to the right.
  const { d, n } = cutFrame(a, b);
  assert.equal(sideOf(a, b, { x: n.x * 50, y: -16 + n.y * 50 }), top);
  assert.ok(d.x > 0 && d.y > 0);
  // The same line swiped the other way gives the same frame.
  assert.deepEqual(cutFrame(b, a), { d, n });
  // A level cut: the top piece is above, and slides the way the swipe went.
  assert.deepEqual(cutFrame({ x: 50, y: 0 }, { x: -50, y: 0 }), { d: { x: -1, y: 0 }, n: { x: -0, y: -1 } });
});
