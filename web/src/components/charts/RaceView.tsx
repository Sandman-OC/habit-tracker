import { useMemo, useState } from 'react';
import { race, shortName, standings, type Standing } from '../../charts.ts';
import { clamp01, easeOutBack, easeOutCubic, seeded, smoothstep, useElapsed } from './motion.ts';
import { habitColour, nightLabel, type ViewProps } from './view.ts';

/** The race runs this long, whatever the range: a fortnight and a year both take six seconds. */
export const RACE_MS = 6000;
/** The podium rises this long after the start, once the leader has broken the tape. */
export const PODIUM_MS = RACE_MS + 700;
const END_MS = PODIUM_MS + 2600;

const START_X = 96;
const FINISH_X = 336;
const TOP = 30;
const LANE = 26;

const MEDALS = ['#ffcc33', '#c9d1e0', '#d68a4a'];
// The podium's floor in its 360 by 140 drawing: the winner's block rises to 66, its name 56 above that.
const FLOOR = 136;

const trim = (name: string, max: number) => (name.length > max ? `${name.slice(0, max - 1)}…` : name);
const percent = (s: Standing) => (s.consistency.ratio === null ? '—' : `${Math.round(s.consistency.ratio * 100)}%`);

/**
 * A stick runner with its feet at (x, y). `stride` is how far it has run, in
 * radians of leg swing, so a runner standing still keeps its legs still.
 */
function Runner({ x, y, colour, stride, cheer = false, scale = 1 }: { x: number; y: number; colour: string; stride: number; cheer?: boolean; scale?: number }) {
  const swing = Math.sin(stride) * 0.75;
  const leg = (a: number) => `M -1 -7 L ${-1 + 7.5 * Math.sin(a)} ${-7 + 7 * Math.cos(a)}`;
  const arm = (a: number) => `M 0.5 -12 L ${0.5 + 5.5 * Math.sin(a)} ${-12 + 5.5 * Math.cos(a)}`;
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} stroke={colour} strokeWidth={2.4} strokeLinecap="round" fill="none">
      <circle cx={2} cy={-17.5} r={3.6} fill={colour} stroke="none" />
      <path d="M 1.5 -13.5 L -1 -7" />
      <path d={leg(swing)} />
      <path d={leg(-swing)} />
      {cheer ? (
        <>
          <path d="M 0.5 -12 L -5 -19" />
          <path d="M 0.5 -12 L 6 -19" />
        </>
      ) : (
        <>
          <path d={arm(-swing + 0.3)} />
          <path d={arm(swing + 0.3)} />
        </>
      )}
    </g>
  );
}

/**
 * The race: each habit runs its own lane through the range's nights, one
 * step for each night (or week) it met its target, so the most consistent
 * habit breaks the tape. Then the top three take the podium.
 */
