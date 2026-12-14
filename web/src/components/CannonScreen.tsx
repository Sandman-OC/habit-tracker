import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { ActivityProps } from '../activities.ts';
import { lookOf } from '../habits.ts';
import { css } from '../theme.ts';
import { Switch } from './Switch.tsx';

/**
 * Tidal Cannon: the start screen, then the cannon itself until Back. SPRAY is
 * a real switch inside its label, like FIGHT, so the tap that starts it gives
 * the iPhone's haptic tick and unlocks sound.
 */
export function CannonScreen({ habit, sound, onClose }: ActivityProps) {
  const [playing, setPlaying] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!playing || !hostRef.current) return;
    const host = hostRef.current;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void import('../effects/water/cannon.ts').then(async ({ startCannon }) => {
      const cannon = await startCannon({ host, sound });
      if (cancelled) cannon.stop();
      else stop = cannon.stop;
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
    <div className="fight cannon" data-testid="cannon" data-step={playing ? 'playing' : 'ready'} style={{ '--tier': css(lookOf(habit.id).colour) } as CSSProperties}>
      {playing ? (
        <>
          <div className="fight-stage" ref={hostRef} data-testid="cannon-stage" />
          <button type="button" className="fight-quit" onClick={onClose} aria-label="Leave the Tidal Cannon">
            ✕
          </button>
        </>
      ) : (
        <div className="fight-panel">
          <p className="fight-kicker">TONIGHT’S REWARD</p>
          <h2 className="fight-title">TIDAL CANNON</h2>
          <p className="fight-blurb">
            The Drought Ghoul is the thirst you ignore. Hold anywhere to spray and drag to aim. Keep the stream on it until the pressure bursts it.
          </p>
          <label className="fight-go" data-testid="cannon-start">
            SPRAY
            <Switch className="hidden-switch" checked={false} label="Spray" onChange={start} testId="cannon-switch" />
          </label>
          <button type="button" className="fight-back" onClick={onClose}>
            Back to tonight
          </button>
        </div>
      )}
    </div>
  );
}
