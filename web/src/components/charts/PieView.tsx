import { countByHabit, shortName } from '../../charts.ts';
import { habitColour, plural, type ViewProps } from './view.ts';

const R = 100;
const C = 120;

function slice(from: number, to: number, r: number): string {
  // Angles in turns, 0 at twelve o'clock, clockwise.
  const point = (turn: number) => {
    const a = turn * 2 * Math.PI;
    return `${C + r * Math.sin(a)} ${C - r * Math.cos(a)}`;
  };
  return `M ${C} ${C} L ${point(from)} A ${r} ${r} 0 ${to - from > 0.5 ? 1 : 0} 1 ${point(to)} Z`;
}

/** Each habit's share of the ticks as a pie; the biggest slice pops out. */
export function PieView({ habits, ticks }: ViewProps) {
  const counts = countByHabit(habits, ticks).sort((a, b) => b.ticks - a.ticks || a.habit.sortOrder - b.habit.sortOrder);
  const total = counts.reduce((n, c) => n + c.ticks, 0);
  let at = 0;
  const slices = counts
    .filter((c) => c.ticks > 0)
    .map((c, i) => {
      const from = at;
      at += c.ticks / total;
      const mid = (from + at) / 2;
      // The biggest slice slides 8 units out along its middle.
      const pop = i === 0 && c.ticks < total ? 8 : 0;
      return { c, from, to: at, dx: pop * Math.sin(mid * 2 * Math.PI), dy: -pop * Math.cos(mid * 2 * Math.PI) };
    });

  return (
    <>
      <div className="chart-head">
        <h2 className="chart-title">Share of all ticks</h2>
        <span className="chart-total" data-testid="pie-total">
          {plural(total, 'tick')}
        </span>
      </div>
      {total === 0 ? (
        <p className="chart-empty">No ticks in this range yet.</p>
      ) : (
        <figure className="pie-figure" aria-label="Pie chart of each habit's share of the ticks">
          <svg viewBox="0 0 240 240" className="pie" data-testid="pie">
            <g className="pie-spin">
              {slices.map((s) =>
                s.to - s.from >= 1 ? (
                  <circle key={s.c.habit.id} cx={C} cy={C} r={R} fill={habitColour(s.c.habit.id)} data-habit={s.c.habit.id} />
                ) : (
                  <path
                    key={s.c.habit.id}
                    d={slice(s.from, s.to, R)}
                    transform={`translate(${s.dx} ${s.dy})`}
                    fill={habitColour(s.c.habit.id)}
                    className="pie-slice"
                    data-habit={s.c.habit.id}
                  />
                ),
              )}
            </g>
          </svg>
        </figure>
      )}
      <ul className="legend" data-testid="pie-legend">
        {counts.map((c) => (
          <li key={c.habit.id} className="legend-row" data-testid={`pie-${c.habit.id}`} style={{ ['--habit' as string]: habitColour(c.habit.id) }}>
            <span className="habit-dot" aria-hidden="true" />
            <span className="legend-name">{shortName(c.habit.name)}</span>
            <span className="legend-value">{c.ticks}</span>
            <span className="legend-share">{total ? `${Math.round((c.ticks / total) * 100)}%` : '—'}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
