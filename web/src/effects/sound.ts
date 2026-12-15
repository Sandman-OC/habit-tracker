/**
 * Every sound is synthesised here with Web Audio: no recordings, nothing
 * copied. iPhones only allow sound after a real tap, so unlock() must run
 * inside the tap's own event handler, before any await.
 */

export type Cue =
  | 'boom'
  | 'sting'
  | 'don'
  | 'crack'
  | 'shockwave'
  | 'lightning'
  | 'swoosh'
  | 'shatter'
  | 'gold'
  | 'critical'
  | 'seal-break'
  | 'tick'
  | 'fanfare'
  | 'whoosh'
  | 'punch'
  | 'smash'
  | 'whiff'
  | 'bell'
  | 'ko'
  | 'burst'
  | 'full-clear'
  | 'rustle'
  | 'fling'
  | 'thunk'
  | 'stamp'
  | 'shred'
  | 'clang'
  | 'crunch'
  | 'clank'
  | 'surge'
  | 'splash'
  | 'bubbles'
  | 'glug'
  | 'gurgle'
  | 'cough'
  | 'crumple'
  | 'clap'
  | 'cheer'
  | 'hush'
  | 'moon'
  | 'charge'
  | 'power-up'
  | 'ping'
  | 'pillow'
  | 'flop'
  | 'dash'
  | 'stomp'
  | 'step'
  | 'kick'
  | 'stuffing'
  | 'lunge'
  | 'beam-crack'
  | 'poof'
  | 'sweep'
  | 'sparkle'
  | 'kiran'
  | 'scrub'
  | 'knock'
  | 'polish'
  | 'spritz'
  | 'slump'
  | 'fizz'
  | 'deflate'
  | 'whir'
  | 'snap'
  | 'kira'
  | 'slice'
  | 'plop'
  | 'dizzy'
  | 'finish-drum'
  | 'zuba'
  | 'thud'
  | 'pop'
  | 'puff'
  | 'sizzle'
  | 'flare'
  | 'flick'
  | 'fry'
  | 'untangle'
  | 'chop'
  | 'shing'
  | 'lid'
  | 'squeak'
  | 'boing'
  | 'wilt'
  | 'impact-light'
  | 'impact-heavy'
  | 'impact-finisher'
  | 'beam'
  | 'rumble'
  | 'tier-up'
  | 'sub-boom';

/** A sound that runs until stopped, such as a hose's hiss; set() bends it, 0 to 1. */
export interface Loop {
  set(v: number): void;
  stop(): void;
}

const SILENT_LOOP: Loop = { set() {}, stop() {} };

const MUTE_KEY = 'habit.muted';

interface AudioSessionNavigator {
  audioSession?: { type: string };
}

export class Sound {
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private bus: GainNode | null = null;
  muted: boolean;

  constructor() {
    this.muted = localStorage.getItem(MUTE_KEY) === '1';
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    if (muted) this.stop();
  }

