// Intent (the owner's ask): tiered streak effects at time-based milestones. The
// approved plan fixed the ladder: 1 Spark, 3 Ignite, 7 Fury, 14 Rampage,
// 30 Ascend, 60 Overdrive, 100 Legend, 180 Mythic, 365 Transcend, then an
// Eternal mark every 100 nights.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isMilestone, milestoneName, nextMilestone, tierFor } from '@habit/shared';

test('milestone nights are exactly the ladder plus every 100 past 365', () => {
  const milestones = [];
  for (let n = 0; n <= 700; n++) if (isMilestone(n)) milestones.push(n);
  assert.deepEqual(milestones, [1, 3, 7, 14, 30, 60, 100, 180, 365, 465, 565, 665]);
});

test('tier reached for a streak', () => {
  assert.equal(tierFor(0), null);
  assert.deepEqual(
    [1, 2, 3, 6, 7, 13, 14, 29, 30, 59, 60, 99, 100, 179, 180, 364, 365].map((n) => tierFor(n)!.name),
    ['Spark', 'Spark', 'Ignite', 'Ignite', 'Fury', 'Fury', 'Rampage', 'Rampage', 'Ascend', 'Ascend',
     'Overdrive', 'Overdrive', 'Legend', 'Legend', 'Mythic', 'Mythic', 'Transcend'],
  );
  assert.deepEqual(tierFor(365), { level: 9, name: 'Transcend', nights: 365, eternalMarks: 0 });
  assert.deepEqual(tierFor(565), { level: 9, name: 'Transcend', nights: 365, eternalMarks: 2 });
});

test('next milestone counts down from the current streak', () => {
  assert.deepEqual(nextMilestone(0), { nights: 1, name: 'Spark', remaining: 1 });
  assert.deepEqual(nextMilestone(12), { nights: 14, name: 'Rampage', remaining: 2 });
  assert.deepEqual(nextMilestone(180), { nights: 365, name: 'Transcend', remaining: 185 });
  assert.deepEqual(nextMilestone(365), { nights: 465, name: 'Eternal', remaining: 100 });
  assert.deepEqual(nextMilestone(500), { nights: 565, name: 'Eternal', remaining: 65 });
});

test('a milestone night is named after the tier it opens, or Eternal past 365', () => {
  assert.deepEqual(
    [1, 2, 7, 365, 366, 465, 565].map(milestoneName),
    ['Spark', null, 'Fury', 'Transcend', null, 'Eternal', 'Eternal'],
  );
});
