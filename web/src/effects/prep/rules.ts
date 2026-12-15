/**
 * The rules behind food prep's activity, Kitchen Rush. Pure functions, so the
 * unit tests read them without a page.
 *
 * An order ticket names a meal; each meal is a set of ingredients, tapped
 * into the meal box in any order before the ticket's timer runs out. Every
 * meal finished in a row takes STEP_MS off the next ticket's time, down to a
 * floor; a timeout puts the time back to the start. Nothing is scored.
 */

export type Ingredient = 'rice' | 'veggies' | 'mince' | 'chicken' | 'tofu';

/** Left to right, the order the bins sit along the counter. */
export const INGREDIENTS: readonly Ingredient[] = ['rice', 'veggies', 'mince', 'chicken', 'tofu'];

export type Meal = 'chicken' | 'mince' | 'tofu';

export const MEALS: readonly Meal[] = ['chicken', 'mince', 'tofu'];

export interface Recipe {
  title: string;
  needs: readonly Ingredient[];
}

/** The captain's recipes, as written. */
export const RECIPES: Record<Meal, Recipe> = {
  chicken: { title: 'CHICKEN MEAL', needs: ['chicken', 'rice', 'veggies'] },
  mince: { title: 'MINCE MEAL', needs: ['mince', 'rice', 'veggies'] },
  tofu: { title: 'TOFU MEAL', needs: ['tofu'] },
};

/** A three-ingredient ticket's time, and its floor. */
export const FULL_MS = 7000;
export const FULL_FLOOR_MS = 4000;
/** A one-ingredient ticket's time, and its floor. */
export const SINGLE_MS = 4000;
export const SINGLE_FLOOR_MS = 2500;
/** Taken off the next ticket's time for every meal finished in a row. */
export const STEP_MS = 300;

/** A ticket's time in milliseconds, after `streak` meals finished in a row. */
export function orderTime(meal: Meal, streak: number): number {
  const single = RECIPES[meal].needs.length === 1;
  const [start, floor] = single ? [SINGLE_MS, SINGLE_FLOOR_MS] : [FULL_MS, FULL_FLOOR_MS];
  return Math.max(floor, start - STEP_MS * Math.max(0, streak));
}

/** The streak after a ticket ends: one more when done, back to none on a timeout. */
export const streakAfter = (streak: number, end: 'done' | 'timeout') => (end === 'done' ? streak + 1 : 0);

export interface Order {
  meal: Meal;
  /** What is in the box so far, in the order it went in. */
  added: readonly Ingredient[];
}

/**
 * What a tap on `ing` does to `order`: in goes into the box; wrong is not in
 * the recipe and again is already in, and both bounce off, leaving the order
 * as it was.
 */
export function addIngredient(order: Order, ing: Ingredient): { order: Order; result: 'in' | 'wrong' | 'again' } {
  if (!RECIPES[order.meal].needs.includes(ing)) return { order, result: 'wrong' };
  if (order.added.includes(ing)) return { order, result: 'again' };
  return { order: { ...order, added: [...order.added, ing] }, result: 'in' };
}

/** Every ingredient the recipe needs is in the box. */
export const isDone = (order: Order) => RECIPES[order.meal].needs.every((n) => order.added.includes(n));

/**
 * Deals the next meal from a shuffled bag of the three, refilling it when
 * empty, so every meal comes once in each three tickets. A refilled bag never
 * starts with the meal just dealt. Returns the meal and the bag left.
 */
export function dealMeal(bag: readonly Meal[], last: Meal | null, random: () => number = Math.random): { meal: Meal; bag: Meal[] } {
  let left = [...bag];
  if (left.length === 0) {
    left = [...MEALS];
    for (let i = left.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [left[i], left[j]] = [left[j]!, left[i]!];
    }
    if (left[0] === last) left.push(left.shift()!);
  }
  const meal = left.shift()!;
  return { meal, bag: left };
}