export function RaceView({ habits, all, filter, tonight }: ViewProps) {
  const [run, setRun] = useState(0);
  const ranked = useMemo(() => standings(habits, all, filter, tonight), [habits, all, filter, tonight]);
  const { nights, runners } = useMemo(() => race(ranked, all, filter.range, tonight), [ranked, all, filter.range, tonight]);
  const t = useElapsed(END_MS, `${run}:${ranked.map((s) => s.habit.id).join()}:${filter.range}:${filter.source}`);

  const finals = runners.map((r) => r.progress.at(-1) ?? 0);
  const lead = Math.max(0, ...finals);
  const n = nights.length;
  // Race time in nights: night k's steps land between k and k + 1.
  const s = clamp01(t / RACE_MS) * n;
  const at = (progress: number[]) => {
    if (n === 0) return 0;
    const k = Math.min(n - 1, Math.floor(s));
    const before = k > 0 ? progress[k - 1]! : 0;
    return s >= n ? progress[n - 1]! : before + (progress[k]! - before) * smoothstep(s - k);
  };
  const night = nights[Math.min(n - 1, Math.floor(s))];
  const state = t < RACE_MS ? 'running' : t < PODIUM_MS ? 'finished' : 'podium';
  const height = TOP + runners.length * LANE + 8;
  const podium = ranked.filter((r) => r.consistency.ratio !== null).slice(0, 3);

  return (
    <>
      <div className="chart-head">
        <h2 className="chart-title">The consistency race</h2>
        <button type="button" className="chip" onClick={() => setRun((r) => r + 1)} data-testid="race-again">
          Race again
        </button>
      </div>
      <p className="chart-sub">Each habit takes a step every night (or week) it met its target. The most consistent breaks the tape.</p>
      <figure className="race-figure" aria-label="Race of the habits, one lane each">
        <svg viewBox={`0 0 360 ${height}`} className="race" data-testid="race" data-state={state}>
          <text x={4} y={16} className="race-ticker" data-testid="race-night">
            {state === 'running' && night ? `NIGHT ${Math.min(n, Math.floor(s) + 1)} / ${n}` : 'FINISH'}
          </text>
          <text x={356} y={16} textAnchor="end" className="race-ticker">
            {night ? nightLabel(state === 'running' ? night : nights[n - 1]!) : ''}
          </text>
          {runners.map((r, i) => {
            const y = TOP + i * LANE;
            const p = at(r.progress);
            const x = START_X + (lead > 0 ? p / lead : 0) * (FINISH_X - START_X - 8);
            const name = shortName(r.standing.habit.name);
            return (
              <g key={r.standing.habit.id} data-testid={`runner-${r.standing.habit.id}`} data-x={x.toFixed(1)}>
                <rect x={0} y={y} width={360} height={LANE} className={i % 2 ? 'lane odd' : 'lane'} />
                <rect x={0} y={y + 4} width={3} height={LANE - 8} rx={1.5} fill={habitColour(r.standing.habit.id)} />
                <text x={8} y={y + LANE / 2 + 4} className="lane-name">
                  {trim(name, 13)}
                </text>
                {r.standing.consistency.ratio === null ? (
                  <text x={START_X + 14} y={y + LANE / 2 + 4} className="lane-dns">
                    DID NOT START
                  </text>
                ) : (
                  <Runner x={x} y={y + LANE - 3} colour={habitColour(r.standing.habit.id)} stride={(p / Math.max(lead, 0.01)) * 64} />
                )}
              </g>
            );
          })}
          <line x1={START_X - 4} x2={START_X - 4} y1={TOP} y2={height - 8} className="race-line" />
          {Array.from({ length: Math.ceil((height - 8 - TOP) / 6) }, (_, k) => (
            <rect key={k} x={FINISH_X + (k % 2) * 3} y={TOP + k * 6} width={3} height={Math.min(6, height - 8 - TOP - k * 6)} className="race-check" />
          ))}
          {state === 'running' ? <line x1={FINISH_X - 1} x2={FINISH_X - 1} y1={TOP} y2={height - 8} className="race-tape" /> : null}
        </svg>
      </figure>
      {state === 'podium' ? <Podium podium={podium} t={t - PODIUM_MS} /> : null}
      {state === 'podium' ? (
        <ol className="standings" data-testid="race-standings">
          {ranked.map((r, i) => (
            <li key={r.habit.id} className="standing" style={{ ['--habit' as string]: habitColour(r.habit.id) }}>
              <span className="standing-rank">{r.consistency.ratio === null ? 'DNS' : i + 1}</span>
              <span className="habit-dot" aria-hidden="true" />
              <span className="standing-name">{shortName(r.habit.name)}</span>
              <span className="standing-score">{percent(r)}</span>
              <span className="standing-detail">
                {r.consistency.periods === 0
                  ? 'not started'
                  : `${r.consistency.met} / ${r.consistency.periods} ${r.habit.period === 'week' ? 'weeks' : 'nights'}`}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </>
  );
}

/** Second, first and third, left to right, rising from the floor; confetti falls once. */
function Podium({ podium, t }: { podium: Standing[]; t: number }) {
  if (podium.length === 0) return <p className="chart-empty">Nobody has a full night or week to count yet.</p>;
  const places = [
    { rank: 2, x: 90, h: 50 },
    { rank: 1, x: 180, h: 70 },
    { rank: 3, x: 270, h: 36 },
  ].filter((p) => p.rank <= podium.length);
  const rise = easeOutBack(t / 500);
  const random = seeded(7);
  const confetti = Array.from({ length: 40 }, () => ({
    x: random() * 360,
    delay: random() * 900,
    spin: random() * 720 - 360,
    colour: random() < 0.4 ? MEDALS[0]! : habitColour(podium[Math.floor(random() * podium.length)]!.habit.id),
  }));
  return (
    <figure className="podium-figure" aria-label="The podium: the three most consistent habits">
      <svg viewBox="0 0 360 140" className="podium" data-testid="podium">
        {places.map(({ rank, x, h }) => {
          const s = podium[rank - 1]!;
          const top = FLOOR - h * rise;
          const shown = clamp01((t - 250) / 300);
          return (
            <g key={rank} data-testid={`podium-${rank}`} data-habit={s.habit.id}>
              <rect x={x - 43} y={top} width={86} height={FLOOR - top} rx={4} className="podium-block" />
              <rect x={x - 43} y={top} width={86} height={4} rx={2} fill={MEDALS[rank - 1]} />
              <text x={x} y={top + 30} textAnchor="middle" className="podium-rank">
                {rank}
              </text>
              <g opacity={shown}>
                <Runner x={x} y={top} colour={habitColour(s.habit.id)} stride={0} cheer={rank === 1} scale={1.7} />
                <text x={x} y={top - 56} textAnchor="middle" className="podium-name">
                  {trim(shortName(s.habit.name), 14)}
                </text>
                <text x={x} y={top - 44} textAnchor="middle" className="podium-score">
                  {percent(s)}
                </text>
              </g>
            </g>
          );
        })}
        {confetti.map((c, i) => {
          const f = (t - c.delay) / 1700;
          if (f <= 0 || f >= 1) return null;
          const y = -8 + easeOutCubic(f) * (FLOOR + 10);
          return <rect key={i} x={c.x + Math.sin(f * 9 + i) * 8} y={y} width={4} height={7} fill={c.colour} transform={`rotate(${c.spin * f} ${c.x} ${y})`} opacity={1 - f * 0.6} />;
        })}
      </svg>
    </figure>
  );
}
