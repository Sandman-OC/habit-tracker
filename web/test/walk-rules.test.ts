// Intent (the nine-habits plan, walk piece): in Couch Escape you tap left and right
// thumbs in turn to run; slow down and the Couch Wraith's hands close in;
// hold top speed for about 5 seconds and you leap into the flying kick.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  breaksAt,
  eyeOpenOf,
  grabSwing,
  GRAB_WINDUP_S,
  leanOf,
  newRun,
  sideOf,
  stepRun,
  tapRun,
  XRAY_BREAKS,
  XRAY_MS,
  type Outcome,
  type Run,
  type Side,
} from '../src/effects/walk/rules.ts';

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

// Intent (the second-round games plan, part 6), for the owner's words "Walking game, better
// animations, more inpact, xray freeze/impact frame where the couches "bones"
// break when it's kicked, Make it over the top": the runner leans harder and
// the Wraith's eyes widen as you speed up, its grabs wind up before they
// lunge and snap back, and the kick's x-ray breaks the couch's frame in three
// 0.35 s beats: backrest beam, spine rail, legs.

test("the runner leans further into the run and the Wraith's eyes open wider as speed rises", () => {
  assert.ok(leanOf(1) > leanOf(0.5) && leanOf(0.5) > leanOf(0), `lean ${leanOf(0)} ${leanOf(0.5)} ${leanOf(1)}`);
  assert.ok(eyeOpenOf(1) > eyeOpenOf(0.5) && eyeOpenOf(0.5) > eyeOpenOf(0), `eyes ${eyeOpenOf(0)} ${eyeOpenOf(0.5)} ${eyeOpenOf(1)}`);
});

test('a grab pulls its arms back first, then lunges past its reach, then snaps back', () => {
  const windup = grabSwing(GRAB_WINDUP_S * 0.9);
  const lunge = grabSwing(GRAB_WINDUP_S + 0.099);
  const after = grabSwing(1.0);
  assert.equal(windup.beat, 'windup');
  assert.ok(windup.swing < -0.3, `wind-up ${windup.swing}`);
  assert.equal(lunge.beat, 'lunge');
  assert.ok(lunge.swing > 0.4, `lunge ${lunge.swing}`);
  assert.deepEqual(after, { beat: 'rest', swing: 0 });
});

test('the x-ray breaks the backrest beam, the spine rail and the legs, one every 0.35 s', () => {
  assert.deepEqual(XRAY_BREAKS, ['backrest', 'spine', 'legs']);
  assert.deepEqual([-1, 0, 349, 350, 699, 700, 1049].map(breaksAt), [0, 1, 1, 2, 2, 3, 3]);
  assert.equal(XRAY_MS, 1050);
});