  /** Call from inside a tap handler. Returns false where the browser has no Web Audio. */
  unlock(): boolean {
    if (typeof AudioContext === 'undefined') return false;
    // "playback" asks iOS to play through the ringer's silent switch, where
    // the browser offers it; elsewhere the property does not exist.
    const session = (navigator as AudioSessionNavigator).audioSession;
    if (session) {
      try {
        session.type = 'playback';
      } catch {
        // An unknown type throws on some builds; sound then follows the switch.
      }
    }
    if (!this.ctx) {
      this.ctx = new AudioContext();
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return true;
  }

  /** Schedules cues at offsets in milliseconds from now. stop() cuts them all. */
  play(cues: { cue: Cue; at: number }[]) {
    if (this.muted || !this.ctx) return;
    this.stop();
    const ctx = this.ctx;
    const bus = ctx.createGain();
    bus.gain.value = 0.9;
    // A compressor keeps stacked tiers loud without clipping into crackle.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    bus.connect(comp).connect(ctx.destination);
    this.bus = bus;
    const t0 = ctx.currentTime + 0.02;
    for (const { cue, at } of cues) SYNTHS[cue](this.kit(bus), t0 + at / 1000);
  }

  /**
   * Adds cues on top of whatever is playing, for a game where one hit's tail
   * must not cut the last. play() or stop() still cut everything.
   */
  layer(cues: { cue: Cue; at: number }[]) {
    if (this.muted || !this.ctx) return;
    if (!this.bus) {
      this.play(cues);
      return;
    }
    const t0 = this.ctx.currentTime + 0.01;
    for (const { cue, at } of cues) SYNTHS[cue](this.kit(this.bus), t0 + at / 1000);
  }

  /**
   * Starts a water jet's hiss: looped noise through a band-pass whose pitch
   * set() raises, 0 to 1. Runs beside play() and layer():
   * stop() on the Sound does not end it, only the Loop's own stop().
   */
  spray(): Loop {
    if (this.muted || !this.ctx) return SILENT_LOOP;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1300;
    band.Q.value = 0.6;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.28, t + 0.05);
    src.connect(band).connect(g).connect(ctx.destination);
    src.start(t, Math.random() * 0.5);
    let stopped = false;
    return {
      set: (v) => band.frequency.setTargetAtTime(900 + v * 1400, ctx.currentTime, 0.05),
      stop: () => {
        if (stopped) return;
        stopped = true;
        g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.04);
        src.stop(ctx.currentTime + 0.3);
      },
    };
  }

  /**
   * Starts the Twin Wave's charging hum: two detuned saws and a sub under a
   * low-pass that set() opens and raises in pitch as the ball fills, 0 to 1.
   * Like spray(), only the Loop's own stop() ends it.
   */
  hum(): Loop {
    if (this.muted || !this.ctx) return SILENT_LOOP;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 300;
    low.Q.value = 4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.12);
    low.connect(g).connect(ctx.destination);
    const oscs = [
      { type: 'sawtooth' as const, f: 55, k: 1 },
      { type: 'sawtooth' as const, f: 55.7, k: 1 },
      { type: 'sine' as const, f: 41, k: 0.5 },
    ].map(({ type, f, k }) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.connect(low);
      o.start(t);
      return { o, f, k };
    });
    let stopped = false;
    return {
      set: (v) => {
        const now = ctx.currentTime;
        low.frequency.setTargetAtTime(300 + v * 2600, now, 0.05);
        for (const { o, f, k } of oscs) o.frequency.setTargetAtTime(f * (1 + v * 2.2 * k), now, 0.05);
        g.gain.setTargetAtTime(0.22 + v * 0.2, now, 0.05);
      },
      stop: () => {
        if (stopped) return;
        stopped = true;
        g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
        for (const { o } of oscs) o.stop(ctx.currentTime + 0.4);
      },
    };
  }

  /**
   * Starts a thin high whine, such as Résumé Shuriken's at MAX spin: a
   * sine near 2 kHz with a fast wobble. Like spray(), it runs beside play()
   * and layer(), and only the Loop's own stop() ends it; set() bends its pitch.
   */
  whine(): Loop {
    if (this.muted || !this.ctx) return SILENT_LOOP;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = 2100;
    const wobble = ctx.createOscillator();
    wobble.frequency.value = 23;
    const depth = ctx.createGain();
    depth.gain.value = 60;
    wobble.connect(depth).connect(o.frequency);
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07, t + 0.15);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    wobble.start(t);
    let stopped = false;
    return {
      set: (v) => o.frequency.setTargetAtTime(1900 + v * 600, ctx.currentTime, 0.05),
      stop: () => {
        if (stopped) return;
        stopped = true;
        g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.03);
        o.stop(ctx.currentTime + 0.2);
        wobble.stop(ctx.currentTime + 0.2);
      },
    };
  }

  /**
   * Starts Strike the Slacker's pull rumble: a low drone that set() makes
   * louder and higher the further back the fist is pulled, 0 to 1. Like
   * spray(), only the Loop's own stop() ends it.
   */
  pullRumble(): Loop {
    if (this.muted || !this.ctx) return SILENT_LOOP;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 120;
    low.Q.value = 3;
    const hum = ctx.createOscillator();
    hum.type = 'sawtooth';
    hum.frequency.value = 38;
    const humLow = ctx.createBiquadFilter();
    humLow.type = 'lowpass';
    humLow.frequency.value = 200;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    src.connect(low).connect(g);
    hum.connect(humLow).connect(g);
    g.connect(ctx.destination);
    src.start(t, Math.random() * 0.5);
    hum.start(t);
    let stopped = false;
    return {
      set: (v) => {
        const now = ctx.currentTime;
        g.gain.setTargetAtTime(0.02 + 0.5 * v * v, now, 0.05);
        low.frequency.setTargetAtTime(90 + 260 * v, now, 0.05);
        hum.frequency.setTargetAtTime(34 + 40 * v, now, 0.05);
      },
      stop: () => {
        if (stopped) return;
        stopped = true;
        g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.03);
        src.stop(ctx.currentTime + 0.3);
        hum.stop(ctx.currentTime + 0.3);
      },
    };
  }

  /**
   * Starts the Dust Tyrant's scream under the cleaner (Scrub Down): about 11
   * seconds of made-up howls that waver and crack, shrieks in uneven bursts,
   * weaker hoarse howls, then gurgles, all over a crackling sizzle. It is the
   * loudest sound in the app, so it runs through its own hard limiter rather
   * than the cue bus's gentler compressor: pushed into the limiter, it stays
   * loud without clipping into distortion. Like spray(), only the Loop's own
   * stop() ends it.
   */
  scream(): Loop {
    if (this.muted || !this.ctx) return SILENT_LOOP;
    const ctx = this.ctx;
    const post = ctx.createGain();
    post.gain.value = SCREAM_CEILING;
    post.connect(ctx.destination);
    const sources = scheduleScream(ctx, this.noise!, screamLimiter(ctx, post), ctx.currentTime + 0.02);
    let stopped = false;
    return {
      set() {},
      stop: () => {
        if (stopped) return;
        stopped = true;
        post.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.03);
        // Each source already has its own stop scheduled; cutting the output is enough.
        setTimeout(() => {
          post.disconnect();
          for (const s of sources) s.disconnect();
        }, 500);
      },
    };
  }

  stop() {
    if (!this.bus || !this.ctx) return;
    const bus = this.bus;
    bus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
    setTimeout(() => bus.disconnect(), 200);
    this.bus = null;
  }

  private kit(out: AudioNode): Kit {
    const ctx = this.ctx!;
    const noise = this.noise!;
    return {
      ctx,
      out,
      osc(type, f0, f1, t, dur, peak, dest = out) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(f0, t);
        o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(peak, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g).connect(dest);
        o.start(t);
        o.stop(t + dur + 0.05);
      },
      noise(filter, f0, f1, t, dur, peak, q = 1) {
        const s = ctx.createBufferSource();
        s.buffer = noise;
        s.loop = true;
        const f = ctx.createBiquadFilter();
        f.type = filter;
        f.Q.value = q;
        f.frequency.setValueAtTime(f0, t);
        f.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(peak, t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        s.connect(f).connect(g).connect(out);
        s.start(t, Math.random() * 0.5);
        s.stop(t + dur + 0.05);
      },
    };
  }
}

interface Kit {
  ctx: AudioContext;
  out: AudioNode;
  osc(type: OscillatorType, f0: number, f1: number, t: number, dur: number, peak: number, dest?: AudioNode): void;
  noise(filter: BiquadFilterType, f0: number, f1: number, t: number, dur: number, peak: number, q?: number): void;
}

