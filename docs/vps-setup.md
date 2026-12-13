# Setting up your VPS

This guide takes the server you rented (a DigitalOcean "droplet" in Sydney
running Ubuntu 24.04 LTS) from brand new to ready for the habit tracker. You type
every command yourself, so you see what owning a server takes. Each command has
one line saying what it does, and each stage ends with a check. Do not start a
stage until the previous stage's check passes.

It takes about an hour. Nothing here costs money beyond the droplet itself.

## What you need before you start

- **Tailscale** on your PC and iPhone, both signed in to your account, with
  MagicDNS and HTTPS certificates turned on in the Tailscale admin console
  (DNS page).
- **An SSH key** on your PC (the files `id_ed25519` and `id_ed25519.pub` in
  `C:\Users\<you>\.ssh`), whose public half you gave DigitalOcean when you
  created the droplet.
- **The droplet's public IP address**, such as `170.64.1.2`, shown on its page
  in the DigitalOcean control panel. Below it is written `YOUR_IP`: type your
  own address wherever you see that.
- **Git Bash** on your PC. Every PC command below is typed into Git Bash.

## How to read this guide

- `PC $` means type it into Git Bash on your PC.
- `VPS #` means type it on the VPS while logged in as root.
- `VPS $` means type it on the VPS while logged in as your admin user, `ops`.
- Don't type the `PC $` or `VPS $` part. Type the rest of the line.
- When a command shows a full-screen pink or purple question (for example
  "a new version of configuration file ... is available"), press Enter to
  keep the default answer.

Words you will meet:

| Word | Meaning |
| --- | --- |
| VPS / droplet | A computer in a Sydney data centre that you rent by the month |
| SSH | A secure remote terminal: what you type runs on the VPS |
| root | The all-powerful user on a Linux machine |
| sudo | "Run this one command as root"; it asks for your password |
| apt | Ubuntu's app store for the command line |
| systemd | Ubuntu's service manager: it starts programs at boot and restarts them when they crash |
| ufw | Ubuntu's simple firewall |
| tailnet | Your private Tailscale network: your PC, iPhone and VPS |

---

## Stage 1: Log in as root

The droplet starts with one user, root, which accepts your SSH key.

1. Open an SSH session to the VPS as root:

   ```sh
   PC $ ssh root@YOUR_IP
   ```

   The first time, SSH asks "Are you sure you want to continue connecting?"
   because it has never met this machine. Type `yes` and press Enter. SSH
   remembers the machine from now on and warns you if it ever changes.

2. Ask the VPS who you are:

   ```sh
   VPS # whoami
   ```

3. Ask which Ubuntu it runs:

   ```sh
   VPS # lsb_release -ds
   ```

**Check:** `whoami` prints `root` and `lsb_release` prints `Ubuntu 24.04` and
a point number, such as `Ubuntu 24.04.3 LTS`. This guide was rehearsed on
24.04, and on 26.04, where every command and check is the same apart from
sudo's password prompt. If it prints any other version, stop and tell the crew.

---

## Stage 2: Update everything and turn on automatic security updates

A new server's software is as old as its image. Update it before anything else,
then let Ubuntu install security fixes by itself every day.

1. Download the list of the newest package versions:

   ```sh
   VPS # apt update
   ```

2. Install every newer version (this can take a few minutes):

   ```sh
   VPS # apt full-upgrade -y
   ```

3. Make sure the automatic-updates tool is installed (it usually already is):

   ```sh
   VPS # apt install -y unattended-upgrades
   ```

4. Pre-answer "yes" to its "turn on automatic updates?" question:

   ```sh
   VPS # echo 'unattended-upgrades unattended-upgrades/enable_auto_updates boolean true' | debconf-set-selections
   ```

5. Apply that answer, which writes the setting that turns daily updates on:

   ```sh
   VPS # dpkg-reconfigure -f noninteractive unattended-upgrades
   ```

