import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { ActivityProps } from '../activities.ts';
import { lookOf } from '../habits.ts';
import { css } from '../theme.ts';
import { Switch } from './Switch.tsx';

/**
 * Kitchen Rush, food prep's activity: a start screen, then the kitchen until
 * you leave. COOK is a real switch inside its label, like the fight's FIGHT,
 * so the tap that starts gives the iPhone's haptic tick and unlocks sound.
 */
export function KitchenRushScreen({ habit, sound, onClose }: ActivityProps) {
  const [playing, setPlaying] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!playing || !hostRef.current) return;
    const host = hostRef.current;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void import('../effects/prep/kitchen.ts').then(async ({ startKitchen }) => {
      const game = await startKitchen({ host, sound });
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
    <div className="fight" data-testid="kitchen-rush" data-step={playing ? 'playing' : 'ready'} style={{ '--tier': css(lookOf(habit.id).colour) } as CSSProperties}>
      {playing ? (
        <>
          <div className="fight-stage" ref={hostRef} data-testid="kitchen-stage" />
          <button type="button" className="fight-quit" onClick={onClose} aria-label="Leave Kitchen Rush">
            ✕
          </button>
        </>
      ) : (
        <div className="fight-panel">
          <p className="fight-kicker">TONIGHT’S REWARD</p>
          <h2 className="fight-title">KITCHEN RUSH</h2>
          <p className="fight-blurb">
            Orders are coming in. Tap each ingredient the ticket needs before its timer runs out: a chicken meal is chicken, rice and veggies; a mince meal is mince, rice and veggies; a
            tofu meal is tofu.
          </p>
          <label className="fight-go" data-testid="kitchen-start">
            COOK
            <Switch className="hidden-switch" checked={false} label="Cook" onChange={start} testId="kitchen-switch" />
          </label>
          <button type="button" className="fight-back" onClick={onClose}>
            Back to tonight
          </button>
        </div>
      )}
    </div>
  );
}