const SYNTHS: Record<Cue, (k: Kit, t: number) => void> = {
  boom(k, t) {
    k.osc('sine', 160, 38, t, 0.6, 1);
    k.osc('triangle', 90, 30, t, 0.45, 0.6);
    k.noise('lowpass', 3000, 120, t, 0.35, 0.9);
  },
  sting(k, t) {
    for (const f of [440, 554.37, 659.25, 880]) k.osc('sawtooth', f, f * 1.01, t, 0.5, 0.12);
    k.noise('bandpass', 2000, 9000, t, 0.4, 0.35, 4);
  },
  don(k, t) {
    k.osc('sine', 110, 52, t, 0.8, 1);
    k.noise('lowpass', 900, 200, t, 0.12, 0.8);
  },
  crack(k, t) {
    k.noise('highpass', 1500, 900, t, 0.09, 1);
    k.osc('square', 1800, 200, t, 0.05, 0.3);
  },
  shockwave(k, t) {
    k.noise('lowpass', 2400, 80, t, 0.9, 0.9, 2);
    k.osc('sine', 70, 30, t, 0.9, 0.7);
  },
  lightning(k, t) {
    for (let i = 0; i < 7; i++) k.noise('highpass', 3000 + Math.random() * 3000, 1500, t + i * 0.055 + Math.random() * 0.02, 0.06, 0.7);
    k.osc('sawtooth', 70, 50, t, 0.5, 0.25);
  },
  swoosh(k, t) {
    k.noise('bandpass', 300, 5000, t, 0.32, 0.8, 3);
    k.osc('sine', 1760, 1760, t + 0.25, 0.4, 0.15);
  },
  shatter(k, t) {
    for (let i = 0; i < 14; i++) {
      const at = t + Math.random() * 0.5;
      k.noise('bandpass', 4000 + Math.random() * 5000, 3000, at, 0.07, 0.45, 8);
      k.osc('sine', 2500 + Math.random() * 3500, 2000, at, 0.12, 0.08);
    }
  },
  gold(k, t) {
    for (const [i, f] of [261.63, 329.63, 392, 523.25, 659.25].entries()) k.osc('sine', f, f, t + i * 0.06, 1.4, 0.13);
    k.noise('bandpass', 6000, 12000, t, 1.2, 0.12, 6);
  },
  critical(k, t) {
    k.osc('square', 220, 1760, t, 0.25, 0.25);
    k.osc('sine', 180, 36, t + 0.18, 0.7, 1);
    k.noise('lowpass', 4000, 150, t + 0.18, 0.4, 1);
  },
  'seal-break'(k, t) {
    k.noise('highpass', 2500, 800, t, 0.12, 0.9);
    k.osc('sine', 120, 50, t, 0.3, 0.7);
  },
  tick(k, t) {
    k.osc('square', 1200, 1100, t, 0.04, 0.12);
  },
  whoosh(k, t) {
    k.noise('bandpass', 600, 3200, t, 0.12, 0.5, 2);
  },
  punch(k, t) {
    k.osc('sine', 140, 45, t, 0.28, 1);
    k.noise('lowpass', 5000, 300, t, 0.14, 1);
    k.osc('square', 900, 120, t, 0.04, 0.25);
  },
  smash(k, t) {
    k.osc('sine', 120, 30, t, 0.7, 1);
    k.osc('triangle', 70, 28, t, 0.6, 0.7);
    k.noise('lowpass', 7000, 120, t, 0.45, 1);
    k.noise('highpass', 2500, 1200, t, 0.08, 0.8);
  },
  whiff(k, t) {
    k.noise('bandpass', 2400, 500, t, 0.22, 0.35, 3);
  },
  bell(k, t) {
    for (const f of [1046.5, 1568, 2093]) k.osc('sine', f, f * 0.998, t, 1.2, 0.16);
    k.osc('square', 523.25, 523.25, t, 0.06, 0.12);
  },
  ko(k, t) {
    k.osc('sine', 90, 24, t, 1.6, 1);
    k.noise('lowpass', 3000, 60, t, 1.4, 1, 2);
    for (const [i, f] of [392, 311.13, 261.63].entries()) k.osc('sawtooth', f, f * 0.98, t + 0.5 + i * 0.18, 0.5, 0.08);
  },
  burst(k, t) {
    k.noise('bandpass', 500, 4200, t, 0.22, 0.6, 2);
    k.osc('sine', 220, 70, t + 0.05, 0.35, 0.8);
    for (const [i, f] of [659.25, 987.77].entries()) k.osc('triangle', f, f, t + 0.08 + i * 0.07, 0.4, 0.12);
  },
  'full-clear'(k, t) {
    k.osc('sine', 150, 32, t, 0.9, 1);
    k.noise('lowpass', 6000, 100, t, 0.6, 1);
    const run = [523.25, 659.25, 783.99, 1046.5];
    run.forEach((f, i) => k.osc('sawtooth', f, f, t + 0.25 + i * 0.1, 0.25, 0.08));
    for (const f of [523.25, 659.25, 783.99, 1046.5, 1318.5]) k.osc('triangle', f, f * 1.003, t + 0.7, 1.3, 0.1);
    k.noise('bandpass', 7000, 12000, t + 0.7, 1.1, 0.15, 5);
  },
  // Résumé Strike and Résumé Shuriken: paper, a thrown star, a rubber stamp.
  rustle(k, t) {
    for (let i = 0; i < 4; i++) k.noise('highpass', 3500, 3000, t + i * 0.06, 0.05, 0.4);
  },
  fling(k, t) {
    k.noise('bandpass', 300, 2600, t, 0.4, 0.7, 1.2);
  },
  thunk(k, t) {
    k.osc('sine', 180, 55, t, 0.16, 1);
    k.noise('bandpass', 900, 400, t, 0.06, 0.6);
  },
  stamp(k, t) {
    k.osc('sine', 120, 48, t, 0.22, 1);
    k.noise('lowpass', 700, 200, t, 0.12, 0.7);
  },
  shred(k, t) {
    for (let i = 0; i < 10; i++) k.noise('bandpass', 2000 + Math.random() * 2500, 1500 + Math.random() * 1500, t + i * 0.04, 0.06, 0.45, 2);
  },
  clang(k, t) {
    // Inharmonic partials ring like struck iron rather than a tuned bell.
    for (const [f, peak] of [
      [196, 0.5],
      [523, 0.3],
      [1187, 0.18],
      [1931, 0.12],
      [2873, 0.08],
    ] as const)
      k.osc('triangle', f, f * 0.995, t, 1.1, peak);
    k.noise('highpass', 6000, 2500, t, 0.06, 0.9);
  },
  crunch(k, t) {
    for (let i = 0; i < 9; i++) k.noise('bandpass', 700 + Math.random() * 2600, 400, t + Math.random() * 0.22, 0.06, 0.7, 3);
    k.noise('lowpass', 1800, 90, t, 0.3, 0.8);
  },
  clank(k, t) {
    k.osc('triangle', 880, 760, t, 0.14, 0.35);
    k.osc('square', 1460, 1300, t, 0.05, 0.12);
    k.noise('highpass', 4000, 2000, t, 0.04, 0.5);
  },
  surge(k, t) {
    k.noise('bandpass', 300, 2600, t, 0.55, 0.5, 1.2);
    k.noise('lowpass', 400, 1600, t, 0.6, 0.3);
  },
  splash(k, t) {
    k.noise('bandpass', 1400, 500, t, 0.6, 0.8, 0.6);
    k.noise('lowpass', 3000, 300, t + 0.02, 0.5, 0.5);
  },
  bubbles(k, t) {
    for (let i = 0; i < 6; i++) k.osc('sine', 500 + Math.random() * 800, 900 + Math.random() * 900, t + i * 0.05, 0.06, 0.15);
  },
  glug(k, t) {
    k.osc('sine', 340, 110, t, 0.13, 0.35);
  },
  // Hydro Hunk: his stomach churning before the jet, his coughs after it and a bottle crushed in his fist.
  gurgle(k, t) {
    for (let i = 0; i < 5; i++) k.osc('sine', 90 + i * 14, 50 + i * 9, t + i * 0.09, 0.16, 0.55);
    k.noise('lowpass', 500, 120, t, 0.5, 0.35);
  },
  cough(k, t) {
    k.noise('bandpass', 900, 500, t, 0.12, 0.8, 1.5);
    k.osc('sawtooth', 180, 120, t, 0.1, 0.12);
    k.noise('bandpass', 700, 400, t + 0.16, 0.1, 0.5, 1.5);
  },
  crumple(k, t) {
    for (let i = 0; i < 4; i++) k.noise('highpass', 3500, 2000, t + i * 0.035 + Math.random() * 0.02, 0.05, 0.6);
  },
  // Squad Up and Tag Team: a high-five's slap and the squad's cheer.
  clap(k, t) {
    // Two bursts a few milliseconds apart: two palms rarely meet flat at once.
    k.noise('bandpass', 2400, 1400, t, 0.07, 1, 1.4);
    k.noise('bandpass', 1500, 900, t + 0.012, 0.09, 0.8, 1.2);
    k.osc('sine', 260, 120, t, 0.08, 0.4);
  },
  cheer(k, t) {
    for (const [i, f] of [392, 493.88, 587.33, 783.99].entries()) k.osc('triangle', f, f * 1.01, t + i * 0.07, 0.7, 0.12);
    k.noise('bandpass', 5000, 9000, t + 0.2, 0.7, 0.18, 4);
  },
  // Full Recharge and Lights Out: a hushed room, a moon, a battery, phone pings and a pillow.
  hush(k, t) {
    for (const f of [110, 164.81, 220]) k.osc('sine', f, f * 0.99, t, 1.2, 0.12);
    k.noise('lowpass', 600, 200, t, 0.9, 0.15);
  },
  moon(k, t) {
    for (const [i, f] of [783.99, 1174.66, 1567.98].entries()) k.osc('sine', f, f, t + i * 0.05, 0.9, 0.12);
    k.osc('sine', 130, 60, t, 0.3, 0.5);
  },
  charge(k, t) {
    k.osc('sawtooth', 110, 880, t, 0.7, 0.1);
    k.osc('sine', 220, 1760, t, 0.7, 0.18);
    for (let i = 0; i < 5; i++) k.osc('square', 660 + i * 165, 660 + i * 165, t + i * 0.13, 0.05, 0.06);
  },
  'power-up'(k, t) {
    k.osc('sine', 140, 40, t, 0.6, 0.8);
    for (const [i, f] of [523.25, 659.25, 783.99, 1046.5, 1318.5].entries()) k.osc('triangle', f, f, t + i * 0.04, 0.9, 0.12);
    k.noise('bandpass', 5000, 11000, t, 0.8, 0.25, 4);
  },
  ping(k, t) {
    k.osc('sine', 1318.5, 1318.5, t, 0.12, 0.18);
    k.osc('sine', 1760, 1760, t + 0.09, 0.18, 0.16);
  },
  pillow(k, t) {
    // Soft and heavy: low thump and muffled air, no crack on top.
    k.osc('sine', 120, 40, t, 0.4, 1);
    k.noise('lowpass', 1400, 120, t, 0.35, 1, 0.7);
  },
  flop(k, t) {
    k.noise('lowpass', 800, 200, t, 0.15, 0.4);
  },
  poof(k, t) {
    k.noise('lowpass', 3000, 150, t, 0.8, 1, 0.7);
    k.osc('sine', 90, 30, t, 0.9, 0.9);
    for (let i = 0; i < 8; i++) k.noise('bandpass', 3000 + Math.random() * 3000, 2000, t + 0.15 + i * 0.07, 0.12, 0.15, 3);
  },
  // Stride Dash and Couch Escape: rushing air, a sneaker stamping down, footfalls, a kick and bursting stuffing.
  dash(k, t) {
    k.noise('bandpass', 4000, 600, t, 0.35, 0.6, 1.5);
    k.noise('highpass', 6000, 3000, t, 0.2, 0.25);
  },
  stomp(k, t) {
    k.osc('sine', 130, 40, t, 0.4, 1);
    k.noise('lowpass', 1800, 120, t, 0.3, 0.9);
    k.osc('square', 700, 90, t, 0.03, 0.2);
  },
  step(k, t) {
    k.osc('sine', 150 + Math.random() * 30, 60, t, 0.08, 0.5);
    k.noise('lowpass', 1200, 300, t, 0.05, 0.35);
  },
  kick(k, t) {
    k.noise('bandpass', 500, 3500, t, 0.3, 0.6, 2);
    k.osc('sawtooth', 220, 880, t, 0.25, 0.06);
  },
  lunge(k, t) {
    // A short, low grab whoosh: cushion arms shooting out.
    k.noise('bandpass', 250, 1400, t, 0.16, 0.45, 2);
    k.osc('sine', 110, 70, t, 0.12, 0.25);
  },
  'beam-crack'(k, t) {
    // Wood giving way under the x-ray: a sharp snap, a splintering crunch and a hollow thud.
    k.noise('highpass', 4000, 1800, t, 0.05, 1);
    k.osc('square', 2200, 300, t, 0.04, 0.3);
    for (let i = 0; i < 10; i++) k.noise('bandpass', 900 + Math.random() * 3000, 500, t + 0.02 + Math.random() * 0.25, 0.05, 0.6, 4);
    k.osc('triangle', 160, 55, t, 0.35, 0.9);
    k.noise('lowpass', 900, 80, t, 0.3, 0.8);
  },
  stuffing(k, t) {
    // Soft, airy bursts: a pillow splitting rather than anything breaking.
    k.noise('lowpass', 2500, 200, t, 0.5, 0.9, 0.7);
    for (let i = 0; i < 5; i++) k.noise('bandpass', 1500 + Math.random() * 2000, 800, t + 0.05 + i * 0.06, 0.12, 0.3, 1.5);
  },
  // Sparkle Sweep and Scrub Down: a broom, glitter, a shine, a scrubbing pad.
  sweep(k, t) {
    // Bristles: a dry band of noise rising, with a scratchy top.
    k.noise('bandpass', 1200, 4200, t, 0.3, 0.7, 1.5);
    k.noise('highpass', 6000, 3500, t + 0.03, 0.22, 0.25);
  },
  sparkle(k, t) {
    for (let i = 0; i < 9; i++) {
      const f = 2600 + Math.random() * 3200;
      k.osc('sine', f, f * 1.02, t + i * 0.035 + Math.random() * 0.02, 0.22, 0.09);
    }
    k.noise('bandpass', 8000, 12000, t, 0.4, 0.15, 6);
  },
  kiran(k, t) {
    // The shine's "kiraan": a bright ping that rings and rises a little.
    for (const [f, peak] of [
      [1975.5, 0.2],
      [2637, 0.12],
      [3951, 0.07],
    ] as const)
      k.osc('sine', f, f * 1.06, t, 0.9, peak);
    k.osc('triangle', 987.77, 1046.5, t, 0.5, 0.08);
  },
  scrub(k, t) {
    k.noise('bandpass', 1600 + Math.random() * 900, 900, t, 0.09, 0.35, 2.5);
  },
  knock(k, t) {
    k.osc('triangle', 300, 140, t, 0.14, 0.5);
    k.noise('bandpass', 1200, 500, t, 0.05, 0.5, 2);
  },
  polish(k, t) {
    k.noise('highpass', 3000, 9000, t, 0.5, 0.4);
    for (const [i, f] of [783.99, 1046.5, 1318.5, 1568, 2093].entries()) k.osc('sine', f, f, t + i * 0.05, 1.2, 0.12);
  },
  // Scrub Down's cleaner: a pressurised spritz, the Tyrant sagging and slumping into a puddle, the puddle fizzing away.
  spritz(k, t) {
    k.noise('highpass', 2500, 6000, t, 0.22, 0.9);
    k.noise('bandpass', 4000, 1500, t + 0.02, 0.35, 0.5, 1.5);
    k.osc('sine', 180, 70, t, 0.12, 0.6);
  },
  slump(k, t) {
    k.noise('lowpass', 1200, 80, t, 0.8, 1, 1.5);
    k.osc('sine', 110, 32, t, 0.9, 0.9);
    for (let i = 0; i < 5; i++) k.osc('sine', 220 + Math.random() * 120, 90, t + 0.1 + Math.random() * 0.5, 0.12, 0.35);
  },
  deflate(k, t) {
    k.osc('sawtooth', 520, 140, t, 0.65, 0.12);
    k.noise('bandpass', 2200, 600, t, 0.65, 0.3, 4);
  },
  fizz(k, t) {
    k.noise('highpass', 4000, 6000, t, 1.4, 0.3);
    for (let i = 0; i < 22; i++) {
      const f = 400 + Math.random() * 800;
      k.osc('sine', f, f * 2.2, t + Math.random() * 1.3, 0.05, 0.18);
    }
  },
  // Clean Plate and Craving Cutter: a spinning plate, chopsticks, a gleam, a blade, a pop and a puff.
  whir(k, t) {
    for (let i = 0; i < 5; i++) k.osc('triangle', 520 - i * 40, 480 - i * 40, t + i * 0.08, 0.09, 0.12);
    k.noise('bandpass', 1200, 2400, t, 0.42, 0.25, 3);
  },
  snap(k, t) {
    k.osc('square', 2600, 1400, t, 0.03, 0.35);
    k.noise('highpass', 5000, 3000, t, 0.05, 0.9);
    k.osc('sine', 220, 90, t, 0.12, 0.5);
  },
  kira(k, t) {
    for (const [i, f] of [1568, 2093, 2637, 3136].entries()) k.osc('sine', f, f * 1.01, t + i * 0.045, 0.5, 0.1);
    k.noise('bandpass', 8000, 12000, t, 0.4, 0.12, 6);
  },
  slice(k, t) {
    k.noise('bandpass', 5000, 1800, t, 0.12, 0.7, 2.5);
    k.osc('sawtooth', 3200, 1200, t, 0.05, 0.08);
  },
  plop(k, t) {
    k.osc('sine', 260, 120, t, 0.1, 0.3);
  },
  // Craving Cutter's finish: a dizzy wobble, the drum under FINISH HIM, the one slice and the pieces landing.
  dizzy(k, t) {
    for (let i = 0; i < 4; i++) k.osc('triangle', i % 2 ? 1300 : 900, i % 2 ? 900 : 1300, t + i * 0.12, 0.12, 0.12);
  },
  'finish-drum'(k, t) {
    // Two big drum strikes, the second the louder: a skin's thump over a low body that rings on.
    for (const [at, peak] of [
      [0, 0.75],
      [0.16, 1],
    ] as const) {
      k.osc('sine', 140, 42, t + at, 0.9, peak);
      k.osc('triangle', 220, 70, t + at, 0.25, peak * 0.5);
      k.noise('lowpass', 1400, 120, t + at, 0.18, peak * 0.9);
    }
  },
  zuba(k, t) {
    // A long blade ring over a tearing rush of air, louder and longer than a plain slice.
    k.noise('bandpass', 7000, 900, t, 0.5, 1, 1.5);
    k.osc('sawtooth', 4200, 600, t, 0.22, 0.12);
    for (const f of [2093, 3136]) k.osc('sine', f, f * 0.98, t + 0.03, 1.2, 0.08);
  },
  thud(k, t) {
    k.osc('sine', 95, 35, t, 0.5, 1);
    k.noise('lowpass', 900, 80, t, 0.35, 0.9);
    k.noise('bandpass', 600, 300, t + 0.02, 0.2, 0.4, 2);
  },
  pop(k, t) {
    k.noise('highpass', 3000, 1200, t, 0.08, 1);
    k.osc('sine', 300, 60, t, 0.25, 0.8);
    for (let i = 0; i < 8; i++) k.noise('bandpass', 3000 + Math.random() * 4000, 2500, t + 0.05 + Math.random() * 0.4, 0.05, 0.25, 6);
  },
  puff(k, t) {
    k.noise('bandpass', 400, 1800, t, 0.45, 0.45, 1.5);
    k.osc('sine', 180, 420, t, 0.4, 0.2);
  },
  // Let Him Cook and Bug Fry: a hot wok, a fire flare, a flicked bug and code snapping straight.
  sizzle(k, t) {
    // Hot-oil spit: a long high hiss with crackles scattered through it.
    k.noise('highpass', 5000, 3500, t, 0.9, 0.35);
    for (let i = 0; i < 12; i++) k.noise('bandpass', 3000 + Math.random() * 4000, 2500, t + Math.random() * 0.7, 0.03, 0.5, 6);
  },
  flare(k, t) {
    k.noise('lowpass', 300, 2400, t, 0.4, 0.8, 1.5);
    k.osc('sine', 90, 60, t, 0.4, 0.5);
  },
  flick(k, t) {
    k.osc('triangle', 600, 1500, t, 0.08, 0.3);
    k.noise('bandpass', 1500, 4000, t, 0.08, 0.3, 2);
  },
  fry(k, t) {
    k.noise('highpass', 4500, 3000, t, 0.45, 0.4);
    for (let i = 0; i < 6; i++) k.noise('bandpass', 3500 + Math.random() * 3000, 2500, t + Math.random() * 0.35, 0.03, 0.5, 6);
  },
  untangle(k, t) {
    // A twang falling to a clean chord: tangled code pulled taut.
    k.osc('sawtooth', 220, 880, t, 0.12, 0.25);
    k.noise('highpass', 6000, 3000, t, 0.05, 0.9);
    for (const f of [523.25, 659.25, 783.99, 1046.5]) k.osc('triangle', f, f, t + 0.1, 0.9, 0.11);
  },
  // The impact kit's three weights (impact.ts): a deep boom under a sharp crack, heavier and longer each step up.
  'impact-light'(k, t) {
    k.noise('highpass', 3500, 1500, t, 0.06, 0.9);
    k.osc('sine', 150, 50, t, 0.3, 0.8);
  },
  'impact-heavy'(k, t) {
    k.noise('highpass', 3000, 1000, t, 0.1, 1);
    k.osc('square', 1600, 180, t, 0.06, 0.3);
    k.osc('sine', 120, 32, t, 0.75, 1);
    k.noise('lowpass', 2500, 90, t, 0.5, 0.9);
  },
  'impact-finisher'(k, t) {
    k.noise('highpass', 2500, 700, t, 0.16, 1);
    k.osc('square', 1400, 120, t, 0.1, 0.35);
    k.osc('sine', 100, 22, t, 1.8, 1);
    k.osc('triangle', 60, 20, t, 1.6, 0.8);
    k.noise('lowpass', 2000, 50, t, 1.4, 1, 2);
    // A second, lower boom at 720 ms, as the Finisher's freeze lets go.
    k.osc('sine', 80, 25, t + 0.72, 1.2, 0.9);
  },
  // Tag Team's Twin Wave: the beam's roar as it leaves the hands, and the ドドドドド of the shade holding it back.
  beam(k, t) {
    k.noise('bandpass', 400, 2400, t, 1.1, 0.9, 1.5);
    k.osc('sawtooth', 110, 330, t, 1, 0.25);
    k.osc('sine', 70, 45, t, 1.1, 0.8);
  },
  rumble(k, t) {
    for (let i = 0; i < 5; i++) {
      k.osc('sine', 95, 40, t + i * 0.15, 0.18, 0.9);
      k.noise('lowpass', 900, 150, t + i * 0.15, 0.12, 0.6);
    }
  },
  // Résumé Shuriken's spin climbing a tier: an air whoosh under a quick rising ping.
  'tier-up'(k, t) {
    k.noise('bandpass', 600, 3200, t, 0.28, 0.7, 1.2);
    k.osc('triangle', 700, 1800, t + 0.04, 0.22, 0.22);
    k.osc('sine', 1400, 2800, t + 0.1, 0.25, 0.12);
  },
  // Strike the Slacker's contact: a sub-bass drop felt more than heard, under the impact kit's boom.
  'sub-boom'(k, t) {
    k.osc('sine', 62, 24, t, 1.4, 1);
    k.osc('sine', 45, 20, t + 0.02, 1.2, 0.8);
    k.noise('lowpass', 400, 40, t, 0.9, 0.9, 1.5);
  },
  // Knife Rush: a blade on a board, the blade's ring, a box lid.
  chop(k, t) {
    k.osc('sine', 260, 90, t, 0.09, 0.9);
    k.noise('bandpass', 2200, 900, t, 0.05, 0.8, 2);
  },
  shing(k, t) {
    k.noise('highpass', 5000, 8000, t, 0.16, 0.5);
    for (const f of [2637, 3951]) k.osc('sine', f, f * 0.99, t, 0.3, 0.07);
  },
  lid(k, t) {
    k.osc('square', 150, 60, t, 0.12, 0.35);
    k.osc('sine', 110, 45, t, 0.3, 0.9);
    k.noise('lowpass', 2500, 200, t, 0.1, 0.8);
  },
  // Kitchen Rush: an ingredient's squeak as it hops, its boing off the box's rim, a ticket wilting.
  squeak(k, t) {
    k.osc('sine', 900, 1700, t, 0.07, 0.22);
    k.osc('sine', 1500, 1150, t + 0.06, 0.09, 0.18);
  },
  boing(k, t) {
    k.noise('bandpass', 1200, 600, t, 0.04, 0.5, 3);
    for (let i = 0; i < 4; i++) k.osc('triangle', 330 - i * 35, 170 - i * 20, t + i * 0.07, 0.09, 0.28 - i * 0.05);
  },
  wilt(k, t) {
    // A droopy three-note slide down, like a toy trombone.
    for (const [i, f] of [392, 370, 349.23].entries()) k.osc('triangle', f, f * 0.985, t + i * 0.22, 0.2, 0.16);
    k.osc('triangle', 329.63, 246.94, t + 0.66, 0.6, 0.16);
  },
  fanfare(k, t) {
    const chords = [
      [261.63, 329.63, 392],
      [293.66, 369.99, 440],
      [392, 493.88, 587.33, 783.99],
    ];
    chords.forEach((chord, i) => {
      for (const f of chord) k.osc('sawtooth', f, f, t + i * 0.22, i === 2 ? 1.1 : 0.22, 0.09);
    });
  },
};

