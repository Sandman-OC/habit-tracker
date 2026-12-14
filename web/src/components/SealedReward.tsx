import type { CSSProperties } from 'react';
import { css, tierColour } from '../theme.ts';
import type { Celebration } from '../api.ts';
import { Switch } from './Switch.tsx';

export interface SealedRewardProps {
  /** The habit's newest unseen tick. */
  celebration: Celebration;
  habitName: string;
  /** How many unseen ticks of this habit the seal holds. */
  count: number;
  /** The habit's colour; the evening check-in uses its tier's instead. */
  colour: number;
  /** The tick's line, such as "QUOTA MET · 2 / 2 THIS WEEK". */
  line: string;
  onBreak(): void;
}

/**
 * A tick made by chat leaves its reward unplayed. This seal covers the
 * screen until a finger breaks it; that tap is what lets the phone play
 * sound and give its haptic tick, which a chat message never can. Each
 * habit with unseen ticks gets its own seal, one after another.
 */
export function SealedReward({ celebration, habitName, count, colour, line, onBreak }: SealedRewardProps) {
  const checkIn = celebration.nightNumber !== null;
  const tint = css(checkIn ? tierColour(celebration.tier?.level) : colour);
  const kicker = checkIn ? (celebration.milestone ? 'MILESTONE REWARD' : 'TONIGHT’S REWARD') : `${habitName.toUpperCase()} REWARD`;
  return (
    <div className="sealed" data-testid="sealed-reward" data-habit={celebration.habitId} style={{ '--tier': tint } as CSSProperties}>
      <label className="sealed-button">
        <span className="sealed-kicker">{kicker}</span>
        <span className={`sealed-disc${checkIn ? '' : ' habit'}`} aria-hidden="true">
          <span className="sealed-night">{checkIn ? celebration.nightNumber : count > 1 ? `×${count}` : '✓'}</span>
        </span>
        <span className="sealed-title">Tap to break the seal</span>
        <span className="sealed-sub">{checkIn ? `Night ${celebration.nightNumber} · ${celebration.tier?.name ?? 'Spark'}` : line}</span>
        <Switch className="hidden-switch" checked={false} label="Break the seal" onChange={onBreak} testId="seal-switch" />
      </label>
    </div>
  );
}
