import { useState } from 'react';
import { formatHour, localHour, shortName } from '../../charts.ts';
import { habitColour, nightLabel, plural, type ViewProps } from './view.ts';

const PAGE = 60;

/** Every tick the filter keeps, newest first, grouped by night, in words rather than columns. */
export function TickList({ habits, ticks }: ViewProps) {
  const [shown, setShown] = useState(PAGE);
  const names = new Map(habits.map((h) => [h.id, shortName(h.name)]));
  const newest = ticks.slice().reverse().slice(0, shown);
  const nights: { night: string; ticks: typeof newest }[] = [];
  for (const t of newest) {
    if (nights.at(-1)?.night !== t.night) nights.push({ night: t.night, ticks: [] });
    nights.at(-1)!.ticks.push(t);
  }

  return (
    <>
      <div className="chart-head">
        <h2 className="chart-title">Every tick</h2>
        <span className="chart-total">{plural(ticks.length, 'tick')}</span>
      </div>
      {ticks.length === 0 ? <p className="chart-empty">No ticks in this range yet.</p> : null}
      <ol className="tick-list" data-testid="tick-list">
        {nights.map((n) => (
          <li key={n.night} className="tick-night">
            <h3 className="tick-night-name">{nightLabel(n.night)}</h3>
            <ul>
              {n.ticks.map((t, i) => (
                <li key={i} className="tick-row" data-testid="tick-row" style={{ ['--habit' as string]: habitColour(t.habitId) }}>
                  <span className="tick-time">{formatHour(localHour(t.checkedAt))}</span>
                  <span className="habit-dot" aria-hidden="true" />
                  <span className="tick-name">{names.get(t.habitId) ?? t.habitId}</span>
                  {t.extra ? <span className="data-kind">extra</span> : null}
                  <span className="tick-source">{t.source}</span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {ticks.length > shown ? (
        <button type="button" className="chip more" onClick={() => setShown((s) => s + PAGE)} data-testid="ticks-more">
          Show {Math.min(PAGE, ticks.length - shown)} more
        </button>
      ) : null}
    </>
  );
}
