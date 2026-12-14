import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { ActivityProps } from '../activities.ts';
import { platesFor } from '../effects/iron/rules.ts';
import { css } from '../theme.ts';
import { lookOf } from '../habits.ts';
import { Switch } from './Switch.tsx';

/**
 * Iron Slam, the gym's activity: a start screen, then the slam itself until
 * you leave. LIFT is a real switch inside its label, like the fight's FIGHT,
 * so the tap that starts gives the iPhone's haptic tick and unlocks sound.
 */
export function IronSlamScreen({ habit, sound, onClose }: ActivityProps) {
  const [round, setRound] = useState(0);
  const hostRef = useRef<HTMLDivElement>(null);
  const plates = platesFor(habit.week);

  useEffect(() => {
    if (round === 0 || !hostRef.current) return;
    const host = hostRef.current;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void import('../effects/iron/slam.ts').then(async ({ startSlam }) => {
      const slam = await startSlam({ host, plates, sound });
      if (cancelled) slam.stop();
      else stop = slam.stop;
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [round, plates, sound]);

  const start = () => {
    sound.unlock();
    setRound((r) => r + 1);
  };

  return (
    <div className="fight" data-testid="iron-slam" data-step={round ? 'playing' : 'ready'} style={{ '--tier': css(lookOf(habit.id).colour) } as CSSProperties}>
      {round ? (
        <>
          <div className="fight-stage" ref={hostRef} data-testid="slam-stage" key={round} />
          <button type="button" className="fight-quit" onClick={onClose} aria-label="Leave Iron Slam">
            ✕
          </button>
        </>
      ) : (
        <div className="fight-panel">
          <p className="fight-kicker">TONIGHT’S REWARD</p>
          <h2 className="fight-title">IRON SLAM</h2>
          <p className="fight-blurb">The Excuse wants you out of the gym. Tap fast to press the bar overhead, then swipe down and crush it.</p>
          <p className="fight-power" data-testid="slam-plates">
            {plates} {plates === 1 ? 'PLATE' : 'PLATES'}
            <br />
            ONE PER GYM SESSION THIS WEEK
          </p>
          <label className="fight-go" data-testid="slam-start">
            LIFT
            <Switch className="hidden-switch" checked={false} label="Lift" onChange={start} testId="slam-switch" />
          </label>
          <button type="button" className="fight-back" onClick={onClose}>
            Back to tonight
          </button>
        </div>
      )}
    </div>
  );
}
