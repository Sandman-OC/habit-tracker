import { useEffect, useRef } from 'react';
import type { ActivityProps } from '../activities.ts';

/**
 * Couch Escape: opens straight into play, with its name, one line on how to
 * play and a close button over the street. The first tap's own touch unlocks
 * sound, so there is no start button to press first.
 */
export function CouchScreen({ sound, onClose }: ActivityProps) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void import('../effects/walk/couch.ts').then(async ({ startCouch }) => {
      const game = await startCouch({ host, sound });
      if (cancelled) game.stop();
      else stop = game.stop;
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [sound]);

  return (
    <div className="fight couch" data-testid="activity" data-activity="couch-escape">
      <div className="fight-stage" ref={hostRef} data-testid="couch-stage" />
      <header className="activity-head">
        <h2 className="activity-title">COUCH ESCAPE</h2>
        <p className="activity-sub">vs the Couch Wraith. Tap left and right thumbs in turn to run. Hold top speed to kick.</p>
      </header>
      <button type="button" className="activity-close" onClick={onClose} aria-label="Close Couch Escape" data-testid="activity-close">
        ✕
      </button>
    </div>
  );
}
