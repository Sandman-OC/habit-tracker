import type { TierStatus } from '@habit/shared';

const MILESTONE_LINES: Record<string, string[]> = {
  Spark: ['Night 1. The spark is lit. Now feed it.'],
  Ignite: ['Three nights straight. IGNITE. The fire caught.'],
  Fury: ['SEVEN NIGHTS. FURY UNLOCKED. The ground is shaking.'],
  Rampage: ['Fourteen nights. RAMPAGE. Nothing stops this now.'],
  Ascend: ['A full month. ASCEND. You are not the same person.'],
  Overdrive: ['Sixty nights. OVERDRIVE. The meter is broken.'],
  Legend: ['ONE HUNDRED NIGHTS. LEGEND. They will tell stories.'],
  Mythic: ['180 nights. MYTHIC. Reality is cracking around you.'],
  Transcend: ['A WHOLE YEAR. TRANSCEND. Gold forever.'],
  Eternal: ['Another hundred nights. ETERNAL. Add a mark to the wall.'],
};

const NIGHTLY_LINES = [
  'Checked in. The streak lives. Night {n}.',
  'Night {n} sealed. Tomorrow fears you.',
  'Night {n}. {tier} holds. Do not blink.',
  'Another night banked: {n}. Keep the chain hot.',
  'Night {n} in the books. {tier} energy.',
  'Seal slammed. Night {n}. Unbroken.',
];

/**
 * One short line for the chat to relay after a check-in. The pick is fixed by
 * the night, so asking twice on one night gives the same words.
 */
export function hypeLine(night: string, streak: number, tier: TierStatus | null, milestone: boolean): string {
  const tierName = tier?.name ?? 'Spark';
  if (milestone) {
    const key = tier && tier.eternalMarks > 0 && streak > tier.nights ? 'Eternal' : tierName;
    return pick(MILESTONE_LINES[key] ?? MILESTONE_LINES.Spark!, night);
  }
  return pick(NIGHTLY_LINES, night).replace('{n}', String(streak)).replace('{tier}', tierName.toUpperCase());
}

function pick(lines: string[], seed: string): string {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return lines[h % lines.length]!;
}
