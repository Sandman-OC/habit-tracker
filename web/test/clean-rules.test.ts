// Intent (the nine-habits plan, clean-activity piece): Sparkle Sweep's week line is
// gold on the Clean spaces tick that meets its quota of 1 and marked as an
// optional extra past it; Scrub Down is "scrub back and forth to wipe it":
// a pad's single pass leaves grime behind, going back over it wipes it, each
// patch wiped clean counts towards knocking the Tyrant's junk off, and
// enough of the screen clean ends it. The end-to-end run scrubs one board at a
// phone's size; this covers the wiping rules a page clock cannot judge.
//
// Intent (the second-round games plan, part 8, the owner's words): "The cleaning game,
// reduce the required whipping to 70%, at the end, I spray the monster with
// cleaning product, and they scream and howl loudly, they writhe, and squirm
// and burn (no flames) ... Make the animation oddly long." The plan made that
// about 15 seconds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../../server/src/db.ts';
import { createHabitService } from '../../server/src/service.ts';
import { tickLine } from '../src/habits.ts';
import { acidStage, CELL_PX, cleanPatches, cleanShare, newGrime, polished, scrub, sweepTone, type Grime } from '../src/effects/clean/rules.ts';

// Thursday and Friday 17 and 18 December 2026, 10 PM Sydney summer time, in one Monday week.
const THU_10PM = new Date('2026-12-17T11:00:00.000Z');
const FRI_10PM = new Date('2026-12-18T11:00:00.000Z');
// An iPhone 15 Pro's screen in CSS pixels, as the end-to-end tests use.
const PHONE = { w: 393, h: 852 };

test('the Clean spaces tick that meets its quota of 1 is gold QUOTA MET; the next night’s is an optional extra', () => {
  let now = THU_10PM;
  const service = createHabitService({ db: openDatabase(':memory:'), now: () => now });
  const first = service.checkIn('tap', 'clean').checkin;
  now = FRI_10PM;
  const second = service.checkIn('tap', 'clean').checkin;
  assert.deepEqual(
    [first, second].map((c) => [sweepTone(c), tickLine(c)]),
    [
      ['quota', 'QUOTA MET · 1 / 1 THIS WEEK'],
      ['extra', 'OPTIONAL EXTRA · 2 / 1 THIS WEEK'],
    ],
  );
});

const dirtAt = (g: Grime, x: number, y: number) => g.dirt[Math.floor(y / CELL_PX) * g.cols + Math.floor(x / CELL_PX)]!;

test('one pass of the pad over a spot wipes a little over half its grime; going back over it wipes the rest; holding still wipes nothing', () => {
  const g = newGrime(PHONE.w, PHONE.h);
  // The cell centred at (204, 204), crossed through its centre.
  scrub(g, { x: 204, y: 204 }, { x: 204, y: 204 });
  assert.equal(dirtAt(g, 204, 204), 1);
  scrub(g, { x: 60, y: 204 }, { x: 340, y: 204 });
  assert.ok(Math.abs(dirtAt(g, 204, 204) - 0.45) < 0.03, `after one pass: ${dirtAt(g, 204, 204)}`);
  scrub(g, { x: 340, y: 204 }, { x: 60, y: 204 });
  assert.equal(dirtAt(g, 204, 204), 0);
});

/** Strokes across the whole screen every `gap` pixels from top to bottom; there and back when `back`. */
function wipeScreen(g: Grime, gap: number, back: boolean) {
  for (let y = gap / 2; y < PHONE.h + gap / 2; y += gap) {
    const yy = Math.min(y, PHONE.h - 1);
    scrub(g, { x: 0, y: yy }, { x: PHONE.w, y: yy });
    if (back) scrub(g, { x: PHONE.w, y: yy }, { x: 0, y: yy });
  }
}

test('one pass over the whole phone screen leaves it short of the polish; back and forth polishes it and cleans every patch', () => {
  const once = newGrime(PHONE.w, PHONE.h);
  wipeScreen(once, 60, false);
  assert.ok(cleanShare(once) < 0.7, `one pass: ${cleanShare(once)}`);
  assert.equal(polished(once), false);

  const twice = newGrime(PHONE.w, PHONE.h);
  wipeScreen(twice, 60, true);
  assert.equal(polished(twice), true);
  assert.deepEqual(cleanPatches(twice), new Array(12).fill(true));
});

test('scrubbing only the top-left of the screen cleans the first of the twelve patches and no other', () => {
  const g = newGrime(PHONE.w, PHONE.h);
  // The top-left patch is a third of the width and a quarter of the height: 131 x 213 pixels.
  for (let y = 20; y < 213; y += 40) {
    scrub(g, { x: 0, y }, { x: 125, y });
    scrub(g, { x: 125, y }, { x: 0, y });
  }
  assert.deepEqual(cleanPatches(g), [true, ...new Array(11).fill(false)]);
});

/** A phone screen of grime with its first `wiped` cells wiped spotless and the rest untouched. */
function wipedCells(wiped: number): Grime {
  const g = newGrime(PHONE.w, PHONE.h);
  g.dirt.fill(0, 0, wiped);
  return g;
}

test('the bottle comes out at 70% clean and not at 69%: the bar’s whole percent decides', () => {
  // A phone screen is 17 x 36 = 612 cells: 429 clean is 70.1%, 428 is 69.9% and the bar reads 69%.
  const at70 = wipedCells(429);
  const at69 = wipedCells(428);
  assert.equal(Math.floor(cleanShare(at70) * 100), 70);
  assert.equal(Math.floor(cleanShare(at69) * 100), 69);
  assert.equal(polished(at70), true);
  assert.equal(polished(at69), false);
});

test('the spray reaction runs about 15 seconds: spray, howl, writhe, burn, gurgle, puddle, sparkle, then it is over', () => {
  const seen: (string | null)[] = [];
  for (let t = 0; t <= 16; t += 0.1) {
    const s = acidStage(t);
    if (seen[seen.length - 1] !== s) seen.push(s);
  }
  assert.deepEqual(seen, ['spray', 'howl', 'writhe', 'burn', 'gurgle', 'puddle', 'sparkle', null]);
  assert.equal(acidStage(14.5), 'sparkle');
  assert.equal(acidStage(15.5), null);
});
