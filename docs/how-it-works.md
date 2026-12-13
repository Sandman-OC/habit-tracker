# How the habit server works

This guide explains the back end of the habit tracker: the server, the API,
the database, migrations and the MCP tools an AI chat uses to check you in.
It assumes you can open a terminal and run a command, and nothing else.

## The big picture

```
 phone (Chrome)            AI chat (MCP client)
      |                          |
      |  HTTP: /api/...          |  HTTP: /mcp
      v                          v
 +-------------------------------------------+
 |  Node server  (server/src/main.ts)        |
 |    Hono routes (app.ts)  MCP tools (mcp.ts)|
 |             \              /               |
 |          the habit rules (service.ts)      |
 |                    |                       |
 |          SQLite database file (habit.db)   |
 +-------------------------------------------+
```

- **The server** is one long-running program. It waits for requests, answers
  them and goes back to waiting. Ours is written in TypeScript and runs on
  Node.js 24, which can run `.ts` files directly.
- **The API** is the list of requests the server accepts from the dashboard,
  such as "what does tonight look like?" or "tick tonight off".
- **The database** is where records live, so they survive a restart. Ours is
  SQLite: the whole database is one file, `server/data/habit.db`.
- **MCP** (Model Context Protocol) is a standard way for an AI assistant to
  call a program's tools. When you say "checking in", the assistant calls our
  `check_in` tool, which writes the same row a tap on the phone would.

Both doors, the API and MCP, call the same rules in `service.ts`. That is
deliberate: there is one place that decides what a check-in means.

## Running it on your PC

```sh
npm install        # once, downloads the libraries
npm start          # starts the server on http://127.0.0.1:8787
npm test           # runs the automated tests
npm run typecheck  # asks TypeScript to check every type
```

Then open <http://127.0.0.1:8787/api/health> in a browser. You should see
`{"ok":true,...}`. Stop the server with Ctrl+C.

