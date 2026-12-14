import type { startHabitServer } from './habit-server.ts';

type HabitServer = Awaited<ReturnType<typeof startHabitServer>>;

/** 10 PM Monday 14 December 2026 in Sydney summer time (UTC+11): the fortnight's last night. */
export const FORTNIGHT_NOW = '2026-12-14T11:00:00.000Z';

/** The fortnight's nights, 1 to 14 December 2026, as night numbers in that month. */
const ALL = Array.from({ length: 14 }, (_, i) => i + 1);

/**
 * Which nights of 1 to 14 December each habit was ticked, and at what local
 * time. The evening check-in comes from the server fixture's 14-night streak
 * (chat, 9 PM, tonight by tap). Job applications has no nightly limit, so a
 * night listed twice holds two ticks.
 */
export const FORTNIGHT: Record<string, { nights: number[]; hour: number }> = {
  water: { nights: ALL.filter((d) => d !== 3 && d !== 9), hour: 19 },
  walk: { nights: [2, 5, 8, 10, 12, 13, 14], hour: 18 },
  diet: { nights: [1, 2, 4, 7, 8, 11], hour: 20 },
  softdev: { nights: [3, 4, 6, 7, 9, 10, 11, 13, 14], hour: 22 },
  // Slept 7.5 hours is ticked on waking, 8 AM, which already belongs to that day's night.
  sleep: { nights: [5, 12], hour: 8 },
  gym: { nights: [2, 4, 10, 14], hour: 17 },
  'job-applications': { nights: [1, 1, 8, 8, 8, 11, 11], hour: 14 },
  'food-prep': { nights: [6, 13], hour: 13 },
  friends: { nights: [5], hour: 23 },
};

/** The UTC instant of a December 2026 night's local hour in Sydney summer time. */
function sydney(night: number, hour: number, minute: number): string {
  return new Date(Date.UTC(2026, 11, night, hour - 11, minute)).toISOString();
}

/**
 * Fills the server with the fortnight above, oldest tick first, through the
 * real check-in route's service, then marks every reward seen so no sealed
 * reward covers the dashboard. Leaves the clock at FORTNIGHT_NOW.
 */
export function seedFortnight(server: HabitServer) {
  const ticks: { at: string; habit: string }[] = [];
  for (const [habit, { nights, hour }] of Object.entries(FORTNIGHT)) {
    nights.forEach((night, i) => ticks.push({ habit, at: sydney(night, hour, i % 60) }));
  }
  ticks.sort((a, b) => a.at.localeCompare(b.at));
  for (const t of ticks) {
    server.setNow(t.at);
    server.service.checkIn('tap', t.habit);
  }
  server.setNow(FORTNIGHT_NOW);
  for (const c of server.service.today().celebrations) server.service.markSeen(c.id);
}
