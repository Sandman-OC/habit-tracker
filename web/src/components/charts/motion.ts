import { useEffect, useState } from 'react';

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Milliseconds since the animation started, redrawn every frame until
 * `duration`, then held there. A new `run` starts it again from 0. It reads
 * the page's own clock, which lets the end-to-end tests step it frame by
 * frame. With reduced motion asked for, it starts at the end.
 */
export function useElapsed(duration: number, run: unknown): number {
  const [elapsed, setElapsed] = useState(() => (reducedMotion() ? duration : 0));
  useEffect(() => {
    if (reducedMotion()) {
      setElapsed(duration);
      return;
    }
    setElapsed(0);
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(duration, Math.max(0, now - start));
      setElapsed(t);
      if (t < duration) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [duration, run]);
  return elapsed;
}

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const easeOutCubic = (x: number) => 1 - (1 - clamp01(x)) ** 3;
export const smoothstep = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
/** Overshoots a little past 1 before settling, for things that pop. */
export const easeOutBack = (x: number) => {
  const t = clamp01(x);
  const c = 1.70158;
  return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
};

/** A small repeatable random sequence, so a replay draws the same confetti and gumballs. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
