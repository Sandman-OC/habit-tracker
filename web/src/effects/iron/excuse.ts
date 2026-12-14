import type { Graphics } from 'pixi.js';
import type { FighterDef, Mood } from '../fight/fighter.ts';

/**
 * The Excuse: the voice that talks you out of the gym, as a smug lounger in
 * a tracksuit and a backwards cap, waving a crumpled note. Drawn here in
 * code from plain shapes; it is nobody from an existing story. Iron Slam
 * squashes it on the same bendable mesh as the fight's Slacker.
 */

const INK = 0x0b0710;
const SKIN = 0xe0b48a;
const SUIT = 0x3b4cca;
const SUIT_DARK = 0x2c3a9e;
const CAP = 0xd7263d;
const PAPER = 0xfbfbf7;
const LINE = { width: 4, color: INK, join: 'round' as const, cap: 'round' as const };
const THIN = { width: 2.5, color: INK, join: 'round' as const, cap: 'round' as const };

function bodyAndClothes(g: Graphics) {
  // Track pants with a white stripe, and clean trainers that have never seen a gym.
  g.poly([66, 270, 118, 270, 114, 372, 74, 372]).fill(SUIT_DARK).stroke(LINE);
  g.poly([122, 270, 176, 270, 168, 372, 126, 372]).fill(SUIT_DARK).stroke(LINE);
  g.moveTo(74, 276).lineTo(78, 366).stroke({ width: 4, color: 0xffffff });
  g.moveTo(168, 276).lineTo(162, 366).stroke({ width: 4, color: 0xffffff });
  g.roundRect(62, 366, 58, 22, 9).fill(0xf1f1f6).stroke(LINE);
  g.roundRect(120, 366, 58, 22, 9).fill(0xf1f1f6).stroke(LINE);
  g.moveTo(66, 382).lineTo(116, 382).moveTo(124, 382).lineTo(174, 382).stroke(THIN);

  // Tracksuit top, unzipped over a round belly.
  g.poly([56, 160, 88, 138, 152, 138, 184, 160, 196, 276, 44, 276]).fill(SUIT).stroke(LINE);
  g.ellipse(120, 236, 50, 40).fill(0x5566dd).stroke(THIN);
  g.moveTo(120, 140).lineTo(120, 196).stroke({ width: 3, color: 0xc9ccd6 });
  g.moveTo(60, 168).lineTo(50, 270).stroke({ width: 4, color: 0xffffff });
  g.moveTo(180, 168).lineTo(190, 270).stroke({ width: 4, color: 0xffffff });

  // Left hand on the hip.
  g.poly([56, 160, 30, 214, 62, 248, 72, 226, 54, 210, 72, 182]).fill(SUIT).stroke(LINE);
  g.circle(66, 238, 12).fill(SKIN).stroke(LINE);

  // Right arm raised, waving a crumpled note: its excuse in writing.
  g.poly([184, 160, 222, 112, 236, 124, 204, 182]).fill(SUIT).stroke(LINE);
  g.poly([214, 46, 250, 40, 254, 92, 216, 100]).fill(PAPER).stroke(THIN);
  for (let i = 0; i < 4; i++) g.moveTo(222, 58 + i * 10).lineTo(244 - (i % 2) * 8, 56 + i * 10).stroke({ width: 2, color: 0x7d7290 });
  g.circle(228, 104, 12).fill(SKIN).stroke(LINE);
}

function head(g: Graphics) {
  g.circle(68, 96, 10).fill(SKIN).stroke(LINE);
  g.circle(172, 96, 10).fill(SKIN).stroke(LINE);
  g.circle(120, 92, 52).fill(SKIN).stroke(LINE);
  // Backwards cap with its peak poking out behind.
  g.poly([66, 78, 72, 46, 98, 32, 142, 32, 168, 46, 174, 78]).fill(CAP).stroke(LINE);
  g.roundRect(150, 70, 44, 12, 6).fill(0xa81b2e).stroke(THIN);
  g.rect(108, 64, 24, 8).fill(0xa81b2e);
}

function faceIdle(g: Graphics) {
  // Lazy half-shut eyes and a smug grin.
  for (const x of [100, 140]) {
    g.moveTo(x - 11, 98).lineTo(x + 10, 98).stroke({ ...LINE, width: 3.5 });
    g.moveTo(x - 8, 101).quadraticCurveTo(x, 106, x + 8, 101).stroke(THIN);
  }
  g.moveTo(88, 86).lineTo(110, 88).moveTo(130, 88).lineTo(152, 84).stroke(LINE);
  g.moveTo(98, 120).quadraticCurveTo(122, 136, 146, 116).stroke(LINE);
  g.moveTo(110, 124).lineTo(136, 124).stroke({ width: 3, color: 0xffffff });
}

function faceHurt(g: Graphics) {
  g.moveTo(90, 90).lineTo(108, 98).lineTo(90, 106).stroke({ ...LINE, width: 5 });
  g.moveTo(150, 90).lineTo(132, 98).lineTo(150, 106).stroke({ ...LINE, width: 5 });
  g.ellipse(120, 126, 16, 12).fill(0x5a0d18).stroke(LINE);
  g.rect(110, 116, 20, 5).fill(0xffffff);
  g.poly([176, 60, 182, 74, 176, 80, 170, 74]).fill(0x8fdcff).stroke(THIN);
}

function faceKo(g: Graphics) {
  for (const x of [100, 140]) {
    g.moveTo(x - 10, 90).lineTo(x + 10, 106).stroke({ ...LINE, width: 5 });
    g.moveTo(x + 10, 90).lineTo(x - 10, 106).stroke({ ...LINE, width: 5 });
  }
  g.moveTo(98, 124).quadraticCurveTo(108, 134, 120, 126).quadraticCurveTo(132, 134, 144, 124).stroke(LINE);
  g.ellipse(124, 138, 8, 10).fill(0xff6f8a).stroke(THIN);
}

function drawExcuse(g: Graphics, mood: Mood) {
  bodyAndClothes(g);
  head(g);
  if (mood === 'idle') faceIdle(g);
  else if (mood === 'hurt') faceHurt(g);
  else faceKo(g);
}

export const EXCUSE: FighterDef = {
  name: 'The Excuse',
  width: 260,
  height: 390,
  draw: drawExcuse,
  zones: {
    head: { x: 120, y: 90, r: 56 },
    body: { x: 44, y: 138, w: 152, h: 138 },
    legs: { x: 62, y: 270, w: 116, h: 120 },
  },
  taunts: ['Leg day tomorrow.', 'I’m too sore.', 'The gym’s packed.', 'Rest week, bro.', 'You trained yesterday.', 'It’s raining.'],
  winLine: 'Maybe next week.',
};