6. Let it restart the VPS at 5:00 AM when an update needs a restart (a kernel
   fix does), so fixes actually take effect. The app starts again by itself:

   ```sh
   VPS # printf 'Unattended-Upgrade::Automatic-Reboot "true";\nUnattended-Upgrade::Automatic-Reboot-Time "05:00";\n' > /etc/apt/apt.conf.d/52automatic-reboot
   ```

7. Set the clock to Sydney time, so logs and that 5:00 AM mean your time:

   ```sh
   VPS # timedatectl set-timezone Australia/Sydney
   ```

8. If the upgrade asked for a restart, restart now. This prints nothing and
   does nothing when no restart is needed:

   ```sh
   VPS # [ -f /var/run/reboot-required ] && reboot
   ```

   If it restarts, your SSH session ends. Wait a minute and log in again with
   `ssh root@YOUR_IP`.

**Check:** run these three commands.

```sh
VPS # cat /etc/apt/apt.conf.d/20auto-upgrades
VPS # systemctl is-enabled unattended-upgrades
VPS # timedatectl | grep 'Time zone'
```

The first prints two lines, both ending in `"1";`. The second prints
`enabled`. The third prints `Time zone: Australia/Sydney (AEDT, +1100)` (or AEST in winter).

---

## Stage 3: Make your admin user

Working as root all the time is risky: one typo can wreck the machine. You will
make an everyday user, `ops`, that logs in with the same SSH key and uses `sudo`
when it needs root's power.

1. Make the user. It asks for a password twice, then for a name and phone
   numbers, which you can skip with Enter:

   ```sh
   VPS # adduser ops
   ```

   Pick a long password and save it in your password manager. You will type it
   for `sudo`, and it is your way back in through DigitalOcean's Recovery
   Console if SSH ever stops working. SSH itself will not accept it.

2. Add `ops` to the `sudo` group, which may run commands as root:

   ```sh
   VPS # usermod -aG sudo ops
   ```

3. Copy root's SSH key setup into ops's home folder, owned by ops:

   ```sh
   VPS # rsync --archive --chown=ops:ops ~/.ssh /home/ops
   ```

**Check:** keep the root session open. Open a **second** Git Bash window and log
in as ops:

```sh
PC $ ssh ops@YOUR_IP
VPS $ sudo whoami
```

SSH logs you in without asking for a password (your key does it). `sudo` asks
for the ops password with `[sudo] password for ops:` and shows nothing as you
type, which is normal (on 26.04 it says `[sudo: authenticate] Password:` and
shows stars). Then it prints `root`. If either fails, fix it from the
root window before going on.

From now on, use the ops window. Close the root window with `exit`.

---

## Stage 4: Turn off password and root logins

Robots try passwords on every public server all day. After this stage the VPS
only accepts your key, and never for root.

1. Write a small SSH settings file:

   ```sh
   VPS $ printf 'PermitRootLogin no\nPasswordAuthentication no\nKbdInteractiveAuthentication no\n' | sudo tee /etc/ssh/sshd_config.d/00-habit-hardening.conf
   ```

   `tee` writes what `printf` gives it into the file, as root. The name starts
   with `00` on purpose: SSH reads the files in this folder in name order and
   keeps the first value it finds, and DigitalOcean's own file
   (`50-cloud-init.conf`) may switch passwords back on.

2. Ask SSH to test its settings; it prints nothing when they are fine:

   ```sh
   VPS $ sudo sshd -t
   ```

3. Restart SSH so it uses them. Your open session stays connected:

   ```sh
   VPS $ sudo systemctl restart ssh
   ```

**Check:** first ask SSH which settings it is really using:

```sh
VPS $ sudo sshd -T | grep -Ei '^(permitrootlogin|passwordauthentication|kbdinteractiveauthentication) '
```

All three lines end in `no`. Then, keeping this window open, try the doors you
just closed from a second Git Bash window:

```sh
PC $ ssh root@YOUR_IP
PC $ ssh -o PubkeyAuthentication=no ops@YOUR_IP
```

