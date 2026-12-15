/**
 * The numbers behind the friends habit's activity, Tag Team: how many
 * friends join, how a tap's timing is graded, how much each high-five
 * charges the ENERGY meter, and how a held finger charges and fires the
 * Twin Wave. Pure functions, so the unit tests read the same numbers the
 * activity plays by.
 */

import { FINISHER_HIT, type ImpactPreset } from '../impact.ts';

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

/** Seconds of holding that fill the Twin Wave's charge; past this the ball trembles and asks to be let go. */
export const CHARGE_S = 1.5;

/** How full the Twin Wave's ball of light is after `heldS` seconds of holding, 0 to 1. */
export const chargeAt = (heldS: number) => Math.min(1, Math.max(0, heldS / CHARGE_S));

/**
 * Whether letting go after `heldS` seconds fires the Twin Wave. Only a full
 * charge fires, so a short tap, or a hold let go too soon, never does: the
 * ball fades and the next hold starts again from nothing.
 */
export const firesOnRelease = (heldS: number) => isFull(chargeAt(heldS));

/** World seconds the Loner Shade holds the beam back, pushed backwards, before it breaks. */
export const BRACE_S = 0.8;

/** World seconds from the shade blowing apart until it gathers itself back from its fragments. */
export const REFORM_AFTER_S = 3;

/**
 * The Twin Wave breaking through: the impact kit's Finisher stretched to ten
 * impact frames of 120 ms, the whole 1.2 s a freeze, then slow motion as the
 * shade blows apart.
 */
export const TWIN_WAVE_HIT: ImpactPreset = {
  ...FINISHER_HIT,
  looks: ['black', 'white', 'tint', 'ink', 'black', 'white', 'tint', 'ink', 'white', 'black'],
  frameMs: 120,
  freezeMs: 1200,
  slowMs: 1400,
  slowRate: 0.3,
  punch: 0.22,
  shake: 34,
};
