import type { CSSProperties, ReactNode } from 'react';
import { activityOf } from '../activities.ts';
import type { HabitToday } from '../api.ts';
import { EFFECTS } from '../effects/registry.ts';
import { lookOf, rowHint, rowState, type IconName } from '../habits.ts';
import { css } from '../theme.ts';
import { Switch } from './Switch.tsx';

const ICONS: Record<IconName, ReactNode> = {
  seal: (
    <>
      <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="2.4" />
      <circle cx="12" cy="12" r="3.5" fill="currentColor" />
    </>
  ),
  drop: <path d="M12 3c3 4.5 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 3-6.5 6-11z" fill="currentColor" />,
  plate: (
    <>
      <circle cx="13" cy="12" r="7.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="13" cy="12" r="3.5" fill="currentColor" />
      <path d="M3 4v16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </>
  ),
  steps: (
    <>
      <ellipse cx="8" cy="8" rx="3" ry="4.5" fill="currentColor" />
      <ellipse cx="16" cy="15" rx="3" ry="4.5" fill="currentColor" />
    </>
  ),
  wok: (
    <>
      <path d="M2 11h16a8 8 0 0 1-16 0z" fill="currentColor" />
      <path d="M18 11h4" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M7 7c0-2 2-2 2-4M12 7c0-2 2-2 2-4" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
    </>
  ),
  moon: <path d="M15 3a9 9 0 1 0 6 13A7 7 0 0 1 15 3z" fill="currentColor" />,
  knife: (
    <>
      <path d="M3 17L17 3c2 2 2 6-1 9l-8 8z" fill="currentColor" />
      <path d="M7 19l-3 3" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    </>
  ),
  pair: (
    <>
      <circle cx="8" cy="7" r="3" fill="currentColor" />
      <circle cx="16" cy="7" r="3" fill="currentColor" />
      <path d="M2.5 20a5.5 5.5 0 0 1 11 0zM10.5 20a5.5 5.5 0 0 1 11 0z" fill="currentColor" />
    </>
  ),
  sparkle: (
    <>
      <path d="M10 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" fill="currentColor" />
      <path d="M18 14l1 3 3 1-3 1-1 3-1-3-3-1 3-1z" fill="currentColor" />
    </>
  ),
  bar: (
    <>
      <path d="M2 12h20" stroke="currentColor" strokeWidth="2.4" />
      <rect x="4" y="6" width="3.2" height="12" rx="1" fill="currentColor" />
      <rect x="16.8" y="6" width="3.2" height="12" rx="1" fill="currentColor" />
    </>
  ),
  star: <path d="M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="currentColor" />,
  dot: <circle cx="12" cy="12" r="5" fill="currentColor" />,
};

interface ChecklistProps {
  habits: HabitToday[];
  busy: boolean;
  onToggle(h: HabitToday): void;
  onMinus(h: HabitToday): void;
  onPlay(h: HabitToday): void;
}

export function Checklist({ habits, busy, onToggle, onMinus, onPlay }: ChecklistProps) {
  const daily = habits.filter((h) => h.period === 'day');
  const weekly = habits.filter((h) => h.period === 'week');
  const dailyDone = daily.filter((h) => h.met).length;
  const rows = (group: HabitToday[]) =>
    group.map((h) => <Row key={h.id} habit={h} busy={busy} onToggle={onToggle} onMinus={onMinus} onPlay={onPlay} />);
  return (
    <section className="card tonight" aria-label="Tonight">
      <h2>
        <span>TONIGHT</span>
      </h2>
      <h3 className="checklist-group" data-testid="group-daily">
        <span>DAILY</span>
        <span data-testid="daily-count">
          {dailyDone} / {daily.length}
        </span>
      </h3>
      <div className="checklist" data-testid="rows-daily">
        {rows(daily)}
      </div>
      {weekly.length > 0 ? (
        <>
          <h3 className="checklist-group" data-testid="group-weekly">
            <span>THIS WEEK</span>
            <span data-testid="weekly-count">
              {weekly.filter((h) => h.met).length} / {weekly.length} MET
            </span>
          </h3>
          <div className="checklist" data-testid="rows-weekly">
            {rows(weekly)}
          </div>
        </>
      ) : null}
    </section>
  );
}

function Row({ habit: h, busy, onToggle, onMinus, onPlay }: { habit: HabitToday } & Omit<ChecklistProps, 'habits'>) {
  const look = lookOf(h.id);
  const state = rowState(h);
  const activity = activityOf(h);
  const effectName = EFFECTS[h.effect]?.name ?? null;
  const classes = ['habit-row', state.checked ? 'done' : '', state.optionalExtra ? 'extra' : ''].filter(Boolean).join(' ');
  return (
    // The whole row is the switch's label, so a tap anywhere on it toggles the
    // real switch. A tap on the minus or Play button does not: a label ignores
    // clicks on interactive content inside it.
    <label
      className={classes}
      style={{ '--hc': css(look.colour) } as CSSProperties}
      data-testid={`row-${h.id}`}
      data-tonight={h.tonight}
      data-week={h.week}
    >
      <span className="habit-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24">{ICONS[look.icon]}</svg>
      </span>
      <span className="habit-text">
        <span className="habit-name">{h.name}</span>
        <span className="habit-hint" data-testid={`hint-${h.id}`}>
          {rowHint(h, effectName, activity?.name ?? null)}
        </span>
        {state.pips ? (
          <span className="habit-pips">
            {state.pips.map((p, i) => (
              <i key={i} className={`pip ${p}`} />
            ))}
            {state.badge ? (
              <span className="habit-badge" data-testid={`badge-${h.id}`}>
                {state.badge}
              </span>
            ) : null}
          </span>
        ) : null}
      </span>
      {state.minus ? (
        <button
          type="button"
          className="habit-minus"
          aria-label={`Take back tonight’s last ${h.name} tick`}
          disabled={busy}
          onClick={() => onMinus(h)}
          data-testid={`minus-${h.id}`}
        >
          −
        </button>
      ) : null}
      {h.unlocked && activity ? (
        <button
          type="button"
          className="habit-play"
          aria-label={`Play ${activity.name}`}
          disabled={busy}
          onClick={() => onPlay(h)}
          data-testid={`play-${h.id}`}
        >
          PLAY
        </button>
      ) : null}
      <Switch
        checked={state.checked}
        disabled={busy}
        label={h.name}
        onChange={() => onToggle(h)}
        testId={`switch-${h.id}`}
      />
    </label>
  );
}
