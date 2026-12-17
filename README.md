# Habit tracker

A phone-first nightly habit tracker: tick off tonight's habits, keep an
evening check-in streak alive, and climb a ladder of anime-style streak tiers,
by tapping on your phone or by telling an AI chat "checking in".

**Try the live demo: <https://streak-demo.sandman-oc.workers.dev>**
(open it on a phone or in a narrow browser window). Every visitor gets their
own copy of six weeks of made-up history, one night short of the 30-night
Ascend tier, so your first tap on the evening check-in reaches it. Reset demo
starts over.

<p>
  <img src="docs/images/check-in.gif" alt="Tapping the evening check-in on a 29-night streak plays the night-30 effect and the streak becomes 30, tier Ascend" width="260">
  <img src="docs/images/dashboard.png" alt="The dashboard: a 29-night streak in the Rampage tier, one night to Ascend, and tonight's checklist" width="260">
</p>
<p>
  <img src="docs/images/activity.png" alt="Strike the Slacker, the check-in's tap-to-punch activity" width="260">
  <img src="docs/images/data.png" alt="The data page: filters by range, source and habit, and ticks per habit as bars" width="260">
</p>

## Features

- **Tonight's checklist.** Eleven habits, daily ones first, then weekly ones
  with quotas (gym twice a week, five job applications a week). Each row is an
  iOS-style switch, and a mistaken tick can be taken back. A "night"
  runs until 4 AM, so a late tick still counts for the evening before.
- **Streak tiers.** The evening check-in drives a streak that climbs Spark (1
  night), Ignite (3), Fury (7), Rampage (14), Ascend (30), Overdrive (60),
  Legend (100), Mythic (180) and Transcend (365), then Eternal every hundred
  nights after. Each milestone plays its own full-screen effect.
- **An activity for every habit.** Ticking a habit unlocks a short tap game
  drawn in PixiJS, with impact frames and sound: Strike the Slacker for the
  check-in, Craving Cutter, Hydro Hunk, Couch Escape, Bug Fry, Lights Out,
  Kitchen Rush, Iron Slam, Tag Team, Scrub Down and Résumé Shuriken.
- **Data page.** A read-only view of every table, 100 rows a page, plus charts
  (bars, pie, race, jar, clock and more) filtered by range, habit and whether
  a tick came from a tap or a chat.
- **Chat check-in over MCP.** The server exposes `check_in`, `log_habit` and
  `streak_status` as Model Context Protocol tools, so an AI assistant can tick
  habits from a conversation. A real `check_in` reply on the demo's made-up
  data:

  ```text
  Checked in for 2026-12-17. Night 30, tier Ascend.
  Milestone reached: Ascend.
  Hype line to relay: A full month. ASCEND. You are not the same person.
  Left tonight: Eat within diet, Drink water (2L), 30 minutes walking, Softdev practice (1 hour), Slept 7.5 hours, Food prep (1 more this week), Gym (1 more this week), Clean spaces (1 more this week), Job applications (2 more this week).
  ```

## Stack

- **Server:** TypeScript on Node.js 24 (run directly, no build step), with
  [Hono](https://hono.dev) for the HTTP API and the official MCP SDK for the
  chat tools. API and MCP both call one rules module, `server/src/service.ts`.
- **Database:** SQLite (`node:sqlite`), with numbered SQL migrations in
  `server/migrations/` applied once each at start-up.
- **Dashboard:** React and Vite, with the effects and activities drawn in
  PixiJS.
- **Tests:** Node's built-in test runner for the server and the game rules,
  and Playwright end-to-end tests that drive the dashboard in WebKit at an
  iPhone's size.
- **Demo:** a Cloudflare Worker with SQLite-backed Durable Objects.

## How it runs

**The private app** runs on a small VPS that is reachable only over
[Tailscale](https://tailscale.com), a private network between the owner's own
devices. The Node server listens on localhost, Tailscale serves it over HTTPS
to the phone and the AI chat, and a systemd timer backs the database up every
night. `docs/vps-setup.md` walks through the whole setup, and
`scripts/deploy.sh` ships a commit to it.

**The public demo** is the same dashboard and the same API routes and rules,
running on a Cloudflare Worker. Each visitor gets a cookie and their own
SQLite Durable Object, which runs the same migrations and is seeded with
made-up ticks. A sandbox is deleted after a day without visits. The demo has
no MCP endpoint and never touches the private app.

## Run it locally

Needs Node.js 24 or later.

```sh
npm install
npm run build    # builds the dashboard into web/dist
npm start        # http://127.0.0.1:8787 (dashboard) and /api/health
npm test         # server and dashboard unit tests
npm run typecheck
npm run test:e2e # the dashboard in WebKit at iPhone size (about 9 minutes)
npm run demo        # the public demo locally, at http://127.0.0.1:8790
npm run test:demo   # the demo in WebKit at iPhone size
npm run demo:deploy # publish the demo to Cloudflare
```

The end-to-end tests need Playwright's WebKit once:
`npx playwright install webkit`.

`start`, `dev`, `dev:web`, `build`, `test`, `test:e2e` and `typecheck` first
run `scripts/link-workspaces.ts`. It points `node_modules/@habit/*` at this
checkout's own `shared/`, `server/`, `web/` and `demo/` folders. On Windows npm
makes those links with absolute paths, so a `node_modules` folder that moved
here with a reused git worktree would otherwise still point into the checkout
it was installed in.

## Where things are

- `server/`: the Node server, SQLite database, migrations and MCP tools
- `shared/`: code the server and dashboard share (tier ladder, night and
  Monday-week rules)
- `web/`: the phone dashboard: React screens and PixiJS effects and activities
- `demo/`: the public demo's Cloudflare Worker
- `ops/`: the VPS's systemd service, nightly backup timer and install script
- `scripts/deploy.sh`: deploys the checked-out commit to the VPS
- `scripts/link-workspaces.ts`: points the workspace links in `node_modules`
  at this checkout
- `scripts/publish-github.sh`: publishes main to this public GitHub copy,
  scanned first for secrets and private details
- `docs/how-it-works.md`: how the server, API, database, migrations, MCP and
  demo fit together
- `docs/how-the-dashboard-works.md`: how the dashboard, its effects, the
  activities, sound and tests work
- `docs/system-design.pdf`: a picture guide to the whole system for beginners
  (source: `docs/system-design.html`, which says how to rebuild it)
- `docs/vps-setup.md`: setting up the VPS step by step
