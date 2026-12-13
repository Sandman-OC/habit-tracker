import type { CSSProperties } from 'react';
import { ETERNAL_EVERY, TIERS, type NextMilestone, type TierStatus } from '@habit/shared';
import type { FlameState } from '../clock.ts';
import { css, tierColour } from '../theme.ts';
import { Flame } from './Flame.tsx';
import { Switch } from './Switch.tsx';

interface HeroProps {
  current: number;
  tier: TierStatus | null;
  next: NextMilestone;
  flame: FlameState;
  soundOn: boolean;
  onSound(on: boolean): void;
}

/** The milestone the current tier began at, so the bar shows progress within the tier. */
function tierStart(current: number): number {
  const last = TIERS[TIERS.length - 1]!;
  if (current >= last.nights) return last.nights + Math.floor((current - last.nights) / ETERNAL_EVERY) * ETERNAL_EVERY;
  return [...TIERS].reverse().find((t) => t.nights <= current)?.nights ?? 0;
}

export function Hero({ current, tier, next, flame, soundOn, onSound }: HeroProps) {
  const colour = css(tierColour(tier?.level));
  const start = tierStart(current);
  const progress = (current - start) / (next.nights - start);
  return (
    <header className={`hero flame-state-${flame}`} style={{ '--tier': colour } as CSSProperties}>
      <div className="topbar">
        <span className="tier-name" data-testid="tier-name">
          {tier ? tier.name.toUpperCase() : 'NO STREAK YET'}
          {tier && tier.eternalMarks > 0 ? <span className="eternal"> · ETERNAL ×{tier.eternalMarks}</span> : null}
        </span>
        <label className="sound-toggle">
          <span>Sound</span>
          <Switch checked={soundOn} label="Sound" onChange={(e) => onSound(e.target.checked)} testId="sound-switch" />
        </label>
      </div>
      <div className="streak-row">
        <Flame state={flame} colour={colour} />
        <span className="streak-number" data-streak-number data-testid="streak-number">
          {current}
        </span>
      </div>
      <div className="streak-label">NIGHT STREAK</div>
      {flame === 'danger' ? (
        <div className="danger" role="alert" data-testid="danger">
          STREAK IN DANGER
        </div>
      ) : null}
      <div className="countdown" data-testid="countdown">
        <div className="countdown-text">
          <strong>{next.remaining}</strong> {next.remaining === 1 ? 'night' : 'nights'} to <strong>{next.name.toUpperCase()}</strong> ({next.nights})
        </div>
        <div className="bar">
          <div className="bar-fill" style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
      </div>
    </header>
  );
}
