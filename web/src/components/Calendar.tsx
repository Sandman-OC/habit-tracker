import { addDays } from '@habit/shared';

const WEEKS = 26;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Monday 0 ... Sunday 6, for a YYYY-MM-DD night. */
function weekday(day: string): number {
  return (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
}

interface CalendarProps {
  tonight: string;
  nights: ReadonlySet<string>;
  doneTonight: boolean;
}

/** The last 26 weeks as columns, Monday at the top; tonight sits in the last column. */
export function Calendar({ tonight, nights, doneTonight }: CalendarProps) {
  const firstMonday = addDays(tonight, -weekday(tonight) - 7 * (WEEKS - 1));
  const cells = [];
  const months: { col: number; label: string }[] = [];
  for (let w = 0; w < WEEKS; w++) {
    const monday = addDays(firstMonday, w * 7);
    const month = Number(monday.slice(5, 7)) - 1;
    const prevMonth = w === 0 ? -1 : Number(addDays(monday, -7).slice(5, 7)) - 1;
    // A label needs three columns. The first column's month is named only when
    // it runs three more weeks, and no label starts in the last two columns.
    const room = w === 0 ? Number(addDays(monday, 21).slice(5, 7)) - 1 === month : w - (months.at(-1)?.col ?? -3) >= 3 && w <= WEEKS - 3;
    if (month !== prevMonth && room) months.push({ col: w, label: MONTHS[month]! });
    for (let d = 0; d < 7; d++) {
      const day = addDays(monday, d);
      const isTonight = day === tonight;
      const cls = [
        'cell',
        nights.has(day) ? 'lit' : '',
        isTonight ? 'tonight' : '',
        isTonight && !doneTonight ? 'open' : '',
        day > tonight ? 'future' : '',
      ]
        .filter(Boolean)
        .join(' ');
      cells.push(<span key={day} className={cls} title={day} data-night={day} />);
    }
  }
  return (
    <section className="card calendar-card" aria-label="Last 26 weeks">
      <h2>LAST 26 WEEKS</h2>
      <div className="months">
        {months.map((m) => (
          <span key={m.col} style={{ gridColumn: `${m.col + 1} / span 3`, gridRow: 1 }}>
            {m.label}
          </span>
        ))}
      </div>
      <div className="calendar" data-testid="calendar">
        {cells}
      </div>
    </section>
  );
}
