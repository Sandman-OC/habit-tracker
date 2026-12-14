// Intent (HAT-20 plan, Résumé Shuriken): flick up to throw; each job
// application this week adds a gold shuriken that hits three times as hard;
// ten hits shred the Ghoster.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { damageOf, GHOSTER_HP, goldFor, nextThrow, throwFromFlick } from '../src/effects/resume/rules.ts';

test('a flick throws along its own line, its speed held between 900 and 2300 units a second', () => {
  // 120 up and 50 right in 0.1 s is 1300 units a second along a 5-12-13 line: kept as it is.
  assert.deepEqual(throwFromFlick(50, -120, 0.1), { vx: 500, vy: -1200 });
  // The same line in 0.02 s is 6500 a second: cut to 2300, same direction.
  const fast = throwFromFlick(50, -120, 0.02);
  assert.deepEqual({ vx: Math.round(fast.vx), vy: Math.round(fast.vy) }, { vx: 885, vy: -2123 });
  // A slow upward drag (60 in 0.2 s, 300 a second) is lifted to 900.
  assert.deepEqual(throwFromFlick(0, -60, 0.2), { vx: 0, vy: -900 });
});

test('a tap, a crawl or a flick that does not rise throws straight up at 1500', () => {
  assert.deepEqual(throwFromFlick(0, 0, 0.05), { vx: 0, vy: -1500 });
  assert.deepEqual(throwFromFlick(10, -10, 0.2), { vx: 0, vy: -1500 });
  assert.deepEqual(throwFromFlick(200, 50, 0.1), { vx: 0, vy: -1500 });
});

test('each application this week is one gold shuriken, spent first, three times as hard as a plain one', () => {
  assert.equal(goldFor(5), 5);
  assert.deepEqual(nextThrow(2), { gold: true, goldLeft: 1 });
  assert.deepEqual(nextThrow(0), { gold: false, goldLeft: 0 });
  assert.equal(damageOf(true), 3 * damageOf(false));
});

test('ten plain hits shred the Ghoster; with two gold it takes six throws', () => {
  assert.equal(GHOSTER_HP, 10);
  assert.equal(GHOSTER_HP / damageOf(false), 10);
  let hp = GHOSTER_HP;
  let gold = goldFor(2);
  let throws = 0;
  while (hp > 0) {
    const shot = nextThrow(gold);
    gold = shot.goldLeft;
    hp -= damageOf(shot.gold);
    throws++;
  }
  // 3 + 3 from the gold, then four plain hits of 1.
  assert.equal(throws, 6);
});