/** The scream's output level after its limiter: a little under full scale, so the limiter's brief overshoot never clips. */
export const SCREAM_CEILING = 0.75;

/**
 * A hard limiter: anything over -2 dBFS is held there at 20:1 within a
 * millisecond. The scream is driven well into it, which is what makes it
 * loud: it sits at the ceiling for whole seconds instead of peaking briefly.
 */
export function screamLimiter(ctx: BaseAudioContext, to: AudioNode): AudioNode {
  const lim = ctx.createDynamicsCompressor();
  lim.threshold.value = -2;
  lim.knee.value = 0;
  lim.ratio.value = 20;
  lim.attack.value = 0.001;
  lim.release.value = 0.12;
  lim.connect(to);
  return lim;
}

/**
 * The howls, in seconds from the scream's start: start, length, starting,
 * peak and closing pitch in Hz, strength 0 to 1, hoarseness (breath noise)
 * and brightness (0 an open "aah", 1 a thin "eee" shriek). The first is the
 * long howl as the grin tears open; then shrieks in uneven bursts while it
 * writhes; then weaker, lower and hoarser howls as it burns. The stages they
 * match are ACID_STAGES in clean/rules.ts, from the howl at 1.6 s.
 */
const HOWLS: readonly (readonly [number, number, number, number, number, number, number, number])[] = [
  [0, 2.3, 300, 620, 420, 1, 0.2, 0],
  [2.35, 0.9, 520, 900, 600, 1, 0.3, 1],
  [3.3, 0.55, 600, 980, 500, 1, 0.35, 1],
  [3.95, 1.3, 450, 820, 380, 1, 0.35, 0.6],
  [5.35, 0.5, 700, 1000, 640, 0.95, 0.4, 1],
  [5.95, 1.4, 380, 560, 300, 0.8, 0.55, 0.3],
  [7.5, 1.1, 340, 480, 260, 0.6, 0.65, 0.2],
  [8.7, 0.6, 300, 380, 220, 0.45, 0.75, 0],
];
/** The gurgles after the howls give out: start, length and strength. */
const GURGLES: readonly (readonly [number, number, number])[] = [
  [9.1, 0.8, 0.55],
  [10, 0.6, 0.4],
  [10.7, 0.5, 0.25],
];
/** The sizzle under it all runs this long, loudest while it burns. */
const SIZZLE_S = 12;
/** Curve points a second for the pitch and loudness curves. */
const CURVE_RATE = 120;

