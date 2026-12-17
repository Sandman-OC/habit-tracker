// Intent (the checklist plan, gym piece): Iron Slam is "tap fast to lift the bar
// overhead": steady fast tapping gets a loaded bar up, slow tapping lets it
// sink back and never gets there. The end-to-end run taps it up once; this
// covers the pace, which a test page clock cannot judge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepLift } from '../src/effects/iron/rules.ts';

/** Seconds to get the bar overhead tapping `perSecond` times a second, at 60 frames a second; Infinity past a minute. */
function secondsToLift(perSecond: number, plates: number): number {
  const frame = 1 / 60;
  let lift = 0;
  let sinceTap = 0;
  for (let t = 0; t < 60; t += frame) {
    sinceTap += frame;
    let taps = 0;
    if (sinceTap >= 1 / perSecond) {
      taps = 1;
      sinceTap -= 1 / perSecond;
    }
    lift = stepLift(lift, frame, taps, plates);
    if (lift >= 1) return t;
  }
  return Infinity;
}

test('with three plates, tapping five times a second presses the bar overhead within three seconds', () => {
  assert.ok(secondsToLift(5, 3) < 3);
});

test('with three plates, tapping once a second never gets the bar overhead', () => {
  assert.equal(secondsToLift(1, 3), Infinity);
});
