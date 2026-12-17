// Intent (the nine-habits plan, friends piece): in Tag Team, "tap as a hand reaches
// the centre ring to land a high-five; clean timing charges a team meter,
// and a full meter fires a team blast ...; each hang-out this week adds one
// friend, so the meter fills faster." The end-to-end run lands taps on a
// paused clock; this covers the timing grades and how fast the meter fills.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { friendsFor, gradeTap, isFull, stepMeter, type Grade } from '../src/effects/friends/rules.ts';

/** High-fives of one grade in a row, from an empty meter, until the team blast fires; Infinity past a hundred. */
function highFivesToBlast(grade: Grade, friends: number): number {
  let meter = 0;
  for (let n = 1; n <= 100; n++) {
    meter = stepMeter(meter, grade, friends);
    if (isFull(meter)) return n;
  }
  return Infinity;
}

test('a tap on the hand’s arrival is PERFECT, a tenth of a second off is GOOD, a third of a second off misses, early or late', () => {
  assert.deepEqual([0, -50, 50, -100, 100, -330, 330].map(gradeTap), ['perfect', 'perfect', 'perfect', 'good', 'good', 'miss', 'miss']);
});

test('each hang-out this week adds one friend: one hang-out is one friend, three are three', () => {
  assert.deepEqual([1, 2, 3].map(friendsFor), [1, 2, 3]);
});

test('with one friend, eight PERFECT high-fives fill the meter; with three friends it takes six, and with five, four', () => {
  assert.deepEqual([1, 3, 5].map((f) => highFivesToBlast('perfect', f)), [8, 6, 4]);
});

test('GOOD high-fives fill the meter too, but take twice as many as PERFECT ones', () => {
  assert.equal(highFivesToBlast('good', 1), 16);
});

test('misses never fill the meter and drain what clean timing built', () => {
  assert.equal(highFivesToBlast('miss', 5), Infinity);
  const built = stepMeter(stepMeter(0, 'perfect', 1), 'perfect', 1);
  assert.ok(stepMeter(built, 'miss', 1) < built);
});
