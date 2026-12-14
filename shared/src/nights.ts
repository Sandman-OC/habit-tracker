/**
 * A "night" is the app's day. It runs from 4:00 AM to 3:59 AM local time, so
 * a check-in at 1 AM still counts for the evening before. Nights are written
 * as calendar dates, YYYY-MM-DD, named after the evening they start on.
 */
export const TIME_ZONE = 'Australia/Sydney';
export const NIGHT_STARTS_AT_HOUR = 4;

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let f = partsFormatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    });
    partsFormatters.set(timeZone, f);
  }
  return f;
}

/**
 * The night an instant belongs to.
 *
 * It reads the local wall clock and steps back a date when the hour is before
 * 4. Subtracting four hours from the instant instead would be wrong on the
 * two daylight-saving Sundays, when the local night is 23 or 25 hours long.
 */
export function nightOf(instant: Date, timeZone = TIME_ZONE, startHour = NIGHT_STARTS_AT_HOUR): string {
  const parts = formatterFor(timeZone).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  const date = `${String(get('year')).padStart(4, '0')}-${String(get('month')).padStart(2, '0')}-${String(get('day')).padStart(2, '0')}`;
  return get('hour') < startHour ? addDays(date, -1) : date;
}

/** Calendar arithmetic on YYYY-MM-DD strings, free of time zones. */
export function addDays(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

/**
 * The week a night belongs to, named by its Monday. A week starts with
 * Monday's night, so at 4:00 AM Monday Sydney time; Monday 3:59 AM still
 * belongs to Sunday's night and the week before. Migration 0002 computes the
 * same rule in SQL for the rows it copies.
 */
export function weekOf(night: string): string {
  const [y, m, d] = night.split('-').map(Number) as [number, number, number];
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 is Sunday
  return addDays(night, -((weekday + 6) % 7));
}
