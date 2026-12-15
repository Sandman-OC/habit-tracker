import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { ActivityProps } from '../activities.ts';
import { friendsFor } from '../effects/friends/rules.ts';
import { lookOf } from '../habits.ts';
import { css } from '../theme.ts';
import { Switch } from './Switch.tsx';

/**
 * Tag Team, the friends habit's activity: a start screen, then the game
 * until you leave. TEAM UP is a real switch inside its label, like the
 * fight's FIGHT, so the first tap gives the iPhone's haptic tick and
 * unlocks sound.
 */
export function TagTeamScreen({ habit, sound, onClose }: ActivityProps) {
  const [playing, setPlaying] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);
  const friends = friendsFor(habit.week);

  useEffect(() => {
    if (!playing || !hostRef.current) return;
    const host = hostRef.current;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void import('../effects/friends/tag.ts').then(async ({ startTagTeam }) => {
      const tag = await startTagTeam({ host, friends, sound });
      if (cancelled) tag.stop();
      else stop = tag.stop;
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [playing, friends, sound]);

  const start = () => {
    // Unlock sound inside the tap itself.
    sound.unlock();
    setPlaying(true);
  };

  return (
    <div className="fight" data-testid="tag-team" data-step={playing ? 'playing' : 'ready'} style={{ '--tier': css(lookOf(habit.id).colour) } as CSSProperties}>
      {playing ? (
        <>
          <div className="fight-stage" ref={hostRef} data-testid="tag-stage" />
          <button type="button" className="fight-quit" onClick={onClose} aria-label="Leave Tag Team">
            ✕
          </button>
        </>
      ) : (
        <div className="fight-panel">
          <p className="fight-kicker">TONIGHT’S REWARD</p>
          <h2 className="fight-title">TAG TEAM</h2>
          <p className="fight-blurb">
            The Loner Shade drains the colour out of everything. Tap as each friend’s hand reaches the ring to high-five. Clean timing charges your energy; once it is full, hold to charge the Twin Wave and let go.
          </p>
          <p className="fight-power" data-testid="tag-friends">
            {friends} {friends === 1 ? 'FRIEND' : 'FRIENDS'}
            <br />
            ONE PER HANG-OUT THIS WEEK
          </p>
          <label className="fight-go" data-testid="tag-start">
            TEAM UP
            <Switch className="hidden-switch" checked={false} label="Team up" onChange={start} testId="tag-switch" />
          </label>
          <button type="button" className="fight-back" onClick={onClose}>
            Back to tonight
          </button>
        </div>
      )}
    </div>
  );
}
