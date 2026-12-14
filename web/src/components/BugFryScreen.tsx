import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { ActivityProps } from '../activities.ts';
import { lookOf } from '../habits.ts';
import { css } from '../theme.ts';
import { Switch } from './Switch.tsx';

/**
 * Bug Fry: the start screen, then the game itself until ✕. COOK is a real
 * switch inside its label, like FIGHT, so the tap that starts it gives the
 * iPhone's haptic tick and unlocks sound.
 */
export function BugFryScreen({ habit, sound, onClose }: ActivityProps) {
  const [playing, setPlaying] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!playing || !hostRef.current) return;
    const host = hostRef.current;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void import('../effects/cook/fry.ts').then(async ({ startFry }) => {
      const game = await startFry({ host, sound });
      if (cancelled) game.stop();
      else stop = game.stop;
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [playing, sound]);

  const start = () => {
    // Unlock sound inside the tap itself.
    sound.unlock();
    setPlaying(true);
  };

  return (
    <div className="fight bug-fry" data-testid="bug-fry" data-step={playing ? 'playing' : 'ready'} style={{ '--tier': css(lookOf(habit.id).colour) } as CSSProperties}>
      {playing ? (
        <>
          <div className="fight-stage" ref={hostRef} data-testid="bug-fry-stage" />
          <button type="button" className="fight-quit" onClick={onClose} aria-label="Leave Bug Fry">
            ✕
          </button>
        </>
      ) : (
        <div className="fight-panel">
          <p className="fight-kicker">TONIGHT’S REWARD</p>
          <h2 className="fight-title">BUG FRY</h2>
          <p className="fight-blurb">
            The Spaghetti Code is every tangle you put off. Bugs crawl out of it: tap one to flick it into the wok. Fry twelve and the code snaps straight.
          </p>
          <label className="fight-go" data-testid="bug-fry-start">
            COOK
            <Switch className="hidden-switch" checked={false} label="Cook" onChange={start} testId="bug-fry-switch" />
          </label>
          <button type="button" className="fight-back" onClick={onClose}>
            Back to tonight
          </button>
        </div>
      )}
    </div>
  );
}