Settings come from environment variables, so the same code runs on your PC and
on the VPS:

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8787` | Which port the server listens on |
| `HOST` | `127.0.0.1` | Only this machine can connect; on the VPS, Tailscale forwards to it |
| `HABIT_DB_PATH` | `server/data/habit.db` | Where the database file lives |
| `HABIT_CHECKIN_SOURCES` | `chat,tap` | Set to `chat` to turn phone taps off |

## Nights, not days

A habit app's "day" should match when you actually live it. Here a **night**
runs from **4:00 AM to 3:59 AM Sydney time**, and is named after the evening
it starts on. So a check-in at 1 AM on Monday counts for Sunday night.

Sydney moves its clocks twice a year (daylight saving). On those Sundays a
night is 23 or 25 hours long. The code in `shared/src/nights.ts` reads the
local wall clock and steps back one date when the hour is before 4, which stays
right on both Sundays. The tests in `server/test/nights.test.ts` pin real 2026
instants on both changes.

Times are stored in UTC (the world's reference clock, written like
`2026-12-13T09:00:00.000Z`) so they never become ambiguous. The night is
stored next to it as a plain date, `2026-12-13`.

## Streaks and tiers

- Your **streak** is how many nights in a row have a check-in.
- Tonight not being checked in yet does **not** break it; the streak stays
  alive until 4:00 AM. Miss a whole night and it drops to 0. There are no
  freezes.
- Your **best** streak is kept forever.
- **Tiers** are milestones on the streak. The ladder lives in
  `shared/src/tiers.ts`, shared with the dashboard so both agree:

| Nights | Tier |
| --- | --- |
| 1 | Spark |
| 3 | Ignite |
| 7 | Fury |
| 14 | Rampage |
| 30 | Ascend |
| 60 | Overdrive |
| 100 | Legend |
| 180 | Mythic |
| 365 | Transcend |
| 465, 565, ... | an Eternal mark every 100 nights after 365 |

## The API

Every response is JSON. Errors look like `{"error": "what went wrong"}` with a
status code: 400 for a bad request, 403 for something turned off, 404 for
something that does not exist.

| Request | What it does |
| --- | --- |
| `GET /api/health` | Says the server and database are up, and the schema version |
| `GET /api/today` | Tonight's habits and whether each is done, the streak, tier, next milestone and any rewards not yet played |
| `POST /api/checkins` | Ticks tonight off. Body: `{"source": "tap"}`. 201 when it records, 200 when tonight was already done |
| `POST /api/celebrations/:id/seen` | The dashboard calls this after playing a check-in's reward, so it plays once |
| `GET /api/history` | Every check-in so far, the total and the streak |

Every other path answers with the dashboard: `/` serves `web/dist/index.html`,
and `/assets/...` serves the built scripts and styles. `docs/how-the-dashboard-works.md`
explains that side.

Try them from a terminal while the server runs:

```sh
curl http://127.0.0.1:8787/api/today
curl -X POST http://127.0.0.1:8787/api/checkins -H "content-type: application/json" -d "{\"source\":\"tap\"}"
```

Run the POST twice: the second answer says `"alreadyCheckedIn": true`. That
property is called **idempotence**: doing it again changes nothing. It matters
because phones retry, people double-tap and an AI may call a tool twice.

### Celebrations

Every check-in starts with no `celebrated_at` time. `GET /api/today` lists
those as `celebrations`, each with the night number it reached and whether it
hit a milestone. That is how a check-in you said in chat still plays its
animation the next time you open the phone. Once played, the dashboard marks
it seen.

## The database

Two tables, created by `server/migrations/0001_create_habits_and_checkins.sql`:

**habits**: one row per habit. Loop 1 has one: `check-in`, "Evening
check-in", effect `seal-slam`, minigame `strike-the-slacker`, target 1 per
`day`. `target_count` and `period` (`day` or `week`) are already there so a
later habit can be "gym, 3 times a week".

**checkins**: one row per habit per night.

| Column | Meaning |
| --- | --- |
| `id` | A number SQLite assigns |
| `habit_id` | Which habit |
| `day` | The night, `YYYY-MM-DD` |
| `checked_at` | When, in UTC |
| `source` | `chat` or `tap` |
| `celebrated_at` | When the dashboard played the reward, or empty |

The line `UNIQUE (habit_id, day)` makes the database itself refuse a second
row for the same habit and night. The code adds `ON CONFLICT ... DO NOTHING`,
so a repeat quietly does nothing instead of failing.

To look inside the file yourself, install the free "DB Browser for SQLite"
or run `sqlite3 server/data/habit.db "SELECT * FROM checkins;"`.

## Migrations

A **migration** is a numbered SQL file that changes the database's shape. On
every start the server (`server/src/db.ts`) looks in `server/migrations/`,
runs any file the database has not seen yet, in number order, and records it
in the `schema_migrations` table. So:

- A brand-new database gets every migration and starts complete.
- Your real database on the VPS gets only the new ones, and keeps its rows.
- **Never edit a migration that has already run somewhere.** To change the
  shape, add the next number, such as `0002_add_journal_habit.sql`.

Each migration runs inside a transaction: if any statement fails, none of it
is kept and the server refuses to start, rather than running on a half-changed
database.

## MCP: checking in by chat

The server answers MCP at `/mcp` using "streamable HTTP", a plain HTTP POST
carrying JSON-RPC messages. It offers two tools:

- **`check_in`** records tonight's check-in with source `chat`. It returns
  the night number, tier, whether a milestone was hit, and one short hype line
  for the assistant to say back to you. A second call the same night says
  "Already checked in tonight" and records nothing.
- **`streak_status`** only reads: tonight's state, the streak, best, tier and
  next milestone.

The server runs MCP **stateless**: each request gets a fresh MCP server
object, so a restart never strands a session. Because there are no sessions, there is
also no event stream to listen on: `GET` and `DELETE` on `/mcp` answer 405,
which tells an MCP client to use plain POSTs only. Once the app is live on your
VPS, Infinitary adds `https://<your-vps>.<tailnet>.ts.net/mcp` as an MCP
integration, and the first mate calls `check_in` when you say "checking in".

## Where things live

```
shared/src/tiers.ts      the tier ladder (server and dashboard)
shared/src/nights.ts     the 4 AM Sydney night rule
server/src/main.ts       starts the server, reads settings
server/src/app.ts        the HTTP routes, and the built dashboard at /
server/src/service.ts    the habit rules: check in, today, history
server/src/streak.ts     streak counting
server/src/hype.ts       the hype lines
server/src/mcp.ts        the MCP tools
server/src/db.ts         opening the database and running migrations
server/migrations/       numbered SQL migrations
server/test/             automated tests
web/                     the phone dashboard (see docs/how-the-dashboard-works.md)
```

## Tests

`npm test` runs every file in `server/test/` with Node's built-in test runner.
They use real Sydney dates: the 4 AM boundary, both 2026 daylight-saving
changes, double check-ins, missed nights and milestones. Each test drives a
fresh in-memory database through the real migrations, with a clock the test
sets by hand, so a test about 1 AM on the April change really happens at that
instant.