/** Schedules the whole scream into `out` from time `t0`; returns its sources, each with its stop already set. */
export function scheduleScream(ctx: BaseAudioContext, noise: AudioBuffer, out: AudioNode, t0: number): AudioScheduledSourceNode[] {
  const sources: AudioScheduledSourceNode[] = [];
  const start = (s: AudioScheduledSourceNode, t: number, d: number) => {
    if (s instanceof AudioBufferSourceNode) s.start(t, Math.random() * 0.5);
    else s.start(t);
    s.stop(t + d + 0.05);
    sources.push(s);
  };
  const noiseSource = () => {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    return s;
  };
  const band = (type: BiquadFilterType, f: number, q: number) => {
    const b = ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  };

  for (const [at, d, f0, fp, f1, strength, hoarse, bright] of HOWLS) {
    const t = t0 + at;
    const n = Math.max(2, Math.ceil(d * CURVE_RATE));
    const freq = new Float32Array(n);
    const amp = new Float32Array(n);
    const vibRate = 5 + Math.random() * 3;
    // Where the voice cracks: a sudden jump up in pitch with a drop in strength, like a throat giving way.
    const cracks = Array.from({ length: 1 + Math.floor(d * 1.5) }, () => ({ at: d * (0.15 + Math.random() * 0.7), len: 0.04 + Math.random() * 0.09, up: 1.45 + Math.random() * 0.4 }));
    let wander = 0;
    for (let i = 0; i < n; i++) {
      const q = i / (n - 1);
      const s = q * d;
      const contour = q < 0.3 ? f0 + (fp - f0) * (1 - (1 - q / 0.3) ** 2) : fp + (f1 - fp) * ((q - 0.3) / 0.7);
      wander = wander * 0.96 + (Math.random() - 0.5) * 0.012;
      const vib = 1 + (0.015 + 0.05 * q) * Math.sin(2 * Math.PI * vibRate * s) + wander;
      const crack = cracks.find((c) => s >= c.at && s < c.at + c.len);
      freq[i] = contour * vib * (crack ? crack.up : 1);
      const env = Math.min(1, s / 0.06) * Math.min(1, (d - s) / 0.25);
      const tremor = 0.82 + 0.18 * Math.sin(2 * Math.PI * 11 * s + Math.random() * 0.6);
      amp[i] = Math.max(0.0001, strength * env * tremor * (crack ? 0.55 : 1));
    }
    const voice = ctx.createGain();
    voice.gain.value = 0;
    voice.gain.setValueCurveAtTime(amp, t, d);
    for (const [type, mul, level] of [
      ['sawtooth', 1, 1],
      ['sawtooth', 1.007, 0.8],
      ['square', 0.5, 0.3],
    ] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueCurveAtTime(freq.map((f) => f * mul), t, d);
      const g = ctx.createGain();
      g.gain.value = level;
      o.connect(g).connect(voice);
      start(o, t, d);
    }
    // The mouth: three formant bands, an open "aah" moving toward a thin "eee" as it shrieks.
    for (const [f, q, level] of [
      [800 - 200 * bright, 5, 1],
      [1150 + 850 * bright, 7, 0.75],
      [2900, 9, 0.45],
    ] as const) {
      const g = ctx.createGain();
      g.gain.value = level * 5;
      voice.connect(band('bandpass', f, q)).connect(g).connect(out);
    }
    // Breath and rasp riding the same loudness curve.
    const breath = noiseSource();
    const bg = ctx.createGain();
    bg.gain.value = 0;
    bg.gain.setValueCurveAtTime(amp.map((a) => Math.max(0.0001, a * hoarse * 0.7)), t, d);
    breath.connect(band('bandpass', 1800, 0.8)).connect(bg).connect(out);
    start(breath, t, d);
  }

  for (const [at, d, strength] of GURGLES) {
    const t = t0 + at;
    const n = Math.ceil(d * CURVE_RATE);
    const amp = new Float32Array(n);
    // Bubbling: a low voice chopped into wet pulses at an unsteady rate.
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const s = (i / (n - 1)) * d;
      phase += (2 * Math.PI * (12 + Math.random() * 8)) / CURVE_RATE;
      const env = Math.min(1, s / 0.05) * Math.min(1, (d - s) / 0.15);
      amp[i] = Math.max(0.0001, strength * env * Math.abs(Math.sin(phase)) ** 3);
    }
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(85, t + d);
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.setValueCurveAtTime(amp, t, d);
    const lift = ctx.createGain();
    lift.gain.value = 3;
    o.connect(band('lowpass', 700, 4)).connect(g).connect(lift).connect(out);
    start(o, t, d);
    for (let i = 0; i < 6; i++) {
      const b = ctx.createOscillator();
      const bt = t + Math.random() * d;
      b.frequency.setValueAtTime(180 + Math.random() * 80, bt);
      b.frequency.exponentialRampToValueAtTime(520, bt + 0.06);
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.0001, bt);
      bg.gain.exponentialRampToValueAtTime(strength * 0.5, bt + 0.01);
      bg.gain.exponentialRampToValueAtTime(0.0001, bt + 0.07);
      b.connect(bg).connect(out);
      start(b, bt, 0.08);
    }
  }

  // The sizzle: a hiss swelling while it burns, with crackles scattered through it, thickest in the middle.
  const hiss = noiseSource();
  const hg = ctx.createGain();
  hg.gain.setValueAtTime(0.0001, t0);
  hg.gain.exponentialRampToValueAtTime(0.3, t0 + 0.3);
  hg.gain.linearRampToValueAtTime(0.35, t0 + 5.8);
  hg.gain.linearRampToValueAtTime(0.5, t0 + 7.5);
  hg.gain.linearRampToValueAtTime(0.15, t0 + 11);
  hg.gain.linearRampToValueAtTime(0.0001, t0 + SIZZLE_S);
  hiss.connect(band('highpass', 3200, 0.7)).connect(hg).connect(out);
  start(hiss, t0, SIZZLE_S);
  for (let i = 0; i < 140; i++) {
    const spread = (Math.random() - 0.5) * Math.abs(Math.random() * 2 - 1) * 1.9;
    const ct = t0 + Math.max(0, Math.min(SIZZLE_S - 0.1, SIZZLE_S * (0.5 + spread)));
    const c = noiseSource();
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.0001, ct);
    cg.gain.exponentialRampToValueAtTime(0.6, ct + 0.003);
    cg.gain.exponentialRampToValueAtTime(0.0001, ct + 0.03);
    c.connect(band('bandpass', 2500 + Math.random() * 4500, 6)).connect(cg).connect(out);
    start(c, ct, 0.04);
  }
  return sources;
}
