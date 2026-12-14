import { useState } from 'react';
import { countByHabit, shortName } from '../../charts.ts';
import { easeOutBack, useElapsed } from './motion.ts';
import { habitColour, plural, type ViewProps } from './view.ts';

const SKIN = ['#f2c9a0', '#c68a5b', '#8d5a3b'];
const HAIR = ['#2b1d2e', '#6b3f1f', '#141018'];
const INFLATE_MS = 1100;
const END_MS = 2600;

/** What a figure's size is called, from a twig to an absolute unit. */
function sizeName(ticks: number, girth: number): string {
  if (ticks === 0) return 'Twig';
  if (girth < 0.25) return 'Snacky';
  if (girth < 0.5) return 'Sturdy';
  if (girth < 0.8) return 'Thicc';
  return 'Absolute unit';
}

/**
 * A cartoon person in the habit's colour, feet at (55, 122) in a 110-wide
 * box. Even the roundest figure's hair bun stays below y 24, which is where
 * the view's box starts. `girth` 0 is a twig and 1 the roundest on screen.
 */
function Figure({ girth, woman, colour, skin, hair, jiggle }: { girth: number; woman: boolean; colour: string; skin: string; hair: string; jiggle: number }) {
  const g = Math.max(0, girth);
  const hipY = 100;
  const rx = (9 + 34 * g) * (1 + jiggle);
  const ry = (16 + 8 * g) * (1 - jiggle * 0.5);
  const cy = hipY - ry + 6;
  const hr = 10 + 2.5 * g;
  const hy = cy - ry - hr + 5;
  const legX = 5 + 9 * g;
  const limb = 4 + 3 * g;
  return (
    <g strokeLinecap="round">
      <path d={`M ${55 - legX} ${hipY} L ${55 - legX - 1} 121 M ${55 + legX} ${hipY} L ${55 + legX + 1} 121`} stroke={skin} strokeWidth={limb} />
      <path d={`M ${55 - legX - 6} 122 h 8 M ${55 + legX - 2} 122 h 8`} stroke={hair} strokeWidth={4} />
      <path
        d={`M ${55 - rx * 0.7} ${cy - ry * 0.5} L ${55 - rx - 8} ${cy + 4} M ${55 + rx * 0.7} ${cy - ry * 0.5} L ${55 + rx + 8} ${cy + 4}`}
        stroke={skin}
        strokeWidth={limb}
      />
      <ellipse cx={55} cy={cy} rx={rx} ry={ry} fill={colour} />
      {woman ? <path d={`M ${55 - rx * 0.92} ${cy + ry * 0.35} L ${55 - rx - 5} ${hipY + 7} L ${55 + rx + 5} ${hipY + 7} L ${55 + rx * 0.92} ${cy + ry * 0.35} Z`} fill={colour} /> : null}
      {g > 0.3 ? <circle cx={55} cy={cy + ry * 0.25} r={1.4} fill="rgba(0,0,0,0.35)" /> : null}
      {g > 0.6 ? <path d={`M ${55 - hr * 0.6} ${hy + hr - 1} Q 55 ${hy + hr + 5} ${55 + hr * 0.6} ${hy + hr - 1}`} stroke={skin} strokeWidth={3} fill="none" /> : null}
      <circle cx={55} cy={hy} r={hr} fill={skin} />
      {woman ? <circle cx={55} cy={hy - hr - 1} r={hr * 0.42} fill={hair} /> : null}
      <path d={`M ${55 - hr} ${hy - 1} A ${hr} ${hr} 0 0 1 ${55 + hr} ${hy - 1} Q 55 ${hy - hr * 0.4} ${55 - hr} ${hy - 1} Z`} fill={hair} />
      {woman ? <path d={`M ${55 - hr + 1} ${hy - 1} L ${55 - hr + 0.5} ${hy + hr * 0.7} M ${55 + hr - 1} ${hy - 1} L ${55 + hr - 0.5} ${hy + hr * 0.7}`} stroke={hair} strokeWidth={3} /> : null}
      <circle cx={55 - 3.6} cy={hy + 1} r={1.4} fill="#1b1325" />
      <circle cx={55 + 3.6} cy={hy + 1} r={1.4} fill="#1b1325" />
      {g > 0.4 ? (
        <>
          <circle cx={55 - 6.5} cy={hy + 4} r={2} fill="rgba(255,95,130,0.45)" />
          <circle cx={55 + 6.5} cy={hy + 4} r={2} fill="rgba(255,95,130,0.45)" />
        </>
      ) : null}
      <path d={`M ${55 - 3.5} ${hy + 4.5} Q 55 ${hy + 8} ${55 + 3.5} ${hy + 4.5}`} stroke="#1b1325" strokeWidth={1.3} fill="none" />
    </g>
  );
}

/**
 * The chonk chart: each habit is a little person in its colour, men and
 * women in turn, who grows rounder with every tick. The habit with the most
 * ticks is the roundest; one with none stays a twig.
 */
export function ChonkView({ habits, ticks }: ViewProps) {
  const [run, setRun] = useState(0);
  const counts = countByHabit(habits, ticks);
  const max = Math.max(1, ...counts.map((c) => c.ticks));
  const t = useElapsed(END_MS, `${run}:${counts.map((c) => c.ticks).join()}`);

  return (
    <>
      <div className="chart-head">
        <h2 className="chart-title">Chonk chart</h2>
        <button type="button" className="chip" onClick={() => setRun((r) => r + 1)} data-testid="chonk-again">
          Feed again
        </button>
      </div>
      <p className="chart-sub">Every habit is a little person who gets rounder with every tick.</p>
      <ul className="chonks" data-testid="chonks">
        {counts.map((c, i) => {
          const girth = c.ticks / max;
          const grow = easeOutBack((t - i * 60) / INFLATE_MS);
          const after = t - i * 60 - INFLATE_MS;
          const jiggle = after > 0 ? 0.07 * girth * Math.sin(after / 45) * Math.exp(-after / 420) : 0;
          return (
            <li key={c.habit.id} className="chonk" data-testid={`chonk-${c.habit.id}`} data-girth={girth.toFixed(3)}>
              <svg viewBox="0 24 110 104" aria-hidden="true">
                <Figure
                  girth={girth * grow}
                  woman={i % 2 === 1}
                  colour={habitColour(c.habit.id)}
                  skin={SKIN[i % SKIN.length]!}
                  hair={HAIR[(i + 1) % HAIR.length]!}
                  jiggle={jiggle}
                />
              </svg>
              <span className="chonk-name">{shortName(c.habit.name)}</span>
              <span className="chonk-count">
                {plural(c.ticks, 'tick')} · {sizeName(c.ticks, girth)}
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}
