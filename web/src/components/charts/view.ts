import type { DataHabit } from '../../api.ts';
import type { ChartFilter, Tick } from '../../charts.ts';
import { lookOf } from '../../habits.ts';
import { css } from '../../theme.ts';

/** What every view of the Charts tab draws from. */
export interface ViewProps {
  /** The habits the filter keeps, in the checklist's order. */
  habits: DataHabit[];
  /** Every tick, oldest first, before any filter. */
  all: Tick[];
  /** The ticks the filter keeps, oldest first. */
  ticks: Tick[];
  filter: ChartFilter;
  tonight: string;
}

/** A habit keeps its checklist colour in every view, whatever else the filter hides. */
export const habitColour = (id: string) => css(lookOf(id).colour);

const dayFormat = new Intl.DateTimeFormat('en-AU', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });

/** A night's date as Mon 14 Dec. */
export const nightLabel = (night: string) => dayFormat.format(new Date(`${night}T00:00:00Z`)).replace(',', '');

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
