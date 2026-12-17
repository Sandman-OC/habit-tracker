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

## Weeks

Gym and job applications count per **week**, not per night. A week starts
with Monday's night, so at **4:00 AM Monday** Sydney time: a gym session at
3 AM Monday still counts for Sunday's night and the week before. Each week is
named by its Monday, such as `2026-12-14`. `weekOf` in `shared/src/nights.ts`
holds the rule.

## Streaks and tiers

- Your **streak** is how many nights in a row have an evening check-in. The
  other habits never count toward it.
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
| `GET /api/today` | The checklist: each habit's ticks tonight and this week, whether it is met, its extras, whether its activity is unlocked, what is left tonight, the streak, tier, next milestone and any rewards not yet played |
| `POST /api/checkins` | Ticks a habit. Body: `{"source": "tap", "habitId": "gym"}`; without `habitId` it is the evening check-in. 201 when it records, 200 when the habit was already at tonight's limit |
| `DELETE /api/checkins/:id` | Takes back a tick, only tonight's last tick of its habit (409 otherwise). A retry answers 404 instead of taking back a second one |
| `POST /api/celebrations/:id/seen` | The dashboard calls this after playing a tick's reward, so it plays once |
| `GET /api/history` | Every tick of one habit so far (`?habit=gym`, default the check-in), the total and its run of nights |
| `GET /api/data/ticks` | The data page's charts: every habit, archived ones included, with its period, target and dates, and every tick oldest first, each as `[habit, night, week, target, extra, source, checked_at]` |
| `GET /api/data/tables` | The data page's tab list: every table and view with its row count, leaving out SQLite's own `sqlite_` tables |
| `GET /api/data/tables/:name` | One table or view's columns and rows, 100 a page, newest first (`?page=2` for the next 100). Any name not in the list answers 404 |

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

### Limits, quotas and extras

Each habit has a **target** per period and a **per-night limit**:

| Habit | Period | Target | Per night |
| --- | --- | --- | --- |
| Evening check-in | day | 1 | 1 |
| Eat within diet | day | 1 | 1 |
| Drink water (2L) | day | 1 | 1 |
| 30 minutes walking | day | 1 | 1 |
| Softdev practice (1 hour) | day | 1 | 1 |
| Slept 7.5 hours | day | 1 | 1 |
| Food prep | week | 2 | 1 |
| Gym | week | 2 | 1 |
| Friends hang out | week | 1 | 1 |
| Clean spaces | week | 1 | 1 |
| Job applications | week | 5 | no limit |

A tick past the per-night limit records nothing, like a repeat check-in. A
tick past the target is still saved, marked as an **extra**: a third gym
session in a week, or a sixth job application. In `/api/today`, `met` says the
target is reached, `extras` counts ticks past it and `remaining` counts ticks
still needed. `unlocked` turns on with the night's first tick of a habit: its
activity stays playable until 4 AM.

### The data page's reads

