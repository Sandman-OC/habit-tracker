import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { ActivityProps } from '../activities.ts';
import { goldBoxesFor } from '../effects/prep/rules.ts';
import { lookOf } from '../habits.ts';
import { css } from '../theme.ts';
import { Switch } from './Switch.tsx';

/**
 * Prep Rhythm, food prep's activity: a start screen, then the board until
 * you leave. CHOP is a real switch inside its label, like the fight's FIGHT,
 * so the tap that starts gives the iPhone's haptic tick and unlocks sound.
 */
export function PrepRhythmScreen({ habit, sound, onClose }: ActivityProps) {
  const [round, setRound] = useState(0);
  const hostRef = useRef<HTMLDivElement>(null);
  const gold = goldBoxesFor(habit.week);

  useEffect(() => {
    if (round === 0 || !hostRef.current) return;
    const host = hostRef.current;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void import('../effects/prep/rhythm.ts').then(async ({ startRhythm }) => {
      const rhythm = await startRhythm({ host, gold, sound });
      if (cancelled) rhythm.stop();
      else stop = rhythm.stop;
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [round, gold, sound]);

  const start = () => {
    sound.unlock();
    setRound((r) => r + 1);
  };

  return (
    <div className="fight" data-testid="prep-rhythm" data-step={round ? 'playing' : 'ready'} style={{ '--tier': css(lookOf(habit.id).colour) } as CSSProperties}>
      {round ? (
        <>
          <div className="fight-stage" ref={hostRef} data-testid="rhythm-stage" key={round} />
          <button type="button" className="fight-quit" onClick={onClose} aria-label="Leave Prep Rhythm">
            ✕
          </button>
        </>
      ) : (
        <div className="fight-panel">
          <p className="fight-kicker">TONIGHT’S REWARD</p>
          <h2 className="fight-title">PREP RHYTHM</h2>
          <p className="fight-blurb">
            The Takeout Goblin wants you ordering in. Tap as each vegetable crosses the knife line. Four clean chops fill a meal box that slams shut on it.
          </p>
          <p className="fight-power" data-testid="rhythm-gold">
            {gold} GOLD {gold === 1 ? 'BOX' : 'BOXES'}, ×3 EACH
            <br />
            ONE PER FOOD PREP THIS WEEK
          </p>
          <label className="fight-go" data-testid="rhythm-start">
            CHOP
            <Switch className="hidden-switch" checked={false} label="Chop" onChange={start} testId="rhythm-switch" />
          </label>
          <button type="button" className="fight-back" onClick={onClose}>
            Back to tonight
          </button>
        </div>
      )}
    </div>
  );
}
