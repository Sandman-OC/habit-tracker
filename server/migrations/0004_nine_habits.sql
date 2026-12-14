-- The checklist becomes the nine habits the tracker is for, beside the evening
-- check-in and job applications: seven new habits, water and gym under their
-- new names, and daily stretches off the list. No checkins row changes, so the
-- streak, best and every tick stay as they were.
--
-- Rows are ordered daily first, then weekly, each in the order the habits were
-- asked for; the dashboard groups them by period in this order.

INSERT INTO habits (id, name, effect, minigame, target_count, period, per_night, sort_order, created_at)
VALUES
  ('diet',      'Eat within diet',           'clean-plate',   'craving-cutter', 1, 'day',  1, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('walk',      '30 minutes walking',        'stride-dash',   'couch-escape',   1, 'day',  1, 3, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('softdev',   'Softdev practice (1 hour)', 'let-him-cook',  'bug-fry',        1, 'day',  1, 4, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('sleep',     'Slept 7.5 hours',           'full-recharge', 'lights-out',     1, 'day',  1, 5, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('food-prep', 'Food prep',                 'knife-rush',    'prep-rhythm',    2, 'week', 1, 6, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('friends',   'Friends hang out',          'squad-up',      'tag-team',       1, 'week', 1, 8, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('clean',     'Clean spaces',              'sparkle-sweep', 'scrub-down',     1, 'week', 1, 9, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

-- Water stays one done-or-not tick a night and gym 2 a week, one a night: they
-- take new names and places, not new targets. Job applications keeps 5 a week
-- with no nightly limit and moves to the end.
UPDATE habits SET name = 'Drink water (2L)', sort_order = 2 WHERE id = 'water';
UPDATE habits SET name = 'Gym', sort_order = 7 WHERE id = 'gym';
UPDATE habits SET sort_order = 10 WHERE id = 'job-applications';

-- Stretches leaves as journaling did in 0003: checkins.habit_id references
-- habits, so a database holding a stretches tick keeps the row, archived, and
-- one without loses it. The server lists only habits with no archived_at.
UPDATE habits SET archived_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE id = 'stretches' AND archived_at IS NULL;

DELETE FROM habits
WHERE id = 'stretches'
  AND NOT EXISTS (SELECT 1 FROM checkins WHERE habit_id = 'stretches');
