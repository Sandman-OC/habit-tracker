import type { Graphics } from 'pixi.js';
import type { FighterDef, Mood } from './fighter.ts';

/**
 * The Slacker: the urge to skip tonight, as a slouching thug in a hoodie and
 * sweatpants with bedhead, half-shut eyes and his phone in his hand. Drawn
 * here in code from plain shapes; he is nobody from an existing story.
 */

const INK = 0x0b0710;
const SKIN = 0xe7b088;
const HOODIE = 0x4a5266;
const HOODIE_DARK = 0x363c4d;
const PANTS = 0x8b909d;
const PANTS_DARK = 0x6c717e;
const HAIR = 0x1d1922;
const LINE = { width: 4, color: INK, join: 'round' as const, cap: 'round' as const };
const THIN = { width: 2.5, color: INK, join: 'round' as const, cap: 'round' as const };

function bodyAndClothes(g: Graphics) {
  // Legs and slides.
  g.poly([58, 276, 118, 276, 112, 376, 72, 376]).fill(PANTS).stroke(LINE);
  g.poly([122, 276, 184, 276, 170, 376, 128, 376]).fill(PANTS).stroke(LINE);
  g.roundRect(70, 364, 44, 14, 4).fill(PANTS_DARK).stroke(THIN);
  g.roundRect(126, 364, 46, 14, 4).fill(PANTS_DARK).stroke(THIN);
  g.roundRect(76, 376, 30, 14, 5).fill(0xf2f2f2).stroke(THIN);
  g.roundRect(136, 376, 30, 14, 5).fill(0xf2f2f2).stroke(THIN);
  g.ellipse(90, 391, 30, 8).fill(0x24212c).stroke(LINE);
  g.ellipse(152, 391, 30, 8).fill(0x24212c).stroke(LINE);

  // The hood hangs behind the head.
  g.ellipse(120, 118, 74, 56).fill(HOODIE_DARK).stroke(LINE);

  // Slouched hoodie torso with a belly.
  g.poly([50, 166, 82, 140, 158, 140, 190, 166, 204, 280, 36, 280]).fill(HOODIE).stroke(LINE);
  g.ellipse(120, 266, 78, 22).fill(HOODIE).stroke(LINE);
  g.rect(44, 248, 152, 18).fill(HOODIE);
  g.roundRect(78, 216, 84, 36, 8).fill(HOODIE_DARK).stroke(THIN);
  g.moveTo(108, 150).lineTo(104, 198).stroke({ ...THIN, color: 0xe8e8e8 });
  g.moveTo(132, 150).lineTo(137, 196).stroke({ ...THIN, color: 0xe8e8e8 });

  // Left arm hangs limp.
  g.poly([50, 166, 32, 252, 50, 258, 70, 188]).fill(HOODIE).stroke(LINE);
  g.circle(40, 262, 13).fill(SKIN).stroke(LINE);

  // Right arm holds the phone up to his chest, glowing.
  g.poly([190, 166, 214, 232, 184, 250, 174, 232, 194, 222, 176, 184]).fill(HOODIE).stroke(LINE);
  g.roundRect(160, 204, 28, 44, 6).fill(0x15131a).stroke(LINE);
  g.roundRect(164, 209, 20, 32, 3).fill(0x8fdcff);
  g.circle(178, 242, 13).fill(SKIN).stroke(LINE);
}

function head(g: Graphics) {
  g.circle(64, 96, 11).fill(SKIN).stroke(LINE);
  g.circle(176, 96, 11).fill(SKIN).stroke(LINE);
  g.circle(120, 92, 56).fill(SKIN).stroke(LINE);
  // Bedhead.
  g.poly([62, 90, 56, 48, 74, 60, 76, 26, 96, 48, 106, 14, 122, 44, 142, 16, 148, 48, 170, 30, 168, 60, 186, 56, 178, 90, 162, 64, 120, 58, 80, 66])
    .fill(HAIR)
    .stroke(LINE);
}

