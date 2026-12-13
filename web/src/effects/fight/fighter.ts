import type { Graphics } from 'pixi.js';

/**
 * What a minigame opponent is: a drawing in code, its hit zones and its lines.
 * The engine (engine.ts) fights any fighter; the Slacker (slacker.ts) is the
 * first. A later habit's thug, such as a gym thug, is another FighterDef.
 */

export type Mood = 'idle' | 'hurt' | 'ko';

export interface Circle {
  x: number;
  y: number;
  r: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FighterDef {
  /** Shown on the start screen, such as "The Slacker". */
  name: string;
  /** The drawing's size in its own units; feet stand at the bottom centre. */
  width: number;
  height: number;
  /** Draws the fighter in one mood, inside 0..width by 0..height. */
  draw(g: Graphics, mood: Mood): void;
  /** Hit zones in the drawing's units. */
  zones: { head: Circle; body: Box; legs: Box };
  /** Speech bubbles while it stands, one picked every few seconds. */
  taunts: readonly string[];
  /** Its last words when the round runs out with it still standing. */
  winLine: string;
}
