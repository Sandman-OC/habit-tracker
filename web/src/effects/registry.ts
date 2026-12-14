import type { NextMilestone, TierStatus } from '@habit/shared';
import type { Checkin, HabitToday } from '../api.ts';
import type { Sound } from './sound.ts';

/**
 * Which effect a tick plays, keyed by the habit's `effect` slug from the
 * server's habits table. A slug with no entry here plays the colour burst
 * (burst.ts), so a habit can go live before its own effect is built.
 *
 * Entries load their code on first use: PixiJS and each effect's drawing
 * stay out of the first screen's download.
 */

export interface TickEffectOptions {
  habit: HabitToday;
  /** The tick being celebrated; for a sealed reward, the habit's newest unseen tick. */
  checkin: Checkin;
  /** How many unseen ticks this reward stands for: more than 1 only for a sealed reward. */
  count: number;
  /** Such as "QUOTA MET · 2 / 2 THIS WEEK", from tickLine(). */
  line: string;
  colour: number;
  /** The dashboard element: effects may shake or filter it. */
  root: HTMLElement;
  /** The habit's row, in viewport pixels. */
  target: { x: number; y: number };
  sound: Sound;
  /** True when a tap on the sealed reward started it. */
  sealBroken: boolean;
  /** Set only for the evening check-in: the streak night this tick reached. */
  streak: { nightNumber: number; tier: TierStatus | null; milestone: boolean; next: NextMilestone } | null;
}

export interface Playing {
  done: Promise<void>;
  skip(): void;
}

export type TickEffect = (o: TickEffectOptions) => Promise<Playing>;

export interface EffectEntry {
  /** Shown in the effect's label for screen readers. */
  name: string;
  load(): Promise<TickEffect>;
}

export const EFFECTS: Record<string, EffectEntry> = {
  'seal-slam': {
    name: 'Seal slam',
    load: async () => {
      const [{ playEffect }, { planEffect }, { playBurst }] = await Promise.all([import('./stage.ts'), import('./plan.ts'), import('./burst.ts')]);
      return (o) => {
        // The seal slam is drawn from the streak night; a check-in always has one.
        if (!o.streak) return playBurst(o);
        const { nightNumber, tier, milestone, next } = o.streak;
        const nextLine = `NEXT: ${next.name.toUpperCase()} IN ${next.remaining} ${next.remaining === 1 ? 'NIGHT' : 'NIGHTS'}`;
        return playEffect({
          plan: planEffect({ checkinId: o.checkin.id, nightNumber, tier, milestone }),
          root: o.root,
          target: o.target,
          sound: o.sound,
          nextLine,
          sealBroken: o.sealBroken,
        });
      };
    },
  },
  'resume-strike': {
    name: 'Résumé Strike',
    load: async () => (await import('./resume/strike.ts')).playResumeStrike,
  },
  'iron-drop': {
    name: 'Iron Drop',
    load: async () => (await import('./iron/drop.ts')).playIronDrop,
  },
  'tidal-burst': {
    name: 'Tidal Burst',
    load: async () => (await import('./water/tidal.ts')).playTidalBurst,
  },
  'squad-up': {
    name: 'Squad Up',
    load: async () => (await import('./friends/squad.ts')).playSquadUp,
  },
  'full-recharge': {
    name: 'Full Recharge',
    load: async () => (await import('./sleep/recharge.ts')).playFullRecharge,
  },
  'stride-dash': {
    name: 'Stride Dash',
    load: async () => (await import('./walk/stride.ts')).playStrideDash,
  },
  'sparkle-sweep': {
    name: 'Sparkle Sweep',
    load: async () => (await import('./clean/sweep.ts')).playSparkleSweep,
  },
  'clean-plate': {
    name: 'Clean Plate',
    load: async () => (await import('./diet/plate.ts')).playCleanPlate,
  },
  'let-him-cook': {
    name: 'Let Him Cook',
    load: async () => (await import('./cook/cook.ts')).playLetHimCook,
  },
  'knife-rush': {
    name: 'Knife Rush',
    load: async () => (await import('./prep/knife.ts')).playKnifeRush,
  },
};

export async function loadTickEffect(slug: string): Promise<TickEffect> {
  const entry = EFFECTS[slug];
  if (entry) return entry.load();
  return (await import('./burst.ts')).playBurst;
}