function stubble(g: Graphics) {
  for (const [x, y] of [
    [96, 136],
    [104, 141],
    [113, 143],
    [124, 143],
    [134, 140],
    [142, 135],
    [100, 131],
    [140, 129],
  ] as const)
    g.circle(x, y, 1.4).fill(0x6b4a3a);
}

function faceIdle(g: Graphics) {
  for (const x of [98, 142]) {
    g.ellipse(x, 98, 12, 8).fill(0xffffff).stroke(THIN);
    g.circle(x + 2, 100, 5).fill(INK);
    // Heavy lids: he can barely be bothered to open his eyes.
    g.poly([x - 14, 98, x - 12, 88, x + 12, 88, x + 14, 98]).fill(SKIN);
    g.moveTo(x - 13, 97).lineTo(x + 13, 97).stroke({ ...LINE, width: 3.5 });
    g.moveTo(x - 10, 110).quadraticCurveTo(x, 115, x + 10, 110).stroke({ width: 2, color: 0x8a5a7a });
  }
  g.moveTo(86, 80).lineTo(110, 83).stroke(LINE);
  g.moveTo(130, 83).lineTo(154, 79).stroke(LINE);
  // A smirk: tomorrow, maybe.
  g.moveTo(102, 128).quadraticCurveTo(122, 133, 140, 121).stroke(LINE);
  stubble(g);
}

function faceHurt(g: Graphics) {
  g.moveTo(86, 90).lineTo(104, 98).lineTo(86, 106).stroke({ ...LINE, width: 5 });
  g.moveTo(154, 90).lineTo(136, 98).lineTo(154, 106).stroke({ ...LINE, width: 5 });
  g.moveTo(84, 76).lineTo(108, 86).stroke(LINE);
  g.moveTo(156, 76).lineTo(132, 86).stroke(LINE);
  g.ellipse(98, 118, 12, 6).fill({ color: 0xff3b3b, alpha: 0.55 });
  g.ellipse(120, 132, 18, 14).fill(0x5a0d18).stroke(LINE);
  g.rect(108, 120, 24, 6).fill(0xffffff);
  g.poly([176, 58, 182, 72, 176, 78, 170, 72]).fill(0x8fdcff).stroke(THIN);
  g.poly([60, 62, 66, 76, 60, 82, 54, 76]).fill(0x8fdcff).stroke(THIN);
  stubble(g);
}

function faceKo(g: Graphics) {
  for (const x of [98, 142]) {
    g.moveTo(x - 10, 90).lineTo(x + 10, 106).stroke({ ...LINE, width: 5 });
    g.moveTo(x + 10, 90).lineTo(x - 10, 106).stroke({ ...LINE, width: 5 });
  }
  // A lump rising on his head and a black eye.
  g.circle(146, 44, 13).fill(0xf08a7a).stroke(LINE);
  g.circle(98, 98, 18).fill({ color: 0x6a2a7a, alpha: 0.35 });
  g.moveTo(98, 126).quadraticCurveTo(108, 138, 120, 128).quadraticCurveTo(132, 138, 144, 126).stroke(LINE);
  g.ellipse(124, 142, 8, 11).fill(0xff6f8a).stroke(THIN);
  stubble(g);
}

function drawSlacker(g: Graphics, mood: Mood) {
  bodyAndClothes(g);
  head(g);
  if (mood === 'idle') faceIdle(g);
  else if (mood === 'hurt') faceHurt(g);
  else faceKo(g);
}

export const SLACKER: FighterDef = {
  name: 'The Slacker',
  width: 240,
  height: 400,
  draw: drawSlacker,
  zones: {
    head: { x: 120, y: 90, r: 62 },
    body: { x: 32, y: 140, w: 176, h: 140 },
    legs: { x: 56, y: 280, w: 130, h: 120 },
  },
  taunts: ['Skip tonight.', 'Tomorrow, maybe.', 'One night off won’t hurt.', 'You’re tired anyway.', 'Nobody’s counting.', 'Just scroll a bit.'],
  winLine: 'See you tomorrow night…',
};
