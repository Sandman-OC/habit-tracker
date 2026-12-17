// Intent (the checklist plan, checklist piece): daily rows tick once a night, water
// up to its water_target; where a tap adds another tick rather than taking
// one back, a separate minus takes back tonight's last tick (the owner:
// "I want the option to uncheck an incorrectly checked habit ... Obviously
// not skewing the data"). The end-to-end run covers the shipped targets; this
// covers a water target above one, which the shipped database does not use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../../server/src/db.ts';
import { createHabitService } from '../../server/src/service.ts';
import { rowHint, rowState, tickLine } from '../src/habits.ts';

const TEN_PM = new Date('2026-12-17T11:00:00.000Z');

function serviceWithWaterTarget(target: number) {
  const db = openDatabase(':memory:');
  db.prepare("UPDATE habits SET target_count = ?, per_night = ? WHERE id = 'water'").run(target, target);
  const service = createHabitService({ db, now: () => TEN_PM });
  const water = () => service.today().habits.find((h) => h.id === 'water')!;
  return { service, water };
}

test('with a water target of 3, the switch adds glasses until the third, a minus takes one back, and the third makes the switch take back', () => {
  const { service, water } = serviceWithWaterTarget(3);
  assert.deepEqual(rowState(water()), { checked: false, tap: 'tick', minus: false, optionalExtra: false, badge: null, pips: null });

  const first = service.checkIn('tap', 'water');
  assert.equal(tickLine(first.checkin), '1 / 3 TONIGHT');
  assert.equal(rowHint(water(), null, null), '1 / 3 tonight');
  assert.deepEqual(rowState(water()), { checked: false, tap: 'tick', minus: true, optionalExtra: false, badge: null, pips: null });

  service.checkIn('tap', 'water');
  const third = service.checkIn('tap', 'water');
  assert.equal(tickLine(third.checkin), '3 / 3 TONIGHT');
  assert.equal(rowHint(water(), null, null), 'Done tonight');
  assert.deepEqual(rowState(water()), { checked: true, tap: 'take-back', minus: false, optionalExtra: false, badge: null, pips: null });

  service.takeBack(water().lastTickId!);
  assert.equal(water().tonight, 2);
  assert.deepEqual(rowState(water()), { checked: false, tap: 'tick', minus: true, optionalExtra: false, badge: null, pips: null });
});
