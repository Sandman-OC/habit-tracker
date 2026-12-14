// Intent (HAT-41 plan, walk piece): in Couch Escape you tap left and right
// thumbs in turn to run; slow down and the Couch Wraith's hands close in;
// hold top speed for about 5 seconds and you leap into the flying kick.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newRun, sideOf, stepRun, tapRun, type Outcome, type Run, type Side } from '../src/effects/walk/rules.ts';

const FRAME = 1 / 60;

/**
 * Plays a run at 60 frames a second, tapping every `every` seconds on the
 * sides `sides(i)` gives, until it is caught, kicks or `seconds` pass.
 */
function play(seconds: number, every: number | null, sides: (i: number) => Side = (i) => (i % 2 ? 'right' : 'left')) {
  let run: Run = newRun();
  let outcome: Outcome = 'running';
  let taps = 0;
  let nextTap = 0;
  for (let f = 0; f < seconds / FRAME && outcome === 'running'; f++) {
    if (every !== null && run.time >= nextTap - 1e-9) {
      run = tapRun(run, sides(taps++)).run;
      nextTap += every;
    }
    ({ run, outcome } = stepRun(run, FRAME));
  }
  return { run, outcome, seconds: Math.round(run.time * 10) / 10 };
}

test('a tap on the left half of a 393-wide screen is left, on the right half right', () => {
  assert.deepEqual([sideOf(80, 393), sideOf(300, 393)], ['left', 'right']);
});

test('alternating thumbs are strides; the same thumb twice is a stumble', () => {
  const first = tapRun(newRun(), 'left');
  const second = tapRun(first.run, 'right');
  const third = tapRun(second.run, 'right');
  assert.deepEqual([first.stride, second.stride, third.stride], [true, true, false]);
});

test('five alternating taps a second hold top speed and kick after about 5 seconds of it', () => {
  const { outcome, seconds } = play(20, 0.2);
  assert.equal(outcome, 'kick');
  // The first second fills the pace window; then 5 seconds at top speed.
  assert.ok(seconds >= 5.5 && seconds <= 6.5, `kicked at ${seconds} s`);
});

test('three alternating taps a second keep the Wraith back but never reach the kick', () => {
  const { outcome, run } = play(20, 1 / 3);
  assert.equal(outcome, 'running');
  assert.equal(run.held, 0);
});

test('standing still, the Wraith catches you in 2 seconds', () => {
  const { outcome, seconds } = play(10, null);
  assert.equal(outcome, 'caught');
  assert.equal(seconds, 2);
});

test('tapping one thumb fast is all stumbles: the Wraith still catches you', () => {
  const { outcome } = play(10, 0.1, () => 'left');
  assert.equal(outcome, 'caught');
});

test('at top speed the Wraith falls back from where it started', () => {
  const { run } = play(4, 0.2);
  assert.ok(run.gap > 0.6, `gap ${run.gap}`);
});
