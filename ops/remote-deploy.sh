#!/usr/bin/env bash
# The VPS half of scripts/deploy.sh. deploy.sh streams this file over ssh and
# runs it as the admin user, after pushing the commit to ~/habit-tracker.git:
#   ssh <admin>@habit-vps bash -s -- <commit> < ops/remote-deploy.sh
#
# It builds the commit into its own folder under /srv/habit/releases, backs up
# the database, applies new migrations, points /srv/habit/current at the new
# folder, restarts the service and waits for /api/health to answer.
set -euo pipefail

repo="$HOME/habit-tracker.git"
base=/srv/habit
db="$base/data/habit.db"
keep_releases=5

as_habit() { sudo -n -u habit -H "$@"; }
step() { printf '\n== %s\n' "$*"; }
fail() { echo "deploy: $*" >&2; exit 1; }

main() {
  local commit=${1:-}
  [[ $commit =~ ^[0-9a-f]{40}$ ]] || fail "give the full commit id to deploy"
  local release="$base/releases/$commit"

  step "Build $commit"
  # A folder left by an earlier attempt at this commit may be half built.
  as_habit rm -rf "$release"
  as_habit mkdir -p "$release"
  git --git-dir="$repo" archive "$commit" | as_habit tar -x -C "$release"
  (cd "$release" && as_habit npm ci --no-audit --no-fund && as_habit npm run build --if-present)

  step "Back up the database"
  as_habit bash "$release/ops/backup.sh" predeploy

  step "Apply migrations"
  # The running server keeps serving meanwhile. Each migration runs in its own
  # transaction, so one that fails leaves the database as it was and stops here.
  # openDatabase is the server's own start-up code: it applies every migration
  # the database has not had yet. The single quotes keep bash out of the JavaScript.
  # shellcheck disable=SC2016
  as_habit node --input-type=module -e '
    const [dbModule, path] = process.argv.slice(1);
    const { openDatabase } = await import(dbModule);
    const version = (db) => Number(db.prepare("SELECT MAX(version) AS v FROM schema_migrations").get().v ?? 0);
    const { existsSync } = await import("node:fs");
    const { DatabaseSync } = await import("node:sqlite");
    let before = 0;
    if (existsSync(path)) {
      const old = new DatabaseSync(path, { readOnly: true });
      try { before = version(old); } catch { before = 0; } finally { old.close(); }
    }
    const db = openDatabase(path);
    console.log(`schema version ${before} -> ${version(db)}`);
    db.close();
  ' "$release/server/src/db.ts" "$db"

  step "Switch to the new release and restart"
  local previous
  previous=$(readlink "$base/current" || true)
  # Make the new link beside the old one, then rename it over the old one:
  # a rename is a single step, so the link is never missing.
  as_habit ln -sfn "$release" "$base/current.new"
  as_habit mv -Tf "$base/current.new" "$base/current"
  sudo -n /usr/bin/systemctl restart habit-tracker.service

  step "Health check on the VPS"
  local health="" i
  for i in $(seq 1 20); do
    if health=$(curl -fsS --max-time 2 http://127.0.0.1:8787/api/health 2>/dev/null); then
      break
    fi
    health=""
    sleep 1
  done
  if [[ -z $health ]]; then
    journalctl -u habit-tracker.service -n 30 --no-pager 2>/dev/null || true
    echo "deploy: the server did not answer /api/health within 20 seconds." >&2
    [[ -n $previous ]] && echo "deploy: the release before this one is $previous" >&2
    exit 1
  fi
  echo "health: $health (after $i s)"

  step "Tidy old releases"
  # Keep the newest few so an earlier commit can be redeployed without rebuilding.
  local old
  while IFS= read -r old; do
    [[ $old == "$release" || $old == "$previous" ]] && continue
    as_habit rm -rf "$old"
    echo "removed $old"
  done < <(find "$base/releases" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %p\n' \
    | sort -rn | cut -d' ' -f2- | tail -n +"$((keep_releases + 1))")
}

# Called on the last line so bash has read this whole file from ssh before
# anything runs; a command that reads its input then cannot eat the script.
main "$@" </dev/null
