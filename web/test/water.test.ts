// Intent (the checklist plan, water piece): Tidal Burst prints GLASS n / T when the
// water target is above one glass a night, and HYDRATED at the shipped target
// of one. The end-to-end run plays the shipped target of one; this covers a
// raised target, which the shipped database does not use.
//
// Intent (the second-round games plan, part 5, for the owner's "Toss bottles of water to a
// man at the beach. He grows bigger and more muscly with each water bottle
// toss. Men and women crowd near him the larger he gets. When you meet the
// threshold, you win, and the man pukes the water out of his mouth, like a
// violent water jet, pushing away and knocking back the ground around him
// individually"): a toss that reaches his hands is caught and one flicked
// wide lands in the sand; his drawing changes every third catch and the crowd
// grows one per catch from the third, up to ten; the twelfth catch sets off
// the jet; and the jet's sweep reaches each bystander exactly once, one by one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../../server/src/db.ts';
import { createHabitService } from '../../server/src/service.ts';
import {
  angleTo,
  crowdOf,
  fills,
  handsOf,
  JET_S,
  stageOf,
  STAGES,
  sweepAngle,
  swept,
  tossFromFlick,
  tossOutcome,
  waterLine,
} from '../src/effects/water/rules.ts';

const TEN_PM = new Date('2026-12-17T11:00:00.000Z');

function serviceWithWaterTarget(target: number) {
  const db = openDatabase(':memory:');
  db.prepare("UPDATE habits SET target_count = ?, per_night = ? WHERE id = 'water'").run(target, target);
  return createHabitService({ db, now: () => TEN_PM });
}

test('with a water target of 3, each glass prints GLASS n / 3', () => {
  const service = serviceWithWaterTarget(3);
  assert.deepEqual(
    [1, 2, 3].map(() => waterLine(service.checkIn('tap', 'water').checkin)),
    ['GLASS 1 / 3', 'GLASS 2 / 3', 'GLASS 3 / 3'],
  );
});

test('at the shipped target of one glass, the tick prints HYDRATED', () => {
  const service = createHabitService({ db: openDatabase(':memory:'), now: () => TEN_PM });
  assert.equal(waterLine(service.checkIn('tap', 'water').checkin), 'HYDRATED');
});

test('a quick flick straight up reaches the skinny man’s raised hands and he catches it', () => {
  // 150 phone units up in a tenth of a second: 1500 a second, the fastest toss.
  const v = tossFromFlick(0, -150, 0.1);
  assert.deepEqual(v, { vx: 0, vy: -1500 });
  const out = tossOutcome(v!, handsOf(0));
  assert.equal(out.kind, 'caught');
  // His hands are at y 194 with 40 of reach either way: the bottle meets the lower edge, 234, on its way up.
  assert.equal(out.x, 0 + 180);
  assert.ok(out.y <= 234 && out.y > 228, `caught at y ${out.y}`);
});

test('a flick off to the side is a wide toss: it lands in the sand, kept on screen for its puff', () => {
  // Up and about 16 degrees to the right, 1,456 a second: high enough, but some 144 right of his hands, past his reach of 80.
  const out = tossOutcome(tossFromFlick(40, -140, 0.1)!, handsOf(0));
  assert.equal(out.kind, 'wide');
  assert.equal(out.y, 540);
  assert.equal(out.x, 336);
});

test('a gentle flick straight up still reaches him', () => {
  // The second-round games plan: "Toss bottles of water to a man at the beach"; only a wide toss lands in the sand. A gentle flick of
  // 60 units in 0.1 s (600 a second) still climbs 1200² / (2 × 1400) ≈ 514 units, past his hands, and is caught.
  const out = tossOutcome(tossFromFlick(0, -60, 0.1)!, handsOf(0));
  assert.equal(out.kind, 'caught');
  assert.equal(out.x, 180);
  // Huge, his hands are 42 units higher, and it still reaches them.
  assert.equal(tossOutcome(tossFromFlick(0, -60, 0.1)!, handsOf(3)).kind, 'caught');
});

test('a tap, a slow drag or a downward flick tosses nothing', () => {
  assert.equal(tossFromFlick(2, -3, 0.1), null);
  assert.equal(tossFromFlick(0, -20, 0.2), null);
  assert.equal(tossFromFlick(10, 150, 0.1), null);
});

test('his drawing changes at the 3rd, 6th and 9th catch, and the crowd grows one a catch from the 3rd up to ten', () => {
  const catches = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  assert.deepEqual(
    catches.map((c) => STAGES[stageOf(c)]),
    ['skinny', 'skinny', 'skinny', 'fit', 'fit', 'fit', 'buff', 'buff', 'buff', 'huge', 'huge', 'huge', 'huge'],
  );
  assert.deepEqual(
    catches.map(crowdOf),
    [0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  );
});

test('the twelfth catch fills him and sets off the jet; the eleventh does not', () => {
  assert.equal(fills(11), false);
  assert.equal(fills(12), true);
});

test('the jet’s sweep, stepped at 60 frames a second, knocks each of ten bystanders back exactly once, left to right', () => {
  // His mouth over a crowd of ten standing on the sand either side of him, as the game lays them out at twelve catches.
  const mouth = { x: 180, y: 215 };
  const people = [
    { x: 120, y: 400 },
    { x: 240, y: 400 },
    { x: 85, y: 415 },
    { x: 275, y: 415 },
    { x: 50, y: 395 },
    { x: 310, y: 395 },
    { x: 20, y: 420 },
    { x: 340, y: 420 },
    { x: 150, y: 440 },
    { x: 210, y: 440 },
  ];
  const angles = people.map((p) => angleTo(mouth, p));
  const done = new Set<number>();
  const order: number[] = [];
  let last = sweepAngle(0);
  for (let t = 0; t <= JET_S + 0.1; t += 1 / 60) {
    const a = sweepAngle(t);
    const hit = swept(last, a, angles, done);
    // One by one: never two people in the same frame.
    assert.ok(hit.length <= 1, `frame at ${t.toFixed(2)} s hit ${hit.length}`);
    order.push(...hit);
    last = a;
  }
  // Leftmost first (x 20, 50, 85, 120, 150), then across to the right (210, 240, 275, 310, 340); the swing back hits nobody again.
  assert.deepEqual(order, [6, 4, 2, 0, 8, 9, 1, 3, 5, 7]);
});
