# Habit tracker

A nightly check-in habit tracker: say "checking in" to an AI chat or tap it on
your phone, keep a streak, and climb anime-style streak tiers.

- `server/`: the Node server, SQLite database and MCP tools
- `shared/`: code both server and dashboard use (tier ladder, night rule)
- `web/`: the phone dashboard (built in a later step)
- `docs/how-it-works.md`: how the server, API, database, migrations and MCP fit together

```sh
npm install
npm start        # http://127.0.0.1:8787/api/health
npm test
npm run typecheck
```

Needs Node.js 24 or later.