Both print `Permission denied (publickey).` And `ssh ops@YOUR_IP` still
logs you in. If it does not, undo the change from your open window with
`sudo rm /etc/ssh/sshd_config.d/00-habit-hardening.conf` and
`sudo systemctl restart ssh`, then ask the crew.

---

## Stage 5: Join the VPS to your tailnet

Tailscale puts the VPS on the same private network as your PC and iPhone. After
this stage you reach it by the name `habit-vps` instead of its public address.

1. Download and run Tailscale's installer, which adds its package source and
   installs it:

   ```sh
   VPS $ curl -fsSL https://tailscale.com/install.sh | sh
   ```

2. Connect, naming this machine `habit-vps` on your tailnet:

   ```sh
   VPS $ sudo tailscale up --hostname=habit-vps
   ```

   It prints a link starting `https://login.tailscale.com/a/`. Open that link
   in a browser on your PC, sign in with the same account as your PC and
   iPhone, and press **Connect**. The command then finishes.

3. Turn off key expiry for the VPS. Tailscale makes each machine sign in again
   every 180 days, and a server has nobody to do that, so the app would vanish
   from your tailnet one day. On your PC, open
   <https://login.tailscale.com/admin/machines>, find **habit-vps**, open its
   **...** menu and choose **Disable key expiry**.

**Check:** on the VPS, list your tailnet:

```sh
VPS $ tailscale status
```

It lists `habit-vps`, your PC and your iPhone. In the admin console,
habit-vps shows **Expiry disabled**. Then, from a second Git Bash window, log in
**over Tailscale**:

```sh
PC $ ssh ops@habit-vps
```

SSH asks about the new name once (type `yes`) and logs you in. This must work
before stage 6, because stage 6 closes the public door.

---

## Stage 6: Close the public internet out with a firewall

From now on the VPS should answer nothing from the internet and everything from
your tailnet. Only do this stage in the session you opened with
`ssh ops@habit-vps` in stage 5.

1. Refuse every incoming connection unless a rule allows it:

   ```sh
   VPS $ sudo ufw default deny incoming
   ```

2. Allow every outgoing connection, so updates and Tailscale still work:

   ```sh
   VPS $ sudo ufw default allow outgoing
   ```

3. Allow everything that arrives through Tailscale's network card, `tailscale0`:

   ```sh
   VPS $ sudo ufw allow in on tailscale0
   ```

4. Switch the firewall on. It warns that this may disrupt SSH; type `y`:

   ```sh
   VPS $ sudo ufw enable
   ```

**Check:**

```sh
VPS $ sudo ufw status verbose
```

It says `Status: active`, `Default: deny (incoming), allow (outgoing)` and
lists `Anywhere on tailscale0  ALLOW IN  Anywhere`. Then, from a second Git Bash
window:

```sh
PC $ ssh -o ConnectTimeout=10 ops@YOUR_IP
PC $ ssh ops@habit-vps
```

The first gives up after 10 seconds with a `timed out` message: the public door is shut. The
second logs you in.

**The way back in if you are ever locked out.** DigitalOcean's **Recovery
Console** is a screen and keyboard plugged into the VPS, so the firewall and
SSH do not affect it. In the DigitalOcean control panel open the droplet, go to
its **Settings** tab, find **Recovery console** and press **Launch Console**.
Click the black screen, press Enter, and log in as `ops` with its password.
`sudo ufw disable` then switches the firewall off until you fix things.
(DigitalOcean's other console, the **Web Console**, connects over SSH from the
internet, so the firewall now blocks it. That is expected.)

---

## Stage 7: Install Node.js, git and SQLite

The habit server is a Node.js program and needs Node.js 24 LTS, the same
version as your PC. The database is SQLite, a single file, so there is no
database server to install; the `sqlite3` tool is for backups and for looking
inside it.

1. Download NodeSource's setup script, which adds the Node.js 24 package
   source to apt:

   ```sh
   VPS $ curl -fsSL https://deb.nodesource.com/setup_24.x -o /tmp/nodesource_setup.sh
   ```

2. Run it as root:

   ```sh
   VPS $ sudo bash /tmp/nodesource_setup.sh
   ```

