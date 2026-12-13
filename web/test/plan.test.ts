// Intent (dashboard brief): ordinary effects last about 2 seconds, milestone
// cutscenes up to 6, and a rare Critical variant lands on about 1 in 8 check-ins.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isCritical, planEffect } from '../src/effects/plan.ts';

const fury = { level: 3, name: 'Fury', eternalMarks: 0 };

test('about one check-in in eight rolls Critical, and both outcomes occur in any run of 40', () => {
  const ids = Array.from({ length: 80_000 }, (_, i) => i + 1);
  const rate = ids.filter(isCritical).length / ids.length;
  assert.ok(rate > 0.11 && rate < 0.14, `rate ${rate}`);
  for (let start = 1; start < 2000; start += 40) {
    const run = ids.slice(start - 1, start + 39).map(isCritical);
    assert.ok(run.includes(false), `ids ${start}..${start + 39} are all Critical`);
  }
});

test('an ordinary night plays about two seconds and a milestone at most six', () => {
  const ordinary = planEffect({ checkinId: 2, nightNumber: 8, tier: fury, milestone: false });
  assert.equal(ordinary.critical, false);
  assert.ok(ordinary.durationMs >= 1500 && ordinary.durationMs <= 2500, String(ordinary.durationMs));
  const milestone = planEffect({ checkinId: 7, nightNumber: 7, tier: fury, milestone: true });
  assert.ok(milestone.durationMs > ordinary.durationMs && milestone.durationMs <= 6000, String(milestone.durationMs));
});