The three `/api/data` routes feed the phone's read-only data page. They read
through a **second connection** to the database file, opened read-only
(`openReadOnly` in `server/src/db.ts`), so SQLite itself refuses any write
made through it.
They are all GET; nothing under `/api/data` accepts POST, PUT, PATCH or
DELETE. A table or view name reaches SQL only after it matches a name in
`sqlite_schema`, so a request cannot name SQLite's own tables or slip in SQL.
Names starting `sqlite_` (SQLite's own) and `_cf_` (a Cloudflare Durable
Object's own, in the public demo) are never listed.
Tables come newest first by the order rows were added; views, which have no
such order, by their `checked_at`, `applied_at`, `day` or `week` column, the
first one they have.

The data page is reachable by anyone who can reach the dashboard, which on the
VPS means your tailnet, with no login, like the rest of the app.

### Celebrations

Every tick starts with no `celebrated_at` time. `GET /api/today` lists
those as `celebrations`, each with its habit. An evening check-in's also
carries the night number it reached and whether it hit a milestone; other
habits' carry `null` there. That is how a check-in you said in chat still plays its
animation the next time you open the phone. Once played, the dashboard marks
it seen.

## The database

Two tables and a view. `server/migrations/0001_create_habits_and_checkins.sql`
created `habits` and the first `checkins`; `0002_checklist_and_weekly_quotas.sql`
added five more habits, rebuilt `checkins` and added `weekly_progress`;
`0003_retire_journaling.sql` took journaling, one of those five, back off; and
`0004_nine_habits.sql` added seven habits, renamed water and gym, and retired
stretches:

**habits**: one row per habit, in checklist order (`sort_order`), daily
first, then weekly: `check-in`, `diet`, `water`, `walk`, `softdev`, `sleep`,
`food-prep`, `gym`, `friends`, `clean` and `job-applications`. Each names its
check-off `effect`, the `minigame` its tick unlocks, its `target_count` per
`period` (`day` or `week`) and `per_night`, the most ticks one night may
record (empty means no limit). A habit with an `archived_at` time is retired:
the checklist, the chat tools and what is left tonight leave it out, and its
ticks stay in `checkins`. Migrations 0003 and 0004 delete the `journal` and
`stretches` rows outright where they have no ticks and archive them where they
have some.

**checkins**: one row per tick.

| Column | Meaning |
| --- | --- |
| `id` | A number SQLite assigns |
| `habit_id` | Which habit |
| `day` | The night, `YYYY-MM-DD` |
| `seq` | 1 for the night's first tick of this habit, 2 for the next |
| `week` | The Monday of the night's week |
| `week_seq` | The same count across the week |
| `target_count` | The habit's target when the tick was made |
| `period` | `day` or `week`, as the habit was then |
| `extra` | 1 when the tick came after the target was met: past `week_seq` for a weekly habit, past `seq` for a daily one |
| `checked_at` | When, in UTC |
| `source` | `chat` or `tap` |
| `celebrated_at` | When the dashboard played the reward, or empty |

The line `UNIQUE (habit_id, day, seq)` makes the database itself refuse two
ticks with the same number on one night. The per-night limit lives in
`service.ts`, which counts tonight's ticks before it writes, inside one
transaction.

**weekly_progress** is a view, a saved query that reads like a table: one row
per weekly habit per week with a tick, giving `target_count`, `done`, `met`
(1 or 0) and `extras`.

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
  shape, add the next number. `0002_checklist_and_weekly_quotas.sql` is one:
  it added five habits, rebuilt `checkins` to one row per tick and kept
  every earlier check-in as its night's first tick. Retiring journaling
  later did not edit 0002's seed; `0003_retire_journaling.sql` removes it,
  and `0004_nine_habits.sql` does the same for stretches.

Each migration runs inside a transaction: if any statement fails, none of it
is kept and the server refuses to start, rather than running on a half-changed
database.

## MCP: checking in by chat

The server answers MCP at `/mcp` using "streamable HTTP", a plain HTTP POST
carrying JSON-RPC messages. It offers three tools:

- **`check_in`** records tonight's check-in with source `chat`. It returns
  the night number, tier, whether a milestone was hit, and one short hype line
  for the assistant to say back to you. A second call the same night says
  "Already checked in tonight" and records nothing. It ends by naming what is
  left tonight.
- **`log_habit`** ticks one habit with source `chat`. Its input is one of the
  listed habit ids, such as `gym` or `water`; the assistant picks which one you
  meant, told that "cooking" means softdev practice, not food prep. Each call
  records one tick, so two job applications are two calls; a once-a-night
  habit says it is already logged.
- **`streak_status`** only reads: tonight's state, the streak, best, tier,
  next milestone and what is left tonight.

The server runs MCP **stateless**: each request gets a fresh MCP server
object, so a restart never strands a session. Because there are no sessions, there is
also no event stream to listen on: `GET` and `DELETE` on `/mcp` answer 405,
which tells an MCP client to use plain POSTs only. Once the app is live on your
VPS, add `https://<your-vps>.<tailnet>.ts.net/mcp` to your AI chat assistant
as an MCP connector, and it calls `check_in` when you say "checking in".

## The public demo

The public demo lets anyone try the dashboard with made-up data, without
reaching the VPS. It is a Cloudflare Worker (`demo/src/worker.ts`) that serves
the built dashboard and answers `/api` with the same routes (`api.ts`) and
rules (`service.ts`) as the VPS. It has no MCP: `/mcp` answers 404. It is
published at https://streak-demo.sandman-oc.workers.dev: the Worker's name,
then the Cloudflare account's workers.dev subdomain, `sandman-oc`.

- **One sandbox per visitor.** The first page load gives the browser a
  cookie. The first `/api` call with it makes that visitor's own Durable
  Object, a small SQLite database, runs the migrations in it and fills it
  with six weeks of made-up ticks ending last night
  (`server/src/demo/seed.ts`). The evening check-in is on a 29-night streak,
  so the first tap tonight reaches Ascend at 30.
- **Reset demo.** The page carries a `habit-demo` tag the Worker adds, so the
  dashboard shows a "Demo, made-up data" bar. Its Reset demo button calls
  `POST /api/demo/reset`, which drops the sandbox's tables and seeds them
  again. The VPS has no such route.
- **Cleanup.** Each visit sets an alarm a day ahead; when a sandbox sits idle
  that long, the alarm deletes it.
- **Transactions.** A Durable Object refuses `BEGIN`, so `createHabitService`
  and the migrations take a transaction function: the VPS keeps
  `BEGIN IMMEDIATE`, and the Worker passes `ctx.storage.transactionSync`.

```sh
npm run demo         # builds the dashboard, runs the Worker at http://127.0.0.1:8790
npm run test:demo    # the demo, end to end, in WebKit at iPhone size
npm run demo:deploy  # builds and publishes it (needs `npx wrangler login` once)
```

`DEMO_URL=https://streak-demo.sandman-oc.workers.dev npm run test:e2e -w demo` runs the same end-to-end tests
against a published demo, all but the idle cleanup, which needs a day.

## Where things live

```
shared/src/tiers.ts      the tier ladder (server and dashboard)
shared/src/nights.ts     the 4 AM Sydney night and Monday week rules
server/src/main.ts       starts the server, reads settings
server/src/app.ts        the VPS server's routes: the API, MCP, and the built dashboard at /
server/src/api.ts        the /api routes alone, shared with the public demo
server/src/service.ts    the habit rules: ticks, limits, take-back, today, history
server/src/streak.ts     streak counting
server/src/hype.ts       the hype lines
server/src/mcp.ts        the MCP tools
server/src/db.ts         opening the database file, its read-only twin, and reading migrations
server/src/migrations.ts applying migrations the database has not seen
server/src/sql.ts        the few SQLite calls the code makes, and its transactions
server/src/data.ts       the data page's reads
server/src/demo/         the public demo's sandbox and made-up history
demo/                    the public demo's Cloudflare Worker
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

`npm test` then runs `web/test/` (see `docs/how-the-dashboard-works.md`) and
`scripts/link-workspaces.test.ts`. That test checks that `node_modules` links
left pointing into another checkout are pointed back at this one, and that the
other checkout keeps its files.
