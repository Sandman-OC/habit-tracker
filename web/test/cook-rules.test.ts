// Intent (the nine-habits plan, softdev piece): in Bug Fry, a tap on a bug flicks it
// into the wok; each bug fried pulls one strand of the Spaghetti Code loose,
// and the twelfth snaps the whole tangle into straight lines of code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bugAt, flickAt, FLICK_S, morphOf, strandShape } from '../src/effects/cook/rules.ts';

const BOX = { cx: 196, cy: 240, r: 110 };

test('each bug fried pulls exactly one more strand loose; none is straight before the twelfth', () => {
  for (let fried = 0; fried < 12; fried++) {
    const morphs = Array.from({ length: 12 }, (_, i) => morphOf(i, fried));
    assert.equal(morphs.filter((m) => m > 0).length, fried, `after ${fried} bugs`);
    assert.ok(morphs.every((m) => m < 1), `after ${fried} bugs nothing is straight yet`);
  }
});

test('the twelfth bug snaps every strand into a straight horizontal line', () => {
  for (let i = 0; i < 12; i++) {
    const pts = strandShape(i, morphOf(i, 12), BOX);
    const ys = new Set(pts.map((p) => p.y.toFixed(6)));
    assert.equal(ys.size, 1, `strand ${i} is one horizontal line`);
    assert.ok(pts.at(-1)!.x > pts[0]!.x + 50, `strand ${i} runs left to right`);
  }
});

test('before any bug is fried, every strand loops up and down through the knot', () => {
  for (let i = 0; i < 12; i++) {
    const ys = strandShape(i, morphOf(i, 0), BOX).map((p) => p.y);
    // A straight line spans 0 px top to bottom; a knotted strand spans most of the knot's 220 px height.
    assert.ok(Math.max(...ys) - Math.min(...ys) > 100, `strand ${i} is knotted`);
  }
});

test('a tap catches the nearest bug within a finger’s reach and misses one farther away', () => {
  const bugs = [
    { id: 1, x: 100, y: 200 },
    { id: 2, x: 120, y: 200 },
  ];
  // 8 px from bug 2, 12 px from bug 1.
  assert.equal(bugAt({ x: 112, y: 200 }, bugs)?.id, 2);
  // 40 px below bug 1: a finger's width away, a miss.
  assert.equal(bugAt({ x: 100, y: 240 }, bugs), null);
});

test('a flicked bug leaves from where it was caught, arcs above both ends and lands in the wok', () => {
  const from = { x: 80, y: 300 };
  const wok = { x: 196, y: 560 };
  assert.deepEqual(flickAt(from, wok, 0), from);
  assert.deepEqual(flickAt(from, wok, FLICK_S), wok);
  // Halfway it is 120 px above the caught bug, the higher end.
  assert.equal(Math.round(flickAt(from, wok, FLICK_S / 2).y), 180);
});
