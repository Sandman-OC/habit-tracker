// Intent (HAT-20 plan, water piece): Tidal Burst prints GLASS n / T when the
// water target is above one glass a night, and HYDRATED at the shipped target
// of one; Tidal Cannon's stream, aimed by dragging, soaks the Drought Ghoul
// only where it actually meets it. The end-to-end run plays the shipped
// target of one; this covers a raised target, which the shipped database
// does not use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../../server/src/db.ts';
import { createHabitService } from '../../server/src/service.ts';
import { aimFrom, streamHit, waterLine } from '../src/effects/water/rules.ts';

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

test('a stream aimed straight at the ghoul meets its near edge; one aimed beside it misses', () => {
  const nozzle = { x: 200, y: 700 };
  const belly = { x: 200, y: 400, r: 50 };
  const hit = streamHit(nozzle, aimFrom(nozzle, { x: 200, y: 300 }), [belly]);
  assert.deepEqual(hit && { x: Math.round(hit.x), y: Math.round(hit.y) }, { x: 200, y: 450 });
  // Aimed at a point 100 to the side at the belly's height: the line passes about 95 from its centre, outside its 50 radius.
  assert.equal(streamHit(nozzle, aimFrom(nozzle, { x: 300, y: 400 }), [belly]), null);
});
