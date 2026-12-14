import { NIGHT_STARTS_AT_HOUR } from '@habit/shared';
import { formatHour, hourCounts, localHour, shortName, usualHour } from '../../charts.ts';
import { habitColour, plural, type ViewProps } from './view.ts';

const C = 180;
const OUTER = 132;
const INNER = 46;

/** A point at a time of day on a 24-hour dial, midnight at the top, `r` from the centre. */
function onDial(hour: number, r: number): [number, number] {
  const a = (hour / 24) * 2 * Math.PI;
  return [C + r * Math.sin(a), C - r * Math.cos(a)];
}

/** The night-owl clock: every tick a dot at the time of day it was made, one ring per habit. */
export function ClockView({ habits, ticks }: ViewProps) {
  const rings = habits.filter((h) => ticks.some((t) => t.habitId === h.id));
  const step = rings.length > 1 ? (OUTER - INNER) / (rings.length - 1) : 0;
  const counts = hourCounts(ticks);
  const busiest = counts.indexOf(Math.max(...counts));
  // The app's night: shaded from 6 PM round to 4 AM.
  const [sx, sy] = onDial(18, OUTER + 10);
  const [ex, ey] = onDial(24 + NIGHT_STARTS_AT_HOUR, OUTER + 10);

  return (
    <>
      <div className="chart-head">
        <h2 className="chart-title">Night-owl clock</h2>
      </div>
      <p className="chart-sub">Each dot is a tick at the time of day you made it. Midnight is at the top; the shaded part is the evening.</p>
      {ticks.length === 0 ? (
        <p className="chart-empty">No ticks in this range yet.</p>
      ) : (
        <figure className="clock-figure" aria-label="24-hour clock of when each habit is ticked">
          <svg viewBox="0 0 360 360" className="clock" data-testid="clock">
            <circle cx={C} cy={C} r={OUTER + 10} className="clock-face" />
            <path d={`M ${C} ${C} L ${sx} ${sy} A ${OUTER + 10} ${OUTER + 10} 0 0 1 ${ex} ${ey} Z`} className="clock-night" />
            {rings.map((h, i) => (
              <circle key={h.id} cx={C} cy={C} r={INNER + i * step} className="clock-ring" />
            ))}
            {Array.from({ length: 24 }, (_, h) => {
              const [x1, y1] = onDial(h, OUTER + 6);
              const [x2, y2] = onDial(h, OUTER + (h % 6 ? 10 : 14));
              return <line key={h} x1={x1} y1={y1} x2={x2} y2={y2} className="clock-tick" />;
            })}
            {[0, 6, 12, 18].map((h) => {
              const [x, y] = onDial(h, OUTER + 28);
              return (
                <text key={h} x={x} y={y + 4} textAnchor="middle" className="clock-label">
                  {formatHour(h).replace(':00', '')}
                </text>
              );
            })}
            {ticks.map((t, k) => {
              const ring = rings.findIndex((h) => h.id === t.habitId);
              if (ring < 0) return null;
              const [x, y] = onDial(localHour(t.checkedAt), INNER + ring * step);
              return <circle key={k} cx={x} cy={y} r={4} fill={habitColour(t.habitId)} className="clock-dot" />;
            })}
            <text x={C} y={C - 4} textAnchor="middle" className="clock-busiest" data-testid="clock-busiest">
              {formatHour(busiest).replace(':00', '')}
            </text>
            <text x={C} y={C + 12} textAnchor="middle" className="clock-caption">
              busiest hour
            </text>
          </svg>
        </figure>
      )}
      <ul className="legend" data-testid="clock-legend">
        {habits.map((h) => {
          const own = ticks.filter((t) => t.habitId === h.id);
          const usual = usualHour(own);
          return (
            <li key={h.id} className="legend-row" data-testid={`clock-${h.id}`} style={{ ['--habit' as string]: habitColour(h.id) }}>
              <span className="habit-dot" aria-hidden="true" />
              <span className="legend-name">{shortName(h.name)}</span>
              <span className="legend-value">{usual === null ? '—' : `usually ${formatHour(usual)}`}</span>
              <span className="legend-share">{plural(own.length, 'tick')}</span>
            </li>
          );
        })}
      </ul>
    </>
  );
}
