// Intent (HAT-41 plan, food prep piece): Prep Rhythm vs the Takeout Goblin.
// "Tap as each crosses the knife line to chop it; a run of clean chops fills
// a meal box and slams it shut on the goblin; each food prep this week starts
// you with a gold box that hits three times as hard." The end-to-end run
// chops a box onto the goblin once; these cover the counts a test page clock
// would take minutes to reach.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { goldBoxesFor, judgeTap, newRound, step, type PrepState } from '../src/effects/prep/rules.ts';

/** Clean chops until the goblin goes down; Infinity past 200. */
function chopsToKo(prepThisWeek: number): number {
  let s: PrepState = newRound(goldBoxesFor(prepThisWeek));
  for (let n = 1; n <= 200; n++) {
    const r = step(s, 'clean');
    s = r.state;
    if (r.slam?.ko) return n;
  }
  return Infinity;
}

test('with no food prep this week, the goblin goes down after 24 clean chops: six plain boxes of four', () => {
  assert.equal(chopsToKo(0), 24);
});

test('with two food preps this week, two gold boxes take the goblin down in 8 clean chops', () => {
  assert.equal(chopsToKo(2), 8);
});

test('a gold box hits three times as hard as a plain one', () => {
  const four = (s: PrepState) => {
    let r = { state: s, slam: null as ReturnType<typeof step>['slam'] };
    for (let i = 0; i < 4; i++) r = step(r.state, 'clean');
    return r.slam;
  };
  assert.deepEqual(four(newRound(1)), { gold: true, damage: 3, ko: false });
  assert.deepEqual(four(newRound(0)), { gold: false, damage: 1, ko: false });
});

test('a miss mid-run empties the box: three clean chops, a miss, then four more slam only once', () => {
  let s = newRound(0);
  const slams: boolean[] = [];
  for (const c of ['clean', 'clean', 'clean', 'miss', 'clean', 'clean', 'clean', 'clean'] as const) {
    const r = step(s, c);
    s = r.state;
    slams.push(r.slam !== null);
  }
  assert.deepEqual(slams, [false, false, false, false, false, false, false, true]);
});

test('a tap 80 ms off a crossing chops that vegetable; 200 ms off chops nothing', () => {
  // Two vegetables cross the knife line at 1200 ms and 1800 ms.
  assert.equal(judgeTap(1880, [1200, 1800]), 1);
  assert.equal(judgeTap(1000, [1200, 1800]), null);
});
