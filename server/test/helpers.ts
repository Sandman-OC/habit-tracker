import { openDatabase } from '../src/db.ts';
import { createHabitService, type Source } from '../src/service.ts';
import { createApp } from '../src/app.ts';

/**
 * A fresh in-memory database run through the real migrations, with a clock the
 * test moves by hand. Instants are written in UTC with their Sydney local time
 * beside them, so each test reads as the evening it describes.
 */
export function setup(startUtc: string, allowedSources?: Source[]) {
  let current = new Date(startUtc);
  const db = openDatabase(':memory:');
  const service = createHabitService({ db, now: () => current, allowedSources });
  const app = createApp(service, db);
  return {
    db,
    service,
    app,
    at(utc: string) {
      current = new Date(utc);
    },
    rowCount(): number {
      return Number(db.prepare('SELECT COUNT(*) AS n FROM checkins').get()!.n);
    },
  };
}
