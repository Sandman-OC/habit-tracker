import { Container, Graphics, Mesh, MeshPlane, Rectangle, type Application, type Texture } from 'pixi.js';
import type { FighterDef, Mood } from './fighter.ts';

/**
 * A fighter drawn once per mood into a texture, shown on a grid mesh whose
 * points move every frame. Bending the grid is what gives the brutal
 * distortion: the body squashes, dents and bulges around the fist, twists and
 * leans, then springs back like jelly. The view's origin is the fighter's
 * feet, in the drawing's units.
 */

/** A damped spring pulled back to 0. A hit sets its value directly, so the hit-stop holds the worst of the pose. */
class Spring {
  x = 0;
  v = 0;
  constructor(
    private k: number,
    private c: number,
  ) {}
  kick(x: number) {
    this.x = x;
    this.v = 0;
  }
  step(dt: number) {
    // Small fixed sub-steps keep a stiff spring stable through a slow phone frame.
    let left = dt;
    while (left > 0) {
      const h = Math.min(left, 1 / 240);
      this.v += (-this.k * this.x - this.c * this.v) * h;
      this.x += this.v * h;
      left -= h;
    }
  }
}

const COLS = 14;
const ROWS = 22;
/** Room around the drawing so its outline and a swelling bulge are not cut off. */
const PAD = 12;

export interface HitShape {
  /** Where the fist landed, in drawing units from the drawing's top left. */
  x: number;
  y: number;
  /** The fist's flight direction on screen, a unit vector. */
  dir: { x: number; y: number };
  /** About 0.3 to 1 for an ordinary hit; up to 1.6 for a MAX hit or the KO blow. */
  force: number;
  /** How much deeper than usual the fist dents the body: 1 when left out. */
  depth?: number;
}

export class DeformBody {
  readonly view = new Container();
  private mesh: MeshPlane;
  private textures: Record<Mood, Texture>;
  private base: Float32Array;
  private squash = new Spring(220, 9);
  private lean = new Spring(150, 7);
  private twist = new Spring(180, 8);
  private dent = new Spring(260, 10);
  private hit = { x: 0, y: 0, dx: 0, dy: -1 };
  private mood: Mood = 'idle';
  private moodUntil = 0;
  /** After the KO blow the springs stop pulling it back: the body stays wrecked as it flies. */
  limp = false;

  private skins: Texture[] = [];

  constructor(
    private app: Application,
    readonly def: FighterDef,
  ) {
    this.textures = { idle: this.bake((g) => def.draw(g, 'idle')), hurt: this.bake((g) => def.draw(g, 'hurt')), ko: this.bake((g) => def.draw(g, 'ko')) };
    this.mesh = new MeshPlane({ texture: this.textures.idle, verticesX: COLS, verticesY: ROWS });
    this.mesh.autoResize = false;
    this.mesh.position.set(-def.width / 2 - PAD, -def.height - PAD);
    this.view.addChild(this.mesh);
    this.base = Float32Array.from(this.mesh.geometry.positions);
  }

  private bake(draw: (g: Graphics) => void): Texture {
    const g = new Graphics();
    draw(g);
    const tex = this.app.renderer.generateTexture({
      target: g,
      frame: new Rectangle(-PAD, -PAD, this.def.width + PAD * 2, this.def.height + PAD * 2),
      resolution: 2,
    });
    g.destroy();
    return tex;
  }

  /**
   * A second drawing laid over the body on the same bending grid, faded in by
   * its alpha, such as Scrub Down's scorch and pits over the Tyrant. It shares
   * the body's points, so it squashes and dents with it.
   */
  addSkin(draw: (g: Graphics) => void): Mesh {
    const tex = this.bake(draw);
    this.skins.push(tex);
    const skin = new Mesh({ geometry: this.mesh.geometry, texture: tex });
    skin.position.copyFrom(this.mesh.position);
    this.view.addChild(skin);
    return skin;
  }

  /**
   * A copy of the body on the same bending grid, for a one-colour silhouette
   * drawn elsewhere, such as on an impact frame's sheet. It is added nowhere:
   * the caller places it and copies the view's transform onto its parent.
   */
  silhouette(): Mesh {
    const m = new Mesh({ geometry: this.mesh.geometry, texture: this.mesh.texture });
    m.position.copyFrom(this.mesh.position);
    return m;
  }

  get texture(): Texture {
    return this.mesh.texture;
  }

  get currentMood(): Mood {
    return this.mood;
  }

  setMood(mood: Mood, until = Infinity) {
    this.mood = mood;
    this.moodUntil = until;
    this.mesh.texture = this.textures[mood];
  }

  /** Throws the body into its worst pose for this hit; update() lets it spring back. */
  punch(h: HitShape, now: number) {
    const f = h.force;
    this.hit = { x: h.x + PAD, y: h.y + PAD, dx: h.dir.x, dy: h.dir.y };
    const side = Math.abs(h.dir.x) < 0.05 ? (h.x < this.def.width / 2 ? 1 : -1) : Math.sign(h.dir.x);
    const high = 1 - h.y / this.def.height;
    this.squash.kick(0.2 * f + 0.14 * (1 - high) * f);
    this.lean.kick(side * (0.2 + 0.35 * high) * f);
    this.twist.kick(side * 0.6 * f);
    const depth = h.depth ?? 1;
    this.dent.kick(Math.min(1.6 * depth, f * depth));
    if (!this.limp) this.setMood('hurt', now + 380);
  }

