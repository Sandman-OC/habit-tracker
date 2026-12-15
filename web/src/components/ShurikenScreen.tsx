import { useEffect, useRef } from 'react';
import type { ActivityProps } from '../activities.ts';

/**
 * Résumé Shuriken: opens straight into play, with its name, one line on how
 * to play and a close button over the stage. The first flick's own tap
 * unlocks sound, so there is no start button to press first.
 */
export function ShurikenScreen({ sound, onClose }: ActivityProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    // The title sits below the notch on a home-screen app; the game's health bar goes under it.
    const hudTop = headRef.current?.getBoundingClientRect().bottom ?? 0;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void import('../effects/resume/shuriken.ts').then(async ({ startShuriken }) => {
      const game = await startShuriken({ host, hudTop, sound });
      if (cancelled) game.stop();
      else stop = game.stop;
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [sound]);

  return (
    <div className="fight shuriken" data-testid="activity" data-activity="resume-shuriken">
      <div className="fight-stage" ref={hostRef} data-testid="shuriken-stage" />
      <header className="activity-head" ref={headRef}>
        <h2 className="activity-title">RÉSUMÉ SHURIKEN</h2>
        <p className="activity-sub">vs the Ghoster. Circle to spin, flick up to throw.</p>
      </header>
      <button type="button" className="activity-close" onClick={onClose} aria-label="Close Résumé Shuriken" data-testid="activity-close">
        ✕
      </button>
    </div>
  );
}
