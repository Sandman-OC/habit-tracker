// Intent (the nine-habits plan, sleep piece): Full Recharge's battery fills to full;
// in Lights Out you swipe the Doomscroller's notification bubbles away, and
// between waves you hold to wind up a pillow and let go to slam it; three
// slams burst it. A tap is not a slam, and a finger that only rests on a
// bubble, or swipes past it, does not send it away.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterSlam, chargePercent, releaseOf, swipes, windUp } from '../src/effects/sleep/rules.ts';

test('the battery starts empty and is full at the end of its fill', () => {
  assert.equal(chargePercent(0), 0);
  assert.equal(chargePercent(1), 100);
});

test('three slams burst the Doomscroller; the first two do not', () => {
  const first = afterSlam(0);
  const second = afterSlam(first.slams);
  const third = afterSlam(second.slams);
  assert.deepEqual([first, second, third], [
    { slams: 1, burst: false },
    { slams: 2, burst: false },
    { slams: 3, burst: true },
  ]);
});

test('letting go after a tap flops; after holding half a second the pillow slams', () => {
  assert.equal(releaseOf(windUp(0.1)), 'flop');
  assert.equal(releaseOf(windUp(0.5)), 'slam');
  // Holding longer than the wind-up never winds it past full.
  assert.equal(windUp(5), 1);
});

test('a quick swipe through a bubble sends it away; one passing beside it, or a finger resting on it, does not', () => {
  const bubble = { x: 180, y: 300 };
  // 120 units across its centre in a tenth of a second: 1200 units a second.
  assert.equal(swipes({ x: 120, y: 300 }, { x: 240, y: 300 }, 0.1, bubble), true);
  // The same swipe 80 units below it, outside its 36-unit radius.
  assert.equal(swipes({ x: 120, y: 380 }, { x: 240, y: 380 }, 0.1, bubble), false);
  // Crossing it at 50 units a second is a finger resting, not a swipe.
  assert.equal(swipes({ x: 175, y: 300 }, { x: 180, y: 300 }, 0.1, bubble), false);
});
