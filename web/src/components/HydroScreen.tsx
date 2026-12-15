import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { ActivityProps } from '../activities.ts';
import { lookOf } from '../habits.ts';
import { css } from '../theme.ts';
import { Switch } from './Switch.tsx';

/**
 * Hydro Hunk: the start screen, then the beach itself until ✕. TOSS is a real
 * switch inside its label, like FIGHT, so the tap that starts it gives the
 * iPhone's haptic tick and unlocks sound.
 */
export function HydroScreen({ habit, sound, onClose }: ActivityProps) {
  const [playing, setPlaying] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!playing || !hostRef.current) return;
    const host = hostRef.current;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void import('../effects/water/hydro.ts').then(async ({ startHydro }) => {
      const game = await startHydro({ host, sound });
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
    <div className="fight hydro" data-testid="hydro" data-step={playing ? 'playing' : 'ready'} style={{ '--tier': css(lookOf(habit.id).colour) } as CSSProperties}>
      {playing ? (
        <>
          <div className="fight-stage" ref={hostRef} data-testid="hydro-stage" />
          <button type="button" className="fight-quit" onClick={onClose} aria-label="Leave Hydro Hunk">
            ✕
          </button>
        </>
      ) : (
        <div className="fight-panel">
          <p className="fight-kicker">TONIGHT’S REWARD</p>
          <h2 className="fight-title">HYDRO HUNK</h2>
          <p className="fight-blurb">
            A skinny guy on the beach needs water. Flick the bottle up to toss it to him. Every catch bulks him up and draws a crowd. Twelve, and he can’t hold it in.
          </p>
          <label className="fight-go" data-testid="hydro-start">
            TOSS
            <Switch className="hidden-switch" checked={false} label="Toss" onChange={start} testId="hydro-switch" />
          </label>
          <button type="button" className="fight-back" onClick={onClose}>
            Back to tonight
          </button>
        </div>
      )}
    </div>
  );
}
