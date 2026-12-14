-- Journaling leaves the checklist: it is not one of the habits this tracker is
-- for. The other habits, their order and targets, and every check-in stay as
-- they were.
--
-- checkins.habit_id references habits, so a database that already holds a
-- journal tick keeps the habit row, archived, and the tick keeps a habit to
-- point at. A database without one loses the row outright. The server lists
-- only habits with no archived_at, so either way journaling appears nowhere.

UPDATE habits SET archived_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE id = 'journal' AND archived_at IS NULL;

DELETE FROM habits
WHERE id = 'journal'
  AND NOT EXISTS (SELECT 1 FROM checkins WHERE habit_id = 'journal');
