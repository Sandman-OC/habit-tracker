#!/usr/bin/env bash
# Deploys the commit you have checked out to the VPS. Run it from Git Bash on
# the PC, anywhere inside the repository:
#
#   scripts/deploy.sh            test, push, build, back up, migrate, restart, check
#   scripts/deploy.sh --install  install the service, backup timer, deploy
#                                permissions and tailscale serve on the VPS (asks
#                                for the admin user's sudo password). Run it once
#                                at setup, and again after changing ops/*.service,
#                                ops/*.timer or ops/install.sh: a deploy does not
#                                update them.
#
# Settings, all optional:
#   HABIT_VPS          ssh login for the VPS         (default ops@habit-vps)
#   HABIT_URL          the app's address on the tailnet; found from the VPS if unset
#   HABIT_BACKUP_DIR   where the PC keeps database copies (default ~/habit-backups)
#   HABIT_SSH_CONFIG   an ssh config file to use instead of ~/.ssh/config
set -euo pipefail

vps=${HABIT_VPS:-ops@habit-vps}
backup_dir=${HABIT_BACKUP_DIR:-$HOME/habit-backups}
ssh_opts=()
if [[ -n ${HABIT_SSH_CONFIG:-} ]]; then
  ssh_opts=(-F "$HABIT_SSH_CONFIG")
  export GIT_SSH_COMMAND="ssh -F '$HABIT_SSH_CONFIG'"
fi

step() { printf '\n== %s\n' "$*"; }
fail() { echo "deploy: $*" >&2; exit 1; }
# The command is built here and run by the VPS's shell.
# shellcheck disable=SC2029
on_vps() { ssh "${ssh_opts[@]}" "$vps" "$@"; }

cd "$(git rev-parse --show-toplevel)"

install() {
  step "Copy the ops folder to $vps"
  local tmp=/tmp/habit-install
  on_vps "rm -rf $tmp && mkdir -p $tmp"
  scp "${ssh_opts[@]}" -q ops/habit-tracker.service ops/habit-backup.service ops/habit-backup.timer \
    ops/install.sh "$vps:$tmp/"
  step "Install (type the admin user's password when sudo asks)"
  # -t gives sudo a terminal to ask for the password on.
  ssh "${ssh_opts[@]}" -t "$vps" "sudo bash $tmp/install.sh; status=\$?; rm -rf $tmp; exit \$status"
}

deploy() {
  local started commit subject log
  started=$(date +%s)

  step "Check the working copy"
  if [[ -n $(git status --porcelain --untracked-files=no) ]]; then
    fail "you have uncommitted changes; commit them first so the VPS runs exactly a commit"
  fi
  commit=$(git rev-parse HEAD)
  subject=$(git log -1 --format=%s)
  echo "deploying ${commit:0:7} $subject"

  # Each check stops the deploy before anything reaches the VPS.
  step "Type check"
  npm run typecheck
  step "Lint"
  npm run lint --if-present
  step "Tests"
  npm test

  step "Push to $vps"
  # The VPS copy only mirrors what is deployed, so --force lets an older commit
  # be deployed again to go back.
  git push --force "$vps:habit-tracker.git" "HEAD:refs/heads/main"

  step "Build, back up, migrate and restart on the VPS"
  log=$(mktemp)
  if ! on_vps bash -s -- "$commit" <ops/remote-deploy.sh | tee "$log"; then
    rm -f "$log"
    echo >&2
    echo "deploy: FAILED on the VPS; the output above says where." >&2
    echo "deploy: to go back, check out the last good commit and run scripts/deploy.sh again." >&2
    exit 1
  fi
  local backup
  backup=$(sed -n 's/^backup: //p' "$log" | tail -n 1)
  rm -f "$log"

  if [[ -n $backup ]]; then
    step "Copy the backup to the PC"
    mkdir -p "$backup_dir"
    scp "${ssh_opts[@]}" -q "$vps:$backup" "$backup_dir/"
    echo "saved $backup_dir/$(basename "$backup")"
  fi

  step "Health check over the tailnet"
  local url=${HABIT_URL:-}
  if [[ -z $url ]]; then
    # The VPS knows its own tailnet name, such as habit-vps.tail1234.ts.net.
    url=https://$(on_vps tailscale status --json | node -e '
      let s = ""; process.stdin.on("data", (c) => (s += c)).on("end", () => {
        console.log(JSON.parse(s).Self.DNSName.replace(/\.$/, ""));
      });')
  fi
  local health
  if ! health=$(curl -fsS --max-time 15 "$url/api/health"); then
    fail "the VPS answers locally but $url/api/health did not answer from this PC; is Tailscale on here?"
  fi
  [[ $health == *'"ok":true'* ]] || fail "$url/api/health answered without ok: $health"
  echo "$health"

  printf '\nDeployed %s "%s" to %s in %ss.\n' "${commit:0:7}" "$subject" "$url" "$(($(date +%s) - started))"
}

case ${1:-} in
  "") deploy ;;
  --install) install ;;
  -h | --help) awk 'NR > 1 && !/^#/ { exit } NR > 1 { sub(/^# ?/, ""); print }' "$0" ;;
  *) fail "unknown option '$1'; try --help" ;;
esac