3. Install Node.js (which includes npm), git and the SQLite tool:

   ```sh
   VPS $ sudo apt install -y nodejs git sqlite3
   ```

**Check:**

```sh
VPS $ node --version
VPS $ git --version
VPS $ sqlite3 --version
```

Node prints `v24.` and more numbers. The other two print any version.

---

## Stage 8: Make the app's user and folders

The server will run as its own user, `habit`, which owns only the app's files.
If the app ever had a security hole, an attacker would get `habit`'s powers,
not yours.

1. Make the `habit` user and its group. `--system` means a service account,
   and `nologin` means nobody can log in as it:

   ```sh
   VPS $ sudo useradd --system --user-group --home-dir /srv/habit --shell /usr/sbin/nologin habit
   ```

2. Make the app's folder and its releases folder, owned by habit, readable by
   all:

   ```sh
   VPS $ sudo install -d -o habit -g habit -m 755 /srv/habit /srv/habit/releases
   ```

3. Make the database folder, which only habit can open:

   ```sh
   VPS $ sudo install -d -o habit -g habit -m 700 /srv/habit/data
   ```

4. Make the backups folder, which habit and its group can read:

   ```sh
   VPS $ sudo install -d -o habit -g habit -m 750 /srv/habit/backups
   ```

5. Put ops in the habit group, so it can read backups to copy them to your PC:

   ```sh
   VPS $ sudo usermod -aG habit ops
   ```

6. Make the empty git repository that your PC pushes code to. "Bare" means it
   keeps the history only, with no files checked out:

   ```sh
   VPS $ git init --bare --initial-branch=main ~/habit-tracker.git
   ```

7. Log out, so your next login picks up the new group:

   ```sh
   VPS $ exit
   ```

**Check:** log in again with `ssh ops@habit-vps`, then:

```sh
VPS $ id ops
VPS $ ls -la /srv/habit
VPS $ git --git-dir ~/habit-tracker.git rev-parse --is-bare-repository
```

`id` lists `habit` among ops's groups. `ls` shows `backups`, `data` and
`releases`, all owned by `habit habit`, with `data` as `drwx------` and
`backups` as `drwxr-x---`. git prints `true`.

---

## Stage 9: Install the service, nightly backup and HTTPS address

This last stage runs from your PC. One command copies the project's `ops`
folder to the VPS and runs `ops/install.sh` there as root. It:

- installs `ops/habit-tracker.service`, which tells systemd to run the server
  as `habit`, start it at boot and restart it if it crashes;
- installs `ops/habit-backup.timer`, which backs the database up every night at
  4:30 AM Sydney time into `/srv/habit/backups` and deletes copies older than
  14 days;
- lets ops run commands as `habit` and restart the service without a password,
  so the deploy script can run unattended, and nothing else as root;
- lets ops read the app's log without sudo;
- runs `tailscale serve`, so `https://habit-vps.<your tailnet>.ts.net` on your
  tailnet reaches the app. Only your tailnet can open that address.

1. In Git Bash, go to the habit tracker project folder on your PC (the folder
   with `package.json` in it), for example:

   ```sh
   PC $ cd ~/projects/habit-tracker
   ```

2. Run the installer. When sudo asks, type the ops password:

   ```sh
   PC $ scripts/deploy.sh --install
   ```

**Check:** the installer finishes with `Installed. Status:` and the service
shown as `enabled`, plus a timer line naming `habit-backup.timer` with its next
run at 4:30. Its `tailscale serve` lines show
`https://habit-vps.<your tailnet>.ts.net` with `proxy http://127.0.0.1:8787`.
The service stays stopped until the first deploy puts the app there.

Your VPS is set up. Tell the crew; they take it from here.

---

## After setup: deploying

The crew deploys with `scripts/deploy.sh`, and you can too, from Git Bash in the
project folder. It deploys the commit you have checked out:

