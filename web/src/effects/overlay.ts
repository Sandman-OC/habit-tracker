import { Container } from 'pixi.js';
import { clamp, getPixi } from './kit.ts';
import type { Playing } from './registry.ts';
import type { Cue, Sound } from './sound.ts';

/**
 * A small timeline runner for the checklist's effects: a full-screen PixiJS
 * overlay, tracks measured in milliseconds from the tap, sound cues, a tap to
 * skip, and the dashboard element shaken by the same frame. The seal slam in
 * stage.ts keeps its own runner; this one is for the effects built after it.
 */

export interface Track {
  start: number;
  end: number;
  enter?(): void;
  update?(p: number, t: number): void;
  exit?(): void;
}

export interface OverlaySpec {
  /** The effect's slug, written to data-effect for tests. */
  effect: string;
  /** Read by screen readers. */
  label: string;
  durationMs: number;
  root: HTMLElement;
  sound: Sound;
  cues: { cue: Cue; at: number }[];
  /**
   * Draws into the stage and returns the tracks; shake(px) adds to this
   * frame's shake, and mark(beat) names the effect's current beat in the
   * overlay's data-beat, so a test can tell an impact frame from the splash.
   */
  build(stage: Container, size: { W: number; H: number }, shake: (px: number) => void, mark: (beat: string) => void): Track[];
  /** Runs once when the effect ends or is skipped, to undo what it did to the page outside the canvas. */
  cleanup?(): void;
  /** Extra data attributes on the overlay, for tests. */
  data?: Record<string, string>;
}

/** A tap must not skip the effect it just started; taps after this count. */
const SKIP_GUARD_MS = 250;

export async function runOverlay(spec: OverlaySpec): Promise<Playing> {
  const app = await getPixi();
  const overlay = document.createElement('div');
  overlay.className = 'effect-overlay';
  overlay.dataset.testid = 'effect';
  overlay.dataset.effect = spec.effect;
  Object.assign(overlay.dataset, spec.data);
  overlay.setAttribute('role', 'img');
  overlay.setAttribute('aria-label', `${spec.label}. Tap to skip.`);
  overlay.appendChild(app.canvas);
  document.body.appendChild(overlay);
  app.resize();

  const stage = app.stage;
  stage.removeChildren().forEach((c) => c.destroy({ children: true }));
  stage.filters = [];
  stage.alpha = 1;
  stage.position.set(0, 0);

  let shakePx = 0;
  const tracks = spec.build(
    stage,
    { W: window.innerWidth, H: window.innerHeight },
    (px) => (shakePx = Math.max(shakePx, px)),
    (beat) => (overlay.dataset.beat = beat),
  );
  const state = tracks.map(() => ({ entered: false, exited: false }));

  spec.sound.play(spec.cues);
  let finished = false;
  let raf = 0;
  let resolve!: () => void;
  const done = new Promise<void>((r) => (resolve = r));
  const t0 = performance.now();

  const finish = () => {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(raf);
    spec.sound.stop();
    spec.root.style.transform = '';
    spec.cleanup?.();
    stage.filters = [];
    stage.removeChildren().forEach((c) => c.destroy({ children: true }));
    app.render();
    overlay.remove();
    resolve();
  };

  const frame = () => {
    const t = performance.now() - t0;
    shakePx = 0;
    tracks.forEach((tr, i) => {
      const s = state[i]!;
      if (s.exited || t < tr.start) return;
      if (!s.entered) {
        s.entered = true;
        tr.enter?.();
      }
      tr.update?.(clamp((t - tr.start) / (tr.end - tr.start)), t);
      if (t >= tr.end) {
        s.exited = true;
        tr.exit?.();
      }
    });
    const dx = shakePx ? (Math.random() - 0.5) * 2 * shakePx : 0;
    const dy = shakePx ? (Math.random() - 0.5) * 2 * shakePx : 0;
    spec.root.style.transform = shakePx ? `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)` : '';
    stage.position.set(dx, dy);
    app.render();
    overlay.dataset.t = String(Math.round(t));
    if (t >= spec.durationMs) finish();
    else raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  overlay.addEventListener('pointerdown', () => {
    if (performance.now() - t0 >= SKIP_GUARD_MS) finish();
  });

  return { done, skip: finish };
}
