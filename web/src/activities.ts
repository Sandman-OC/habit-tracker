import type { ComponentType } from 'react';
import type { TierStatus } from '@habit/shared';
import type { HabitToday } from './api.ts';
import { BugFryScreen } from './components/BugFryScreen.tsx';
import { CouchScreen } from './components/CouchScreen.tsx';
import { CutterScreen } from './components/CutterScreen.tsx';
import { FightScreen } from './components/FightScreen.tsx';
import { HydroScreen } from './components/HydroScreen.tsx';
import { ShurikenScreen } from './components/ShurikenScreen.tsx';
import { IronSlamScreen } from './components/IronSlamScreen.tsx';
import { TagTeamScreen } from './components/TagTeamScreen.tsx';
import { LightsOutScreen } from './components/LightsOutScreen.tsx';
import { ScrubScreen } from './components/ScrubScreen.tsx';
import { KitchenRushScreen } from './components/KitchenRushScreen.tsx';
import type { Sound } from './effects/sound.ts';

/**
 * The activity a habit's Play button opens, keyed by the habit's `minigame`
 * slug from the server's habits table. A habit whose slug has no entry here
 * shows no Play button.
 */

export interface ActivityProps {
  habit: HabitToday;
  tier: TierStatus | null;
  sound: Sound;
  onClose(): void;
}

export interface ActivityEntry {
  name: string;
  Screen: ComponentType<ActivityProps>;
}

export const ACTIVITIES: Record<string, ActivityEntry> = {
  'strike-the-slacker': { name: 'Strike the Slacker', Screen: FightScreen },
  'resume-shuriken': { name: 'Résumé Shuriken', Screen: ShurikenScreen },
  'iron-slam': { name: 'Iron Slam', Screen: IronSlamScreen },
  // The slug keeps its first game's name, so the server and saved habits stay as they are.
  'tidal-cannon': { name: 'Hydro Hunk', Screen: HydroScreen },
  'tag-team': { name: 'Tag Team', Screen: TagTeamScreen },
  'lights-out': { name: 'Lights Out', Screen: LightsOutScreen },
  'couch-escape': { name: 'Couch Escape', Screen: CouchScreen },
  'scrub-down': { name: 'Scrub Down', Screen: ScrubScreen },
  'craving-cutter': { name: 'Craving Cutter', Screen: CutterScreen },
  'bug-fry': { name: 'Bug Fry', Screen: BugFryScreen },
  'prep-rhythm': { name: 'Kitchen Rush', Screen: KitchenRushScreen },
};

export const activityOf = (h: HabitToday): ActivityEntry | null => (h.minigame ? (ACTIVITIES[h.minigame] ?? null) : null);
