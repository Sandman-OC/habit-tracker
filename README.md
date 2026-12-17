# Habit tracker

A nightly check-in habit tracker: say "checking in" to an AI chat or tap it on
your phone, keep a streak, and climb anime-style streak tiers.

- `server/`: the Node server, SQLite database and MCP tools
- `shared/`: code both server and dashboard use (tier ladder, night and Monday week rules)
- `web/`: the phone dashboard: React screens and PixiJS effects
- `demo/`: the public demo, a Cloudflare Worker with made-up data per visitor, live at https://streak-demo.habit-streak.workers.dev (see `docs/how-it-works.md`)
- `docs/system-design.pdf`: a picture guide to the whole system for beginners (source: `docs/system-design.html`, which says how to rebuild it)
- `docs/how-it-works.md`: how the server, API, database, migrations and MCP fit together
- `docs/how-the-dashboard-works.md`: how the dashboard, its effects, the Strike the Slacker fight, sound and tests work
- `docs/vps-setup.md`: setting up the VPS the app runs on, step by step
- `ops/`: the VPS's service, nightly backup timer and install script
- `scripts/deploy.sh`: deploys the checked-out commit to the VPS from Git Bash

```sh
npm install
npm run build    # builds the dashboard into web/dist
npm start        # http://127.0.0.1:8787 (dashboard) and /api/health
npm test         # server and dashboard unit tests
npm run test:e2e # the dashboard in WebKit at iPhone size (about 9 minutes)
npm run typecheck
npm run demo        # the public demo locally, at http://127.0.0.1:8790
npm run test:demo   # the demo in WebKit at iPhone size
npm run demo:deploy # publish the demo to Cloudflare
```

The end-to-end tests need Playwright's WebKit once: `npx playwright install webkit`.

Needs Node.js 24 or later.
