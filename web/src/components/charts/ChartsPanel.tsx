import { useEffect, useMemo, useState } from 'react';
import { nightOf } from '@habit/shared';
import { api, type DataHabit } from '../../api.ts';
import { filterTicks, shortName, toTicks, type ChartFilter, type RangeChoice, type SourceChoice, type Tick } from '../../charts.ts';
import { BarsView } from './BarsView.tsx';
import { PieView } from './PieView.tsx';
import { RaceView } from './RaceView.tsx';
import { ChonkView } from './ChonkView.tsx';
import { JarView } from './JarView.tsx';
import { ClockView } from './ClockView.tsx';
import { TickList } from './TickList.tsx';
import { habitColour, type ViewProps } from './view.ts';

export const VIEWS = [
  { id: 'bars', label: 'Bars', Component: BarsView },
  { id: 'pie', label: 'Pie', Component: PieView },
  { id: 'race', label: 'Race', Component: RaceView },
  { id: 'chonk', label: 'Chonk', Component: ChonkView },
  { id: 'jar', label: 'Jar', Component: JarView },
  { id: 'clock', label: 'Clock', Component: ClockView },
  { id: 'list', label: 'List', Component: TickList },
] as const;

export type ViewId = (typeof VIEWS)[number]['id'];

const RANGES: { value: RangeChoice; label: string }[] = [
  { value: 7, label: '7 nights' },
  { value: 30, label: '30 nights' },
  { value: 90, label: '90 nights' },
  { value: 'all', label: 'All time' },
];

const SOURCES: { value: SourceChoice; label: string }[] = [
  { value: 'any', label: 'Any source' },
  { value: 'tap', label: 'Taps' },
  { value: 'chat', label: 'Chats' },
];

export function isView(id: string | null): id is ViewId {
  return VIEWS.some((v) => v.id === id);
}

/** The Charts tab of the data page: filters over every view, and the view chosen. */
export function ChartsPanel({ view, onView }: { view: ViewId; onView: (v: ViewId) => void }) {
  const [data, setData] = useState<{ habits: DataHabit[]; ticks: Tick[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [range, setRange] = useState<RangeChoice>('all');
  const [source, setSource] = useState<SourceChoice>('any');
  const [chosen, setChosen] = useState<ReadonlySet<string> | null>(null);

  useEffect(() => {
    api
      .dataTicks()
      .then((r) => {
        const ticks = toTicks(r.ticks);
        const ticked = new Set(ticks.map((t) => t.habitId));
        // A retired habit shows only when it still has ticks to count.
        const habits = r.habits.filter((h) => !h.archivedAt || ticked.has(h.id));
        setData({ habits, ticks });
        setChosen(new Set(habits.filter((h) => !h.archivedAt).map((h) => h.id)));
      })
      .catch((err: Error) => setError(err instanceof TypeError ? 'Cannot reach the habit server. Is Tailscale connected?' : err.message));
  }, []);

  const tonight = nightOf(new Date());
  const filter = useMemo<ChartFilter>(() => ({ range, source, habits: chosen ?? new Set() }), [range, source, chosen]);
  const ticks = useMemo(() => (data ? filterTicks(data.ticks, filter, tonight) : []), [data, filter, tonight]);

  if (error) return <div className="banner">{error}</div>;
  if (!data || !chosen) return <p className="data-summary">Loading…</p>;

  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setChosen(next);
  };
  // The presets pick from the current checklist; a retired habit is only ever picked by its own chip.
  const presetIds = (which: 'all' | 'day' | 'week') =>
    data.habits.filter((h) => !h.archivedAt && (which === 'all' || h.period === which)).map((h) => h.id);
  const pick = (which: 'all' | 'day' | 'week') => setChosen(new Set(presetIds(which)));
  const preset = (which: 'all' | 'day' | 'week') => {
    const ids = presetIds(which);
    return ids.length === chosen.size && ids.every((id) => chosen.has(id));
  };

  const View = VIEWS.find((v) => v.id === view)!.Component;
  const props: ViewProps = { habits: data.habits.filter((h) => chosen.has(h.id)), all: data.ticks, ticks, filter, tonight };

  return (
    <div className="charts" data-testid="charts">
      <nav className="chart-views" aria-label="Ways to view the ticks">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            className={`chip view-chip${v.id === view ? ' on' : ''}`}
            aria-pressed={v.id === view}
            onClick={() => onView(v.id)}
            data-testid={`view-${v.id}`}
          >
            {v.label}
          </button>
        ))}
      </nav>

      <section className="card chart-filters" aria-label="Filters">
        <div className="filter-row" role="group" aria-label="Range">
          {RANGES.map((r) => (
            <button
              key={r.value}
              type="button"
              className={`chip${range === r.value ? ' on' : ''}`}
              aria-pressed={range === r.value}
              onClick={() => setRange(r.value)}
              data-testid={`range-${r.value}`}
            >
              {r.label}
            </button>
          ))}
        </div>
        <div className="filter-row" role="group" aria-label="Source">
          {SOURCES.map((s) => (
            <button
              key={s.value}
              type="button"
              className={`chip${source === s.value ? ' on' : ''}`}
              aria-pressed={source === s.value}
              onClick={() => setSource(s.value)}
              data-testid={`source-${s.value}`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="filter-row" role="group" aria-label="Habits">
          {(['all', 'day', 'week'] as const).map((w) => (
            <button
              key={w}
              type="button"
              className={`chip${preset(w) ? ' on' : ''}`}
              aria-pressed={preset(w)}
              onClick={() => pick(w)}
              data-testid={`habits-${w}`}
            >
              {w === 'all' ? 'All habits' : w === 'day' ? 'Daily' : 'Weekly'}
            </button>
          ))}
        </div>
        <div className="habit-chips" role="group" aria-label="Pick habits">
          {data.habits.map((h) => (
            <button
              key={h.id}
              type="button"
              className={`chip habit-chip${chosen.has(h.id) ? ' on' : ''}`}
              aria-pressed={chosen.has(h.id)}
              onClick={() => toggle(h.id)}
              data-testid={`habit-chip-${h.id}`}
              style={{ ['--habit' as string]: habitColour(h.id) }}
            >
              <span className="habit-dot" aria-hidden="true" />
              {shortName(h.name)}
              {h.archivedAt ? <span className="data-kind">retired</span> : null}
            </button>
          ))}
        </div>
      </section>

      <section className="card chart-card" aria-label={VIEWS.find((v) => v.id === view)!.label} data-testid={`chart-${view}`}>
        {props.habits.length === 0 ? (
          <p className="chart-empty">Pick a habit above to see it here.</p>
        ) : (
          <View {...props} />
        )}
      </section>
    </div>
  );
}
