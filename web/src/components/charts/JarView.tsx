import { useEffect, useMemo, useRef, useState } from 'react';
import { countByHabit, shortName } from '../../charts.ts';
import { seeded, useElapsed } from './motion.ts';
import { habitColour, plural, type ViewProps } from './view.ts';

const W = 360;
// The jar is drawn on a 360 by 400 sheet; the canvas shows it from y = 56 down, as the space above the lid holds only falling balls.
const H = 400;
const CROP = 56;
// The inside of the jar, where balls may sit.
const IN_LEFT = 78;
const IN_RIGHT = 282;
const IN_BOTTOM = 372;
const IN_TOP = 120;
const FALL_MS = 420;
const BOUNCE_MS = 160;

interface Slot {
  x: number;
  y: number;
}

/**
 * Where n gumballs sit, packed in staggered rows from the bottom of the jar,
 * and how big they are: as big as lets every one of them fit, up to 14.
 */
function packJar(n: number): { r: number; slots: Slot[] } {
  let r = Math.min(14, Math.sqrt(((IN_RIGHT - IN_LEFT) * (IN_BOTTOM - IN_TOP) * 0.8) / (Math.max(1, n) * 2 * Math.sqrt(3))));
  const random = seeded(n);
  for (;;) {
    const slots: Slot[] = [];
    for (let row = 0; slots.length < n; row++) {
      const y = IN_BOTTOM - r - row * r * Math.sqrt(3);
      if (y < IN_TOP + r) break;
      const shift = row % 2 ? r : 0;
      const across: Slot[] = [];
      for (let x = IN_LEFT + r + shift; x <= IN_RIGHT - r; x += 2 * r) across.push({ x, y });
      // Each row fills in a scattered order, as balls tumbling in would.
      for (let i = across.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [across[i], across[j]] = [across[j]!, across[i]!];
      }
      slots.push(...across);
    }
    if (slots.length >= n) return { r, slots: slots.slice(0, n) };
    r *= 0.95;
  }
}

/**
 * The gumball jar: one gumball per tick, dropped in one at a time, oldest
 * first, so the oldest ticks sit at the bottom. Deliberately the slowest
 * possible way to count.
 */
export function JarView({ habits, ticks }: ViewProps) {
  const [run, setRun] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const n = ticks.length;
  const { r, slots } = useMemo(() => packJar(n), [n]);
  const gap = n > 0 ? Math.min(45, 2200 / n) : 0;
  const end = n > 0 ? (n - 1) * gap + FALL_MS + BOUNCE_MS : 0;
  const t = useElapsed(end, `${run}:${n}:${ticks.at(-1)?.checkedAt}:${ticks[0]?.checkedAt}`);
  const colours = useMemo(() => ticks.map((tick) => habitColour(tick.habitId)), [ticks]);
  const counts = countByHabit(habits, ticks).sort((a, b) => b.ticks - a.ticks || a.habit.sortOrder - b.habit.sortOrder);

  useEffect(() => {
    const c = canvas.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (c.width !== W * dpr) {
      c.width = W * dpr;
      c.height = (H - CROP) * dpr;
    }
    g.setTransform(dpr, 0, 0, dpr, 0, -CROP * dpr);
    g.clearRect(0, CROP, W, H);

    const jar = () => {
      g.beginPath();
      g.moveTo(112, 92);
      g.lineTo(112, 108);
      g.quadraticCurveTo(70, 112, 70, 150);
      g.lineTo(70, 364);
      g.quadraticCurveTo(70, 382, 88, 382);
      g.lineTo(272, 382);
      g.quadraticCurveTo(290, 382, 290, 364);
      g.lineTo(290, 150);
      g.quadraticCurveTo(290, 112, 248, 108);
      g.lineTo(248, 92);
    };
    jar();
    g.fillStyle = 'rgba(255,255,255,0.04)';
    g.fill();

    for (let i = 0; i < n; i++) {
      const start = i * gap;
      if (t < start) break;
      const slot = slots[i]!;
      const f = Math.min(1, (t - start) / FALL_MS);
      const fromX = 180 + Math.sin(i * 12.9898) * 30;
      let x = fromX + (slot.x - fromX) * f;
      let y = 40 + (slot.y - 40) * f * f;
      if (f >= 1) {
        const b = Math.min(1, (t - start - FALL_MS) / BOUNCE_MS);
        x = slot.x;
        y = slot.y - Math.sin(b * Math.PI) * Math.min(4, r * 0.6);
      }
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fillStyle = colours[i]!;
      g.fill();
      if (r >= 3) {
        g.beginPath();
        g.arc(x - r * 0.35, y - r * 0.35, r * 0.32, 0, Math.PI * 2);
        g.fillStyle = 'rgba(255,255,255,0.55)';
        g.fill();
      }
    }

    jar();
    g.strokeStyle = 'rgba(246,241,255,0.45)';
    g.lineWidth = 2.5;
    g.stroke();
    // The glass's shine, down its left side.
    g.beginPath();
    g.moveTo(82, 160);
    g.lineTo(82, 340);
    g.strokeStyle = 'rgba(255,255,255,0.18)';
    g.lineWidth = 6;
    g.lineCap = 'round';
    g.stroke();
    // The lid.
    g.fillStyle = '#4a3a5c';
    g.beginPath();
    g.roundRect(104, 70, 152, 24, 6);
    g.fill();
    g.fillStyle = '#f6f1ff';
    g.font = '700 13px -apple-system, "Segoe UI", system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(`${Math.min(n, Math.ceil(t / Math.max(gap, 1)))} GUMBALLS`, 180, 87);
  }, [t, n, slots, r, gap, colours]);

  return (
    <>
      <div className="chart-head">
        <h2 className="chart-title">Gumball jar</h2>
        <button type="button" className="chip" onClick={() => setRun((x) => x + 1)} data-testid="jar-again">
          Pour again
        </button>
      </div>
      <p className="chart-sub">One gumball per tick, oldest at the bottom. {plural(n, 'gumball')}, zero calories.</p>
      <canvas
        ref={canvas}
        className="jar"
        width={W}
        height={H - CROP}
        data-testid="jar"
        data-balls={n}
        data-state={t >= end ? 'settled' : 'pouring'}
        role="img"
        aria-label={`A jar of ${plural(n, 'gumball')}, one per tick, coloured by habit`}
      />
      <ul className="legend" data-testid="jar-legend">
        {counts.map((c) => (
          <li key={c.habit.id} className="legend-row" style={{ ['--habit' as string]: habitColour(c.habit.id) }}>
            <span className="habit-dot" aria-hidden="true" />
            <span className="legend-name">{shortName(c.habit.name)}</span>
            <span className="legend-value">{c.ticks}</span>
            <span className="legend-share">{n ? `${Math.round((c.ticks / n) * 100)}%` : '—'}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
