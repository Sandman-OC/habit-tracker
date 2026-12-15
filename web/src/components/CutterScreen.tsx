import { useEffect, useRef } from 'react';
import type { ActivityProps } from '../activities.ts';

/**
 * Craving Cutter: opens straight into play, with its name, one line on how
 * to play and a close button over the stage. The first swipe's own tap
 * unlocks sound, so there is no start button to press first.
 */
export function CutterScreen({ sound, onClose }: ActivityProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    // The title sits below the notch on a home-screen app; the Craving's meter goes under it.
    const hudTop = headRef.current?.getBoundingClientRect().bottom ?? 0;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void import('../effects/diet/cutter.ts').then(async ({ startCutter }) => {
      const game = await startCutter({ host, hudTop, sound });
      if (cancelled) game.stop();
      else stop = game.stop;
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [sound]);

  return (
    <div className="fight cutter" data-testid="activity" data-activity="craving-cutter">
      <div className="fight-stage" ref={hostRef} data-testid="cutter-stage" />
      <header className="activity-head" ref={headRef}>
        <h2 className="activity-title">CRAVING CUTTER</h2>
        <p className="activity-sub">vs the Craving. Swipe through the junk food to cut it in half. Ten cuts, then finish him with one slice.</p>
      </header>
      <button type="button" className="activity-close" onClick={onClose} aria-label="Close Craving Cutter" data-testid="activity-close">
        ✕
      </button>
    </div>
  );
}
