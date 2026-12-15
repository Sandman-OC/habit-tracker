// Intent (Strike the Slacker brief): drag length sets power and angle sets aim;
// damage grows with the streak tier; a round lasts about 20-40 s; the best KO
// time is kept on the phone.
// Intent (second round, the captain's words for the punching game): "higher
// impact feeling punches, very slow punch rate ... make it feel very strong and
// powerful each punch". The approved plan sets it: one punch at a time, the fist
// locked 2.5 s from release to ready, a pull while locked does nothing, and full
// pulls to the head K.O. in 6 at Spark and 4 at Transcend.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMBO_WINDOW_MS, damageFor, FistLock, punchFromDrag, readBest, recordKo, ROUND_MS, THUG_HP } from '../src/effects/fight/rules.ts';

test('a longer pull gives more power, and the fist flies opposite the drag', () => {
  // Pulled 60 px straight down with 120 px of room: half power, straight up.
  assert.deepEqual(punchFromDrag(0, 60, 120), { power: 0.5, dir: { x: -0, y: -1 } });
  // Pulled down and right (a 3-4-5 triangle): the fist flies up and left.
  assert.deepEqual(punchFromDrag(30, 40, 100), { power: 0.5, dir: { x: -0.6, y: -0.8 } });
  // Pulling past the room left still caps at full power.
  assert.equal(punchFromDrag(0, 300, 120)?.power, 1);
});

test('a flick, or a drag towards the thug, throws no punch', () => {
  // 15 px of a 40 px pull would be plenty of power, but is too short a drag to be meant.
  assert.equal(punchFromDrag(0, 15, 40), null);
  assert.equal(punchFromDrag(0, -80, 120), null);
  assert.equal(punchFromDrag(80, 0, 120), null);
});

test('the same punch hits harder at each streak tier, from x1.00 at Spark to x1.64 at Transcend', () => {
  const punch = { power: 1, zone: 'body', combo: 1 } as const;
  // Base 145 at Spark; Fury (3) is 1.16 times that, 168.2; Transcend (9) 1.64 times, 237.8.
  assert.equal(damageFor({ ...punch, tierLevel: 1 }), 145);
  assert.equal(damageFor({ ...punch, tierLevel: 3 }), 168);
  assert.equal(damageFor({ ...punch, tierLevel: 9 }), 238);
});

/** Full pulls to the head, one after another, until the thug falls; how many it took. */
function fullHeadPullsToKo(tierLevel: number, keepCombo: boolean): number {
  let hp = THUG_HP;
  let n = 0;
  while (hp > 0) {
    n++;
    hp -= damageFor({ power: 1, zone: 'head', combo: keepCombo ? n : 1, tierLevel });
  }
  return n;
}

test('full pulls to the head K.O. in 6 at Spark and 4 at Transcend, with or without the combo', () => {
  for (const keepCombo of [true, false]) {
    assert.equal(fullHeadPullsToKo(1, keepCombo), 6, `Spark, combo kept: ${keepCombo}`);
    assert.equal(fullHeadPullsToKo(9, keepCombo), 4, `Transcend, combo kept: ${keepCombo}`);
  }
});

test('after a release the fist is locked for 2.5 s, a release while locked is ignored, then it is ready again', () => {
  const lock = new FistLock();
  assert.equal(lock.ready(0), true);
  assert.equal(lock.release(1000), true);
  assert.equal(lock.ready(1000), false);
  assert.equal(lock.charge(1000), 0);
  assert.equal(lock.charge(2250), 0.5);
  // A second punch 2.4 s later is ignored, and does not restart the recharge.
  assert.equal(lock.release(3400), false);
  assert.equal(lock.ready(3499), false);
  assert.equal(lock.ready(3500), true);
  assert.equal(lock.charge(3500), 1);
  assert.equal(lock.release(3500), true);
  assert.equal(lock.ready(3500), false);
});

test('punching again as soon as the fist is ready keeps the combo', () => {
  // The fist is ready 2.5 s after a release; a full pull takes under a second more.
  assert.ok(COMBO_WINDOW_MS >= 2500 + 900, `combo window ${COMBO_WINDOW_MS} ms`);
  assert.equal(COMBO_WINDOW_MS, 3500);
});

test('a Spark round of solid punches lasts between 20 and 40 seconds', () => {
  // One punch every 3.2 s: the fist's 2.5 s recharge and about 0.7 s to pull back again.
  const cadenceMs = 3200;
  let hp = THUG_HP;
  let combo = 0;
  let ms = 0;
  while (hp > 0) {
    ms += cadenceMs;
    combo++;
    hp -= damageFor({ power: 0.8, zone: combo % 3 === 0 ? 'head' : 'body', combo, tierLevel: 1 });
  }
  assert.ok(ms >= 20_000 && ms <= ROUND_MS, `KO after ${ms} ms`);
  assert.equal(ROUND_MS, 40_000);
});

test('the best KO time is kept, and only a faster KO replaces it', () => {
  const saved = new Map<string, string>();
  const storage = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) };
  assert.equal(readBest(storage), null);
  assert.equal(recordKo(storage, 23_456.4), true);
  assert.equal(readBest(storage), 23_456);
  assert.equal(recordKo(storage, 30_000), false);
  assert.equal(readBest(storage), 23_456);
  assert.equal(recordKo(storage, 19_000), true);
  assert.equal(readBest(storage), 19_000);
});
