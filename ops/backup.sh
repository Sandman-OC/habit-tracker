#!/usr/bin/env bash
# Copies the habit database to /srv/habit/backups and deletes copies older
# than 14 days. Installed as /usr/local/bin/habit-backup by ops/install.sh;
# runs as the habit user, nightly from habit-backup.timer and before every deploy.
#
# Usage: habit-backup [reason]    reason: lowercase letters, digits and dashes
# Prints "backup: <file>" for the copy it made.
set -euo pipefail

reason=${1:-manual}
db=${HABIT_DB_PATH:-/srv/habit/data/habit.db}
dir=${HABIT_BACKUP_DIR:-/srv/habit/backups}
keep_days=${HABIT_BACKUP_KEEP_DAYS:-14}

if [[ ! $reason =~ ^[a-z0-9-]+$ ]]; then
  echo "habit-backup: reason must be lowercase letters, digits and dashes, not '$reason'" >&2
  exit 2
fi

if [[ ! -f $db ]]; then
  echo "habit-backup: no database at $db yet, nothing to back up"
  exit 0
fi

# Backups are readable by the habit group (the admin user is in it, so
# deploy.sh can copy them to the PC) and by nobody else.
umask 027
stamp=$(date -u +%Y%m%dT%H%M%SZ)
dest="$dir/habit-$stamp-$reason.db"

# .backup asks SQLite itself for the copy, so a check-in being written at the
# same moment cannot leave a half-written file, which a plain cp could.
sqlite3 "$db" ".backup '$dest'"

result=$(sqlite3 "$dest" 'PRAGMA integrity_check;')
if [[ $result != ok ]]; then
  echo "habit-backup: the copy failed SQLite's integrity check: $result" >&2
  rm -f "$dest"
  exit 1
fi

# -mtime +13 matches files at least 14 whole days old.
find "$dir" -maxdepth 1 -type f -name 'habit-*.db' -mtime +"$((keep_days - 1))" -print -delete \
  | sed 's/^/habit-backup: deleted old /'

echo "backup: $dest"
