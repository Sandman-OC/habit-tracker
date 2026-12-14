import { Application, Sprite, Text, Texture, type ColorMatrixFilter } from 'pixi.js';
// A renderer only takes the draw pipes registered before it starts. The
// minigames' meshes load later, with their own code, so their pipe must be
// registered here, ahead of the one shared application; without it a mesh
// draws nothing.
import 'pixi.js/mesh';

/**
 * Pieces every effect on the dashboard shares: the one PixiJS application,
 * easing curves and the heavy anime lettering. The check-in seal slam
 * (stage.ts) and the minigames (fight/) both draw with these.
 */

let pixi: Promise<Application> | null = null;

/**
 * One PixiJS application for the whole page. Its ticker never runs: each
 * effect renders from its own requestAnimationFrame loop, so a test that
 * controls the page clock can stop any effect on any frame.
 */
export function getPixi(): Promise<Application> {
  pixi ??= (async () => {
    const app = new Application();
    await app.init({
      backgroundAlpha: 0,
      antialias: true,
      autoStart: false,
      resizeTo: window,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
      preference: 'webgl',
    });
    return app;
  })();
  return pixi;
}

/** Starts PixiJS ahead of the first tap, so the first effect has no start-up delay. */
export function prepareStage(): void {
  void getPixi().then(() => (document.documentElement.dataset.effectsReady = 'true'));
}

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
export const easeOut = (p: number) => 1 - (1 - p) ** 3;
export const easeIn = (p: number) => p * p * p;
export function easeOutBack(p: number) {
  const c = 2.2;
  return 1 + (c + 1) * (p - 1) ** 3 + c * (p - 1) ** 2;
}

export const HEAVY = '"Arial Black", "Helvetica Neue", Helvetica, system-ui, sans-serif';
export const JAPANESE = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", Meiryo, sans-serif';

export function bigText(text: string, size: number, fill: number, stroke = 0x000000, strokeWidth = size * 0.12, family = HEAVY) {
  const t = new Text({
    text,
    style: {
      fontFamily: family,
      fontSize: size,
      fontWeight: '900',
      fontStyle: 'italic',
      fill,
      stroke: { color: stroke, width: strokeWidth, join: 'round' },
      align: 'center',
      letterSpacing: size * 0.02,
    },
  });
  t.anchor.set(0.5);
  return t;
}

/** Grey scale pushed to pure black and white, or its negative: the impact frame's look. */
export function inkMatrix(invert: boolean): ColorMatrixFilter['matrix'] {
  const k = invert ? -9 : 9;
  const o = invert ? 4.5 : -3.5;
  const row = [0.3 * k, 0.59 * k, 0.11 * k, 0, o];
  return [...row, ...row, ...row, 0, 0, 0, 1, 0] as unknown as ColorMatrixFilter['matrix'];
}

const gradients = new Map<string, Texture>();

/**
 * A sprite filled top to bottom with colour stops ([offset 0..1, css colour]).
 * PixiJS Graphics fills one colour per shape; a canvas gradient drawn once
 * into a texture gives the smooth sky and water. The texture is kept per set
 * of stops and reused, so effects that play again make no new one.
 */
export function verticalGradient(w: number, h: number, stops: readonly (readonly [number, string])[]): Sprite {
  const key = stops.map(([o, c]) => `${o}${c}`).join();
  let tex = gradients.get(key);
  if (!tex) {
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    for (const [o, c] of stops) grad.addColorStop(o, c);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 2, 256);
    tex = Texture.from(canvas);
    gradients.set(key, tex);
  }
  const s = new Sprite(tex);
  s.width = w;
  s.height = h;
  return s;
}
