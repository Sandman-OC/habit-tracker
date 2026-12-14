import { useEffect, useRef } from 'react';
import type { ActivityProps } from '../activities.ts';

/**
 * Scrub Down: opens straight into play, with its name, one line on how to
 * play and a close button over the stage. The first scrub's own tap unlocks
 * sound, so there is no start button to press first.
 */
export function ScrubScreen({ sound, onClose }: ActivityProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    // The title sits below the notch on a home-screen app; the hint goes under it.
    const hudTop = headRef.current?.getBoundingClientRect().bottom ?? 0;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void import('../effects/clean/scrub.ts').then(async ({ startScrub }) => {
      const game = await startScrub({ host, hudTop, sound });
      if (cancelled) game.stop();
      else stop = game.stop;
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [sound]);

  return (
    <div className="fight scrub" data-testid="activity" data-activity="scrub-down">
      <div className="fight-stage" ref={hostRef} data-testid="scrub-stage" />
      <header className="activity-head" ref={headRef}>
        <h2 className="activity-title">SCRUB DOWN</h2>
        <p className="activity-sub">vs the Dust Tyrant. Scrub back and forth to wipe the grime away.</p>
      </header>
      <button type="button" className="activity-close" onClick={onClose} aria-label="Close Scrub Down" data-testid="activity-close">
        ✕
      </button>
    </div>
  );
}