| Step | Where | What happens |
| --- | --- | --- |
| Check | PC | Stops if you have uncommitted changes, then runs the type check, lint (once there is one) and tests. Any failure stops the deploy before the VPS is touched |
| Push | PC to VPS | `git push` sends the commit to `~/habit-tracker.git` |
| Build | VPS | Unpacks the commit into `/srv/habit/releases/<commit>` and runs `npm ci` and the build there |
| Back up | VPS | Copies the database to `/srv/habit/backups/habit-<time>-predeploy.db` |
| Migrate | VPS | Applies any new database migrations and prints the schema version before and after |
| Restart | VPS | Points `/srv/habit/current` at the new release and restarts the service |
| Health | VPS | Waits up to 20 seconds for `/api/health` to answer on the VPS |
| Copy backup | VPS to PC | Saves that backup in `~/habit-backups` on your PC, outside the project |
| Health over the tailnet | PC | Asks `https://habit-vps.<tailnet>.ts.net/api/health` from your PC |

It ends with `Deployed <commit> "<message>" to https://... in N s.` or with a
line starting `deploy:` that says what failed. It keeps the running release and the one before it.
To go back to an earlier version, check out that commit and run the script
again.

A deploy updates the app, not the VPS's own settings. After changing
`ops/habit-tracker.service`, `ops/habit-backup.service`,
`ops/habit-backup.timer` or `ops/install.sh`, run `scripts/deploy.sh --install`
again (it asks for the ops password) so the VPS picks the change up.

On your iPhone, with Tailscale on, open `https://habit-vps.<tailnet>.ts.net`.

## Looking after the server

| To... | Run |
| --- | --- |
| See whether the app is running | `systemctl status habit-tracker` |
| Read the app's last 50 log lines | `journalctl -u habit-tracker -n 50` |
| Follow the log live (Ctrl+C stops) | `journalctl -u habit-tracker -f` |
| Restart the app | `sudo systemctl restart habit-tracker` |
| See when the next backup runs | `systemctl list-timers habit-backup.timer` |
| Back up right now | `sudo systemctl start habit-backup` |
| List backups | `ls -l /srv/habit/backups` |
| See the firewall | `sudo ufw status verbose` |
| See the tailnet | `tailscale status` |

### Restoring a backup

If the database is ever damaged or wrong, put a backup back:

1. Stop the app, so nothing writes while you swap the file:

   ```sh
   VPS $ sudo systemctl stop habit-tracker
   ```

2. Keep the current database aside, just in case (the date makes the name unique):

   ```sh
   VPS $ sudo -u habit mv /srv/habit/data/habit.db /srv/habit/data/habit.db.replaced-$(date +%Y%m%d%H%M)
   ```

3. Delete SQLite's two side files, which belong to the file you just moved:

   ```sh
   VPS $ sudo -u habit rm -f /srv/habit/data/habit.db-wal /srv/habit/data/habit.db-shm
   ```

4. Copy the backup you want into place (use a real name from `ls -l /srv/habit/backups`):

   ```sh
   VPS $ sudo -u habit cp /srv/habit/backups/habit-20261231T173000Z-nightly.db /srv/habit/data/habit.db
   ```

5. Start the app again:

   ```sh
   VPS $ sudo systemctl start habit-tracker
   ```

Backup names use UTC time (`Z`): 4:30 AM in Sydney is 17:30 or 18:30 UTC
the evening before.

### Where everything lives on the VPS

| Path | What it is |
| --- | --- |
| `/home/ops/habit-tracker.git` | The code you pushed |
| `/srv/habit/releases/<commit>` | Each deployed version |
| `/srv/habit/current` | A link to the version that is running |
| `/srv/habit/data/habit.db` | The database |
| `/srv/habit/backups` | Nightly and pre-deploy backups, 14 days |
| `/etc/systemd/system/habit-tracker.service` | The service definition (from `ops/`) |
| `/etc/systemd/system/habit-backup.timer` | The nightly backup schedule (from `ops/`) |
| `/etc/sudoers.d/habit-deploy` | What ops may do without a password |
| `/etc/ssh/sshd_config.d/00-habit-hardening.conf` | Key-only SSH, no root |
