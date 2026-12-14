-- The checklist: five more habits beside the evening check-in, weekly quotas
-- for gym and job applications, and one checkins row per tick instead of one
-- per night. The streak and tiers still count only the evening check-in.

-- How many ticks a habit may record in one night; NULL means no limit.
ALTER TABLE habits ADD COLUMN per_night INTEGER CHECK (per_night IS NULL OR per_night >= 1);

UPDATE habits SET per_night = 1 WHERE id = 'check-in';

INSERT INTO habits (id, name, effect, minigame, target_count, period, per_night, sort_order, created_at)
VALUES
  ('water',            'Drink water',      'tidal-burst',   'tidal-cannon',    1, 'day',  1,    1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('stretches',        'Daily stretches',  'elastic-snap',  'tear-the-knot',   1, 'day',  1,    2, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('journal',          'Journaling',       'ink-slash',     'ink-edge',        1, 'day',  1,    3, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('gym',              'Gym workout',      'iron-drop',     'iron-slam',       2, 'week', 1,    4, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('job-applications', 'Job applications', 'resume-strike', 'resume-shuriken', 5, 'week', NULL, 5, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

-- SQLite cannot change a table's UNIQUE rule in place, so checkins is rebuilt
-- under a new name, filled, and renamed. No table references checkins, so
-- dropping the old one is safe with foreign keys on.
CREATE TABLE checkins_v2 (
  id            INTEGER PRIMARY KEY,
  habit_id      TEXT NOT NULL REFERENCES habits (id),
  day           TEXT NOT NULL,                   -- the night, YYYY-MM-DD in Sydney, starting 4 AM
  seq           INTEGER NOT NULL CHECK (seq >= 1),           -- 1 for the night's first tick of this habit, 2 for the next
  week          TEXT NOT NULL,                   -- the Monday of the night's week; a week starts Monday 4 AM Sydney
  week_seq      INTEGER NOT NULL CHECK (week_seq >= 1),      -- the same count across the week
  target_count  INTEGER NOT NULL CHECK (target_count >= 1),  -- the habit's target when this tick was made
  period        TEXT NOT NULL CHECK (period IN ('day', 'week')),
  extra         INTEGER NOT NULL DEFAULT 0 CHECK (extra IN (0, 1)), -- 1 once past the quota: week_seq for weekly, seq for daily
  checked_at    TEXT NOT NULL,                   -- UTC, ISO 8601
  source        TEXT NOT NULL CHECK (source IN ('chat', 'tap')),
  celebrated_at TEXT,                            -- UTC; null until the dashboard has played its reward
  UNIQUE (habit_id, day, seq),
  UNIQUE (habit_id, week, week_seq)
) STRICT;

-- Every row so far is the evening check-in, at most one a night, so each is
-- its night's first tick and its week's count follows the nights in order.
-- strftime('%w') is 0 for Sunday, so this steps back to the Monday on or
-- before the night, as weekOf in shared/src/nights.ts does.
INSERT INTO checkins_v2 (id, habit_id, day, seq, week, week_seq, target_count, period, extra, checked_at, source, celebrated_at)
WITH dated AS (
  SELECT c.*, date(c.day, '-' || ((CAST(strftime('%w', c.day) AS INTEGER) + 6) % 7) || ' days') AS week
  FROM checkins c
)
SELECT d.id, d.habit_id, d.day, 1, d.week,
       ROW_NUMBER() OVER (PARTITION BY d.habit_id, d.week ORDER BY d.day, d.id),
       h.target_count, h.period, 0, d.checked_at, d.source, d.celebrated_at
FROM dated d
JOIN habits h ON h.id = d.habit_id;

DROP TABLE checkins;
ALTER TABLE checkins_v2 RENAME TO checkins;

CREATE INDEX checkins_by_week ON checkins (habit_id, week);
CREATE INDEX checkins_unseen ON checkins (celebrated_at) WHERE celebrated_at IS NULL;

-- One row per weekly habit per week that has a tick. target_count is the
-- target of the week's latest tick; met compares the week's ticks with it.
CREATE VIEW weekly_progress AS
SELECT c.habit_id,
       c.week,
       (SELECT l.target_count FROM checkins l
         WHERE l.habit_id = c.habit_id AND l.week = c.week
         ORDER BY l.week_seq DESC LIMIT 1) AS target_count,
       COUNT(*) AS done,
       COUNT(*) >= (SELECT l.target_count FROM checkins l
                     WHERE l.habit_id = c.habit_id AND l.week = c.week
                     ORDER BY l.week_seq DESC LIMIT 1) AS met,
       SUM(c.extra) AS extras
FROM checkins c
WHERE c.period = 'week'
GROUP BY c.habit_id, c.week;
