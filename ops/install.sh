#!/usr/bin/env bash
# One-time (and safe to repeat) install of the habit tracker's service, nightly
# backup timer, deploy permissions and tailscale serve on the VPS.
# Run from the PC with: scripts/deploy.sh --install
# which copies the ops folder to the VPS and runs this with sudo as the admin user.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
admin=${SUDO_USER:-}

fail() { echo "install: $*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || fail "run me with sudo"
[[ -n $admin && $admin != root ]] || fail "run me with sudo from the admin user, not as root"
id habit >/dev/null 2>&1 || fail "the habit user is missing; do stage 8 of docs/vps-setup.md first"
for d in /srv/habit /srv/habit/releases /srv/habit/data /srv/habit/backups; do
  [[ -d $d ]] || fail "$d is missing; do stage 8 of docs/vps-setup.md first"
done
command -v node >/dev/null || fail "node is missing; do stage 7 of docs/vps-setup.md first"
command -v sqlite3 >/dev/null || fail "sqlite3 is missing; do stage 7 of docs/vps-setup.md first"

echo "== Deploy permissions for $admin"
# The admin user is in the habit group so it can read backups to copy them to the
# PC, and in systemd-journal so it can read the server's log without sudo.
usermod -aG habit,systemd-journal "$admin"
# Lets deploy.sh run commands as habit and restart the service without a password,
# and nothing else as root. visudo checks the file before it goes live, because a
# broken sudoers file would stop sudo working at all.
sudoers=$(mktemp)
cat >"$sudoers" <<EOF
$admin ALL=(habit) NOPASSWD: ALL
$admin ALL=(root) NOPASSWD: /usr/bin/systemctl restart habit-tracker.service
EOF
visudo -cf "$sudoers" >/dev/null || { rm -f "$sudoers"; fail "the sudoers rule did not pass visudo"; }
install -m 440 "$sudoers" /etc/sudoers.d/habit-deploy
rm -f "$sudoers"

echo "== systemd units"
install -m 644 "$here/habit-tracker.service" "$here/habit-backup.service" "$here/habit-backup.timer" /etc/systemd/system/
systemctl daemon-reload
systemctl enable habit-tracker.service
systemctl enable --now habit-backup.timer
# Before the first deploy there is no release to run yet; deploy.sh starts it.
if [[ -e /srv/habit/current ]]; then
  systemctl restart habit-tracker.service
fi

echo "== tailscale serve"
if tailscale status >/dev/null 2>&1; then
  # Sends https://<this machine>.<tailnet>.ts.net to the server on 127.0.0.1:8787.
  # --bg keeps it after this command ends and after a reboot.
  tailscale serve --bg 8787
  tailscale serve status
else
  echo "install: Tailscale is not connected; do stage 5 of docs/vps-setup.md, then run --install again" >&2
fi

echo
echo "Installed. Status:"
systemctl --no-pager --lines=0 status habit-tracker.service || true
systemctl --no-pager list-timers habit-backup.timer
