import type { CSSProperties } from 'react';
import { css, tierColour } from '../theme.ts';
import type { Celebration } from '../api.ts';
import { Switch } from './Switch.tsx';

/**
 * A check-in made by chat leaves its celebration unplayed. This seal covers
 * the screen until a finger breaks it; that tap is what lets the phone play
 * sound and give its haptic tick, which a chat message never can.
 */
export function SealedReward({ celebration, onBreak }: { celebration: Celebration; onBreak(): void }) {
  const colour = css(tierColour(celebration.tier?.level));
  return (
    <div className="sealed" data-testid="sealed-reward" style={{ '--tier': colour } as CSSProperties}>
      <label className="sealed-button">
        <span className="sealed-kicker">{celebration.milestone ? 'MILESTONE REWARD' : 'TONIGHT’S REWARD'}</span>
        <span className="sealed-disc" aria-hidden="true">
          <span className="sealed-night">{celebration.nightNumber}</span>
        </span>
        <span className="sealed-title">Tap to break the seal</span>
        <span className="sealed-sub">
          Night {celebration.nightNumber} · {celebration.tier?.name ?? 'Spark'}
        </span>
        <Switch className="hidden-switch" checked={false} label="Break the seal" onChange={onBreak} testId="seal-switch" />
      </label>
    </div>
  );
}