  /**
   * Flattens the body under a weight landing on its head, and holds it flat,
   * as after a KO, until release() lets it spring back up.
   */
  crush(force: number) {
    this.hit = { x: this.def.width / 2 + PAD, y: this.def.zones.head.y + PAD, dx: 0, dy: 1 };
    this.squash.kick(force);
    this.lean.kick(0);
    this.twist.kick(0);
    this.dent.kick(Math.min(1.6, force));
    this.limp = true;
    this.setMood('ko');
  }

  /** Lets a crushed body spring back; it overshoots tall before it settles. */
  release() {
    this.limp = false;
    this.setMood('idle');
  }

  /** The body's height now as a share of its drawn height, from the squash alone. */
  get heightFactor(): number {
    return 1 / (1 + this.squash.x * 1.1);
  }

  /** The strength of the current distortion, 0 at rest; the tests read it to see the body bend and recover. */
  get distortion(): number {
    return Math.abs(this.squash.x) + Math.abs(this.lean.x) + Math.abs(this.twist.x) + Math.abs(this.dent.x);
  }

  /**
   * dt is seconds of fight time: 0 during hit-stop, so the pose holds, and
   * slowed during the KO finisher. breathe is a small idle squash.
   */
  update(dt: number, now: number, breathe: number) {
    if (this.mood === 'hurt' && now >= this.moodUntil) this.setMood('idle');
    if (!this.limp) {
      this.squash.step(dt);
      this.lean.step(dt);
      this.twist.step(dt);
      this.dent.step(dt);
    }
    const W = this.def.width + PAD * 2;
    const cx = W / 2;
    const feet = this.def.height + PAD;
    const pos = this.mesh.geometry.positions;
    const sq = this.squash.x + breathe;
    const sx = 1 + sq;
    const sy = 1 / (1 + sq * 1.1);
    const lean = this.lean.x;
    const tw = this.twist.x;
    const dent = this.dent.x;
    const R = this.def.width * 0.42;
    const { x: hx, y: hy, dx, dy } = this.hit;
    for (let i = 0; i < pos.length; i += 2) {
      let x = this.base[i]!;
      let y = this.base[i + 1]!;
      const up = Math.max(0, (feet - y) / this.def.height);
      // Bulge-pinch: points near the fist are dragged in and along the punch, the ring around them swells out.
      if (Math.abs(dent) > 0.001) {
        const ox = x - hx;
        const oy = y - hy;
        const d = Math.hypot(ox, oy) || 1;
        const q = d / R;
        if (q < 2) {
          const pinch = q < 1 ? (1 - q) ** 2 : 0;
          const bulge = Math.sin(Math.PI * Math.min(1, Math.max(0, q - 0.4) / 1.6));
          x += (dx * 0.55 * R * pinch - ox * 0.45 * pinch + (ox / d) * 0.32 * R * bulge) * dent;
          y += (dy * 0.55 * R * pinch - oy * 0.45 * pinch + (oy / d) * 0.32 * R * bulge) * dent;
        }
      }
      // Twist: each slice turns about the body's centre line, more the higher it is, like a wrung towel.
      if (Math.abs(tw) > 0.001) {
        const a = tw * up * up * 1.4;
        const ox = x - cx;
        x = cx + ox * Math.cos(a);
        y += ox * Math.sin(a) * 0.6;
      }
      // Squash and stretch about the feet.
      x = cx + (x - cx) * sx;
      y = feet - (feet - y) * sy;
      // Lean: the top is thrown along the punch while the feet stay planted.
      x += lean * up * up * this.def.height * 0.45;
      pos[i] = x;
      pos[i + 1] = y;
    }
    this.mesh.geometry.getBuffer('aPosition').update();
  }

  /**
   * Where the drawing's point (x, y), in its own units from its top left, is
   * now on the bent grid, in the view's units: the nearest grid point, so
   * something stuck on the body moves with it.
   */
  track(x: number, y: number): { x: number; y: number } {
    const w = this.def.width + PAD * 2;
    const h = this.def.height + PAD * 2;
    const i = Math.max(0, Math.min(COLS - 1, Math.round(((x + PAD) / w) * (COLS - 1))));
    const j = Math.max(0, Math.min(ROWS - 1, Math.round(((y + PAD) / h) * (ROWS - 1))));
    const pos = this.mesh.geometry.positions;
    const k = (j * COLS + i) * 2;
    return { x: pos[k]! + this.mesh.position.x, y: pos[k + 1]! + this.mesh.position.y };
  }

  destroy() {
    this.view.destroy({ children: true });
    for (const t of [...Object.values(this.textures), ...this.skins]) t.destroy(true);
  }
}
