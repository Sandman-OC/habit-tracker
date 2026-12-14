/**
 * The numbers behind the friends habit's activity, Tag Team: how many
 * friends join, how a tap's timing is graded, and how much each high-five
 * charges the team meter. Pure functions, so the unit tests read the same
 * numbers the activity plays by.
 */

/** More friends than this would not fit along the bottom of a phone's screen. */
export const MAX_FRIENDS = 5;

/** One friend for each hang-out this week, at least one so the game is playable on a first tick. */
export const friendsFor = (hangoutsThisWeek: number) => Math.min(MAX_FRIENDS, Math.max(1, Math.round(hangoutsThisWeek)));

/** Seconds a hand takes to slide from the screen's edge to the centre ring. */
export const TRAVEL_S = 1.2;
/** Seconds between one hand's arrival at the ring and the next's. */
export const HAND_EVERY_S = 1;

/** A tap this close to a hand's arrival, either side, in milliseconds, is PERFECT; within GOOD_MS it is GOOD. */
export const PERFECT_MS = 70;
export const GOOD_MS = 160;

export type Grade = 'perfect' | 'good' | 'miss';

/** How a tap `offsetMs` from a hand's arrival at the ring lands: early taps are negative. */
export function gradeTap(offsetMs: number): Grade {
  const off = Math.abs(offsetMs);
  if (off <= PERFECT_MS) return 'perfect';
  if (off <= GOOD_MS) return 'good';
  return 'miss';
}

/** What one PERFECT high-five adds to the meter with a single friend: eight fill it. */
const PERFECT_BASE = 1 / 8;
/** Each friend past the first adds this share to every high-five's charge. */
const PER_FRIEND = 0.25;
/** A miss, or a hand let past the ring, gives back this much of the meter to the Loner Shade. */
export const MISS_DRAIN = 0.05;

/** How much a high-five of this grade moves the meter, 0 to 1; a miss is negative. */
export function chargeFor(grade: Grade, friends: number): number {
  if (grade === 'miss') return -MISS_DRAIN;
  const perfect = PERFECT_BASE * (1 + PER_FRIEND * (friendsFor(friends) - 1));
  return grade === 'perfect' ? perfect : perfect / 2;
}

/** The meter after one high-five, kept between empty and full. */
export const stepMeter = (meter: number, grade: Grade, friends: number) => Math.min(1, Math.max(0, meter + chargeFor(grade, friends)));

/** A full meter fires the team blast. The small slack keeps sums of fractions such as eighths from falling a hair short. */
export const isFull = (meter: number) => meter >= 1 - 1e-9;
