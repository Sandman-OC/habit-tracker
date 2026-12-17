// Intent: the owner asked for "dramatic freeze/impact frames for tapping the
// bugs, and when they hit the pan", and across the second round for "more
// freeze and impact frame effects". The approved second-round games plan (part 1) sets the
// kit's presets: Light 2 frames of 60 ms in a 120 ms freeze, Heavy 4 of 80 ms in
// 320 ms, Finisher 8 of 90 ms in 720 ms then 1.5 s at 0.2 speed, with frames held
// by time, not screen refreshes, and world time stopped in a freeze.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FINISHER_HIT, GameClock, HEAVY_HIT, LIGHT_HIT, type ImpactPreset } from '../src/effects/impact.ts';

const PRESETS: { preset: ImpactPreset; frames: number; frameMs: number; freezeMs: number }[] = [
  { preset: LIGHT_HIT, frames: 2, frameMs: 60, freezeMs: 120 },
  { preset: HEAVY_HIT, frames: 4, frameMs: 80, freezeMs: 320 },
  { preset: FINISHER_HIT, frames: 8, frameMs: 90, freezeMs: 720 },
];

/** Hits at real time 0, then steps the clock `rate` times a second for `ms`; the frame and world time at each step. */
function run(preset: ImpactPreset, rate: number, ms: number) {
  const clock = new GameClock();
  clock.advanceTo(0);
  clock.hit(preset, 0);
  const step = 1000 / rate;
  const steps: { t: number; frame: number; world: number; frozen: boolean; slowed: boolean }[] = [];
  for (let n = 0; n * step <= ms; n++) {
    const t = n * step;
    clock.advanceTo(t);
    steps.push({ t, frame: clock.frame(t), world: clock.world, frozen: clock.frozen(t), slowed: clock.slowed(t) });
  }
  return { steps, step };
}

for (const { preset, frames, frameMs, freezeMs } of PRESETS) {
  for (const rate of [60, 120]) {
    test(`${preset.name} shows ${frames} frames of ${frameMs} ms at ${rate} steps a second, then none`, () => {
      const { steps, step } = run(preset, rate, 3000);
      const shown = [...new Set(steps.filter((s) => s.frame >= 0).map((s) => s.frame))];
      assert.deepEqual(shown, Array.from({ length: frames }, (_, i) => i), 'every frame, in order');
      for (let i = 0; i < frames; i++) {
        const at = steps.filter((s) => s.frame === i).map((s) => s.t);
        const held = at.at(-1)! - at[0]! + step;
        // Held for its time, give or take the one step a screen refresh rounds it to.
        assert.ok(Math.abs(held - frameMs) < step, `frame ${i} held ${held.toFixed(1)} ms`);
        assert.ok(at[0]! >= i * frameMs && at[0]! < i * frameMs + step, `frame ${i} first shows at ${at[0]!.toFixed(1)} ms`);
      }
      assert.ok(steps.filter((s) => s.t >= frames * frameMs).every((s) => s.frame === -1), `no frame from ${frames * frameMs} ms on`);
      assert.ok(steps.filter((s) => s.t < freezeMs).every((s) => s.frozen), 'frozen for the whole freeze');
    });
  }
}

test('the frame showing at a given time after the hit', () => {
  const at = (preset: ImpactPreset, t: number) => {
    const clock = new GameClock();
    clock.hit(preset, 1000);
    return clock.frame(1000 + t);
  };
  const table: [ImpactPreset, number, number][] = [
    [LIGHT_HIT, 0, 0],
    [LIGHT_HIT, 59, 0],
    [LIGHT_HIT, 60, 1],
    [LIGHT_HIT, 119, 1],
    [LIGHT_HIT, 120, -1],
    [HEAVY_HIT, 79, 0],
    [HEAVY_HIT, 80, 1],
    [HEAVY_HIT, 240, 3],
    [HEAVY_HIT, 319, 3],
    [HEAVY_HIT, 320, -1],
    [FINISHER_HIT, 89, 0],
    [FINISHER_HIT, 90, 1],
    [FINISHER_HIT, 719, 7],
    [FINISHER_HIT, 720, -1],
    [FINISHER_HIT, -5, -1],
  ];
  for (const [preset, t, frame] of table) assert.equal(at(preset, t), frame, `${preset.name} at ${t} ms`);
});

/** World time at real time `t` after a hit at 0, the clock stepped `rate` times a second up to `t`. */
function worldAt(preset: ImpactPreset, rate: number, t: number) {
  const clock = new GameClock();
  clock.advanceTo(0);
  clock.hit(preset, 0);
  for (let n = 1; n * (1000 / rate) < t; n++) clock.advanceTo(n * (1000 / rate));
  clock.advanceTo(t);
  return clock;
}

const close = (a: number, b: number) => Math.abs(a - b) < 1e-6;

for (const rate of [60, 120]) {
  test(`world time stands still in a freeze, then runs on at ${rate} steps a second`, () => {
    for (const { preset, freezeMs } of PRESETS.slice(0, 2)) {
      const { steps } = run(preset, rate, freezeMs);
      assert.ok(steps.every((s) => s.world === 0), `${preset.name}: no world time in its freeze`);
      const later = worldAt(preset, rate, 1000).world;
      assert.ok(close(later, 1000 - freezeMs), `${preset.name}: a second after the hit, world time is a second less its freeze: ${later}`);
    }
  });

  test(`the Finisher freezes 720 ms, then crawls at 0.2 speed for 1.5 s, at ${rate} steps a second`, () => {
    assert.equal(worldAt(FINISHER_HIT, rate, 720).world, 0);
    // 1.5 s of slow motion at 0.2 speed is 300 ms of world time.
    assert.ok(close(worldAt(FINISHER_HIT, rate, 2220).world, 300), 'after the slow motion');
    assert.ok(close(worldAt(FINISHER_HIT, rate, 3220).world, 1300), 'a second after it');
    const mid = worldAt(FINISHER_HIT, rate, 1500);
    assert.ok(mid.slowed(1500) && !mid.frozen(1500), 'slow motion, not a freeze, at 1.5 s');
    assert.ok(!mid.slowed(2300), 'full speed again after 2.22 s');
  });
}
