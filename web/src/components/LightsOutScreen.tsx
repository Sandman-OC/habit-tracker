import { useEffect, useRef } from 'react';
import type { ActivityProps } from '../activities.ts';

/**
 * Lights Out: opens straight into play, with its name, one line on how to
 * play and a close button over the stage. The first swipe's own tap unlocks
 * sound, so there is no start button to press first.
 */
export function LightsOutScreen({ sound, onClose }: ActivityProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    // The title sits below the notch on a home-screen app; the slam pips go under it.
    const hudTop = headRef.current?.getBoundingClientRect().bottom ?? 0;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void import('../effects/sleep/lights-out.ts').then(async ({ startLightsOut }) => {
      const game = await startLightsOut({ host, hudTop, sound });
      if (cancelled) game.stop();
      else stop = game.stop;
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [sound]);

  return (
    <div className="fight lights-out" data-testid="activity" data-activity="lights-out">
      <div className="fight-stage" ref={hostRef} data-testid="lights-out-stage" />
      <header className="activity-head" ref={headRef}>
        <h2 className="activity-title">LIGHTS OUT</h2>
        <p className="activity-sub">vs the Doomscroller. Swipe its notifications away, then hold and let go to slam the pillow.</p>
      </header>
      <button type="button" className="activity-close" onClick={onClose} aria-label="Close Lights Out" data-testid="activity-close">
        ✕
      </button>
    </div>
  );
}
