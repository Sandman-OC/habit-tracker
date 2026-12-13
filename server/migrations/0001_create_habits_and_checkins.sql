-- Loop 1: the habit list and one row per habit per night.

CREATE TABLE habits (
  id           TEXT PRIMARY KEY,                 -- stable slug, such as 'check-in'
  name         TEXT NOT NULL,
  effect       TEXT NOT NULL,                    -- which check-off animation the dashboard plays
  minigame     TEXT,                             -- the activity it unlocks, if any
  target_count INTEGER NOT NULL DEFAULT 1 CHECK (target_count >= 1),
  period       TEXT NOT NULL DEFAULT 'day' CHECK (period IN ('day', 'week')),
  sort_order   INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL,                    -- UTC, ISO 8601
  archived_at  TEXT
) STRICT;

CREATE TABLE checkins (
  id            INTEGER PRIMARY KEY,
  habit_id      TEXT NOT NULL REFERENCES habits (id),
  day           TEXT NOT NULL,                   -- the night, YYYY-MM-DD in Sydney, starting 4 AM
  checked_at    TEXT NOT NULL,                   -- UTC, ISO 8601
  source        TEXT NOT NULL CHECK (source IN ('chat', 'tap')),
  celebrated_at TEXT,                            -- UTC; null until the dashboard has played its reward
  UNIQUE (habit_id, day)
) STRICT;

INSERT INTO habits (id, name, effect, minigame, target_count, period, sort_order, created_at)
VALUES ('check-in', 'Evening check-in', 'seal-slam', 'strike-the-slacker', 1, 'day', 0,
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
