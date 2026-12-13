/** Each tier's colour, by level (1 Spark ... 9 Transcend). */
export const TIER_COLOURS: Record<number, number> = {
  1: 0xffd23f,
  2: 0xff8a1f,
  3: 0xff3b3b,
  4: 0xf2f2f2,
  5: 0x4fc3ff,
  6: 0xb04bff,
  7: 0xff2d95,
  8: 0x39ffb0,
  9: 0xffcc33,
};

export const NO_TIER_COLOUR = 0x8a8496;

export function tierColour(level: number | null | undefined): number {
  return level ? (TIER_COLOURS[level] ?? NO_TIER_COLOUR) : NO_TIER_COLOUR;
}

export function css(colour: number): string {
  return `#${colour.toString(16).padStart(6, '0')}`;
}
