import { useState } from 'react';
import { countByHabit, shortName, standings } from '../../charts.ts';
import { habitColour, type ViewProps } from './view.ts';

type Metric = 'ticks' | 'consistency';

/** Ranked horizontal bars: ticks per habit, or the share of nights or weeks met. */
export function BarsView({ habits, all, ticks, filter, tonight }: ViewProps) {
  const [metric, setMetric] = useState<Metric>('ticks');
  const rows =
    metric === 'ticks'
      ? countByHabit(habits, ticks)
          .map((c) => ({ habit: c.habit, value: c.ticks, label: String(c.ticks), detail: c.extras ? `+${c.extras} extra` : '' }))
          .sort((a, b) => b.value - a.value || a.habit.sortOrder - b.habit.sortOrder)
      : standings(habits, all, filter, tonight).map((s) => ({
          habit: s.habit,
          value: s.consistency.ratio ?? 0,
          label: s.consistency.ratio === null ? '—' : `${Math.round(s.consistency.ratio * 100)}%`,
          detail:
            s.consistency.periods === 0
              ? 'not started'
              : `${s.consistency.met} / ${s.consistency.periods} ${s.habit.period === 'week' ? 'weeks' : 'nights'}`,
        }));
  const max = metric === 'ticks' ? Math.max(1, ...rows.map((r) => r.value)) : 1;

  return (
    <>
      <div className="chart-head">
        <h2 className="chart-title">{metric === 'ticks' ? 'Ticks per habit' : 'How consistent each habit is'}</h2>
        <div className="segmented" role="group" aria-label="Measure">
          {(['ticks', 'consistency'] as const).map((m) => (
            <button key={m} type="button" className={`chip${metric === m ? ' on' : ''}`} aria-pressed={metric === m} onClick={() => setMetric(m)} data-testid={`metric-${m}`}>
              {m === 'ticks' ? 'Ticks' : 'Consistency'}
            </button>
          ))}
        </div>
      </div>
      <p className="chart-sub">
        {metric === 'ticks'
          ? 'Every tick in the range, extras included.'
          : 'Nights (daily) or weeks (weekly) that met the target, since the habit started. Tonight counts once it is met.'}
      </p>
      <ol className="bars" data-testid="bars" key={metric}>
        {rows.map((r, i) => (
          <li key={r.habit.id} className="bar-row" data-testid={`bar-${r.habit.id}`} style={{ ['--habit' as string]: habitColour(r.habit.id), ['--i' as string]: i }}>
            <span className="bar-name">{shortName(r.habit.name)}</span>
            <span className="bar-track">
              <span className="chart-bar" style={{ width: `${(r.value / max) * 100}%` }} />
            </span>
            <span className="bar-value" data-testid="bar-value">
              {r.label}
            </span>
            {r.detail ? <span className="bar-detail">{r.detail}</span> : null}
          </li>
        ))}
      </ol>
    </>
  );
}
