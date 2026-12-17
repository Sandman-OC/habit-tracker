// Intent (the second-round games plan, part 3, the owner's words): "Food prep game to be a
// cooking game (ingredients: rice, veggies, mince, chicken, tofu). Recipies:
// chicken meal: chicken, rice, veggies; Mince meal: mince, rice, veggies; Tofu
// meal: tofu. Timer to tap ingredients." The plan's per-order timer, which the
// owner chose: 7 s for a three-ingredient meal and 4 s for the tofu meal,
// 0.3 s less per meal in a row down to 4 s and 2.5 s, back to the start on a
// timeout. A wrong or repeated ingredient bounces off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addIngredient, dealMeal, isDone, orderTime, streakAfter, type Ingredient, type Meal, type Order } from '../src/effects/prep/rules.ts';

/** Taps each ingredient in turn into a fresh order for `meal`. */
function tapAll(meal: Meal, taps: Ingredient[]) {
  let order: Order = { meal, added: [] };
  const results: string[] = [];
  for (const ing of taps) {
    const r = addIngredient(order, ing);
    order = r.order;
    results.push(r.result);
  }
  return { order, results };
}

test('a chicken meal is chicken, rice and veggies, in any order', () => {
  const { order, results } = tapAll('chicken', ['veggies', 'chicken', 'rice']);
  assert.deepEqual(results, ['in', 'in', 'in']);
  assert.equal(isDone(order), true);
});

test('a mince meal is mince, rice and veggies: two of them are not yet a meal', () => {
  assert.equal(isDone(tapAll('mince', ['rice', 'mince']).order), false);
  assert.equal(isDone(tapAll('mince', ['rice', 'mince', 'veggies']).order), true);
});

test('a tofu meal is tofu alone', () => {
  assert.equal(isDone(tapAll('tofu', ['tofu']).order), true);
});

test('an ingredient the meal does not need is refused, and so is one already in', () => {
  const { order, results } = tapAll('chicken', ['mince', 'tofu', 'rice', 'rice']);
  assert.deepEqual(results, ['wrong', 'wrong', 'in', 'again']);
  assert.deepEqual(order.added, ['rice']);
  assert.deepEqual(tapAll('tofu', ['rice']).results, ['wrong']);
});

test('the timer starts at 7 s for a three-ingredient meal and 4 s for the tofu meal', () => {
  assert.equal(orderTime('chicken', 0), 7000);
  assert.equal(orderTime('mince', 0), 7000);
  assert.equal(orderTime('tofu', 0), 4000);
});

test('each meal in a row takes 0.3 s off, down to 4 s and 2.5 s', () => {
  assert.equal(orderTime('chicken', 1), 6700);
  assert.equal(orderTime('mince', 4), 5800);
  assert.equal(orderTime('chicken', 10), 4000);
  assert.equal(orderTime('chicken', 25), 4000);
  assert.equal(orderTime('tofu', 3), 3100);
  assert.equal(orderTime('tofu', 5), 2500);
  assert.equal(orderTime('tofu', 25), 2500);
});

test('a run of meals speeds the timer up and a timeout resets it', () => {
  let streak = 0;
  for (let i = 0; i < 6; i++) streak = streakAfter(streak, 'done');
  assert.equal(orderTime('chicken', streak), 5200);
  streak = streakAfter(streak, 'timeout');
  assert.equal(orderTime('chicken', streak), 7000);
  assert.equal(orderTime('tofu', streak), 4000);
});

test('meals come shuffled, each once in every three tickets', () => {
  // A fixed sequence of random numbers stands in for Math.random.
  const rolls = [0.9, 0.1, 0.5, 0.2, 0.7, 0.3, 0.6, 0.4];
  let n = 0;
  const random = () => rolls[n++ % rolls.length]!;
  let bag: Meal[] = [];
  let last: Meal | null = null;
  const dealt: Meal[] = [];
  for (let i = 0; i < 9; i++) {
    const d = dealMeal(bag, last, random);
    bag = d.bag;
    last = d.meal;
    dealt.push(d.meal);
  }
  for (let i = 0; i < 9; i += 3) assert.deepEqual([...dealt.slice(i, i + 3)].sort(), ['chicken', 'mince', 'tofu']);
  for (let i = 1; i < 9; i++) assert.notEqual(dealt[i], dealt[i - 1], `tickets ${i} and ${i + 1} differ`);
});
