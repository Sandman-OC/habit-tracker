// Intent (the owner's ask and the approved plan): the dashboard reads check-ins over the API
// and can tick tonight with a tap; the chat writes through the MCP tools
// check_in and streak_status. These drive the real routes in process.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { addDays } from '@habit/shared';
import { seedCheckIn, setup } from './helpers.ts';

const SUNDAY_EVENING = '2026-12-13T09:00:00Z'; // 8:00 PM Sun 13 Dec AEDT

async function post(app: ReturnType<typeof setup>['app'], path: string, body?: string) {
  return app.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
}

test('health answers with the schema version', async () => {
  const t = setup(SUNDAY_EVENING);
  const res = await t.app.request('/api/health');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.schemaVersion, 4);
});

// Intent (the owner's ask, the checklist plan and its answers, then the nine-habits plan): the owner's
// nine habits ("Eat within diet, Food prep (twice a week), Gym (2 times a
// week), Drink water (2L), 30 minutes walking, 1 hour of softdev practice,
// Slept 7.5 hours, Friends hang out (once a week), Clean spaces (once a
// week)") beside the evening check-in and job applications (5 a week, as the
// owner answered), daily first, then weekly, each in the owner's order.
test('today lists the eleven habits in checklist order, unticked, with no streak', async () => {
  const t = setup(SUNDAY_EVENING);
  const body = await (await t.app.request('/api/today')).json();
  assert.equal(body.night, '2026-12-13');
  assert.equal(body.week, '2026-12-07');
  const open = { tonight: 0, week: 0, met: false, extras: 0, canTick: true, unlocked: false, lastTickId: null };
  const daily = { targetCount: 1, period: 'day', perNight: 1, remaining: 1, ...open };
  assert.deepEqual(body.habits, [
    { id: 'check-in', name: 'Evening check-in', effect: 'seal-slam', minigame: 'strike-the-slacker', ...daily },
    { id: 'diet', name: 'Eat within diet', effect: 'clean-plate', minigame: 'craving-cutter', ...daily },
    { id: 'water', name: 'Drink water (2L)', effect: 'tidal-burst', minigame: 'tidal-cannon', ...daily },
    { id: 'walk', name: '30 minutes walking', effect: 'stride-dash', minigame: 'couch-escape', ...daily },
    { id: 'softdev', name: 'Softdev practice (1 hour)', effect: 'let-him-cook', minigame: 'bug-fry', ...daily },
    { id: 'sleep', name: 'Slept 7.5 hours', effect: 'full-recharge', minigame: 'lights-out', ...daily },
    { id: 'food-prep', name: 'Food prep', effect: 'knife-rush', minigame: 'prep-rhythm', targetCount: 2, period: 'week', perNight: 1, remaining: 2, ...open },
    { id: 'gym', name: 'Gym', effect: 'iron-drop', minigame: 'iron-slam', targetCount: 2, period: 'week', perNight: 1, remaining: 2, ...open },
    { id: 'friends', name: 'Friends hang out', effect: 'squad-up', minigame: 'tag-team', targetCount: 1, period: 'week', perNight: 1, remaining: 1, ...open },
    { id: 'clean', name: 'Clean spaces', effect: 'sparkle-sweep', minigame: 'scrub-down', targetCount: 1, period: 'week', perNight: 1, remaining: 1, ...open },
    { id: 'job-applications', name: 'Job applications', effect: 'resume-strike', minigame: 'resume-shuriken', targetCount: 5, period: 'week', perNight: null, remaining: 5, ...open },
  ]);
  assert.deepEqual(
    body.left.map((h: { id: string }) => h.id),
    body.habits.map((h: { id: string }) => h.id),
  );
  assert.deepEqual(body.streak, { current: 0, best: 0, doneTonight: false });
  assert.equal(body.tier, null);
});

test('a tap check-in is 201 the first time, 200 after, and keeps one row', async () => {
  const t = setup(SUNDAY_EVENING);
  const first = await post(t.app, '/api/checkins', '{"source":"tap"}');
  assert.equal(first.status, 201);
  const second = await post(t.app, '/api/checkins', '{"source":"tap"}');
  assert.equal(second.status, 200);
  assert.equal((await second.json()).alreadyCheckedIn, true);
  assert.equal(t.rowCount(), 1);

  const today = await (await t.app.request('/api/today')).json();
  assert.equal(today.habits[0].unlocked, true);
  assert.deepEqual(today.streak, { current: 1, best: 1, doneTonight: true });
  assert.equal(today.celebrations.length, 1);

  const seen = await post(t.app, `/api/celebrations/${today.celebrations[0].id}/seen`);
  assert.equal(seen.status, 200);
  assert.deepEqual((await (await t.app.request('/api/today')).json()).celebrations, []);

  const history = await (await t.app.request('/api/history')).json();
  assert.equal(history.total, 1);
  assert.equal(history.checkins[0].night, '2026-12-13');
  assert.equal(history.checkins[0].source, 'tap');
});

test('bad requests are refused without writing', async () => {
  const t = setup(SUNDAY_EVENING);
  assert.equal((await post(t.app, '/api/checkins', '{"source":"email"}')).status, 400);
  assert.equal((await post(t.app, '/api/checkins', 'not json')).status, 400);
  assert.equal((await post(t.app, '/api/checkins', '{"source":"tap","habitId":"swimming"}')).status, 404);
  assert.equal((await post(t.app, '/api/celebrations/abc/seen')).status, 400);
  assert.equal((await post(t.app, '/api/celebrations/42/seen')).status, 404);
  assert.equal(t.rowCount(), 0);
});

test('chat-only mode refuses a tap with 403', async () => {
  const t = setup(SUNDAY_EVENING, ['chat']);
  const res = await post(t.app, '/api/checkins', '{"source":"tap"}');
  assert.equal(res.status, 403);
  assert.equal(t.rowCount(), 0);
});

test('MCP offers no event stream: GET and DELETE on /mcp answer 405', async () => {
  const t = setup(SUNDAY_EVENING);
  const get = await t.app.request('/mcp', { method: 'GET', headers: { accept: 'text/event-stream' } });
  assert.equal(get.status, 405);
  assert.equal((await t.app.request('/mcp', { method: 'DELETE' })).status, 405);
});

test('MCP check_in records once and streak_status reads it', async (ctx) => {
  const t = setup(SUNDAY_EVENING);
  const client = new Client({ name: 'test-chat', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL('http://localhost/mcp'), {
    fetch: async (input, init) => t.app.fetch(new Request(input, init)),
  });
  await client.connect(transport);
  ctx.after(() => client.close());

  const tools = (await client.listTools()).tools.map((tool) => tool.name).sort();
  assert.deepEqual(tools, ['check_in', 'log_habit', 'streak_status']);

  const first = await client.callTool({ name: 'check_in', arguments: {} });
  const firstData = first.structuredContent as Record<string, any>;
  assert.equal(firstData.alreadyCheckedIn, false);
  assert.equal(firstData.nightNumber, 1);
  assert.equal(firstData.tier.name, 'Spark');
  assert.equal(firstData.milestone, true);
  assert.equal(firstData.hype, 'Night 1. The spark is lit. Now feed it.');

  const second = await client.callTool({ name: 'check_in', arguments: {} });
  assert.equal((second.structuredContent as Record<string, any>).alreadyCheckedIn, true);
  const secondText = (second.content as Array<{ text: string }>)[0]!.text;
  assert.match(secondText, /^Already checked in tonight/);
  assert.equal(t.rowCount(), 1);
  assert.equal(t.db.prepare('SELECT source FROM checkins').get()!.source, 'chat');

  const status = await client.callTool({ name: 'streak_status', arguments: {} });
  assert.deepEqual((status.structuredContent as Record<string, any>).streak, { current: 1, best: 1, doneTonight: true });
  assert.equal(t.rowCount(), 1);
});

test('check_in names an Eternal milestone night as Eternal, not Transcend', async (ctx) => {
  const t = setup(SUNDAY_EVENING);
  // 464 unbroken nights before tonight, so tonight is night 465.
  for (let back = 1; back <= 464; back++) seedCheckIn(t.db, addDays('2026-12-13', -back));
  const client = new Client({ name: 'test-chat', version: '1.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://localhost/mcp'), {
      fetch: async (input, init) => t.app.fetch(new Request(input, init)),
    }),
  );
  ctx.after(() => client.close());

  const r = await client.callTool({ name: 'check_in', arguments: {} });
  const data = r.structuredContent as Record<string, any>;
  assert.equal(data.nightNumber, 465);
  assert.equal(data.milestone, true);
  assert.equal(data.hype, 'Another hundred nights. ETERNAL. Add a mark to the wall.');
  const text = (r.content as Array<{ text: string }>)[0]!.text;
  assert.match(text, /Milestone reached: Eternal\./);
});

// Intent (the checklist plan): a tap ticks any habit by id, and press and hold takes
// back tonight's last tick through DELETE /api/checkins/:id.
test('a tap ticks a habit by id and DELETE takes back tonight’s last tick once', async () => {
  const t = setup(SUNDAY_EVENING);
  const first = await post(t.app, '/api/checkins', '{"source":"tap","habitId":"job-applications"}');
  assert.equal(first.status, 201);
  const second = await (await post(t.app, '/api/checkins', '{"source":"tap","habitId":"job-applications"}')).json();
  assert.equal(second.habit.tonight, 2);

  const today = await (await t.app.request('/api/today')).json();
  const jobs = today.habits.find((h: { id: string }) => h.id === 'job-applications');
  assert.equal(jobs.lastTickId, second.checkin.id);
  assert.deepEqual(today.celebrations.map((c: { habitId: string }) => c.habitId), ['job-applications', 'job-applications']);

  const undo = await t.app.request(`/api/checkins/${jobs.lastTickId}`, { method: 'DELETE' });
  assert.equal(undo.status, 200);
  assert.equal((await undo.json()).habit.tonight, 1);
  assert.equal((await t.app.request(`/api/checkins/${jobs.lastTickId}`, { method: 'DELETE' })).status, 404);
  assert.equal((await t.app.request('/api/checkins/abc', { method: 'DELETE' })).status, 400);
  assert.equal(t.rowCount(), 1);
});

// Intent (the owner's answer to the checklist plan's question 3, tap or chat, and to the
// review's question: the tool takes one of the listed habits): saying "gym done"
// logs gym through log_habit; check_in and streak_status say what is left.
// The owner calls one habit "1 hour of softdev practice (aka. Cooking)", so
// the tool tells chat that cooking means softdev practice, not food prep.
test('MCP log_habit logs a habit by name and the tools say what is left tonight', async (ctx) => {
  const t = setup(SUNDAY_EVENING);
  const client = new Client({ name: 'test-chat', version: '1.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://localhost/mcp'), {
      fetch: async (input, init) => t.app.fetch(new Request(input, init)),
    }),
  );
  ctx.after(() => client.close());
  const text = (r: Awaited<ReturnType<typeof client.callTool>>) => (r.content as Array<{ text: string }>)[0]!.text;

  const gym = await client.callTool({ name: 'log_habit', arguments: { habit: 'gym' } });
  assert.equal(
    text(gym),
    'Logged Gym: 1 of 2 this week.\n' +
      'Left tonight: Evening check-in, Eat within diet, Drink water (2L), 30 minutes walking, Softdev practice (1 hour), Slept 7.5 hours, Food prep (2 more this week), Friends hang out (1 more this week), Clean spaces (1 more this week), Job applications (5 more this week).',
  );
  const gymAgain = await client.callTool({ name: 'log_habit', arguments: { habit: 'gym' } });
  assert.match(text(gymAgain), /^Gym is already logged tonight \(1 of 2 this week\); it counts at most 1 a night\. Nothing new was recorded\./);
  assert.equal(t.db.prepare("SELECT source FROM checkins WHERE habit_id = 'gym'").get()!.source, 'chat');

  const checkIn = await client.callTool({ name: 'check_in', arguments: {} });
  assert.match(text(checkIn), /\nLeft tonight: Eat within diet, Drink water \(2L\), 30 minutes walking, Softdev practice \(1 hour\), Slept 7\.5 hours, Food prep \(2 more this week\), Friends hang out \(1 more this week\), Clean spaces \(1 more this week\), Job applications \(5 more this week\)\.$/);

  const listed = (await client.listTools()).tools.find((tool) => tool.name === 'log_habit')!;
  assert.deepEqual((listed.inputSchema.properties as Record<string, { enum: string[] }>).habit!.enum, [
    'check-in', 'diet', 'water', 'walk', 'softdev', 'sleep', 'food-prep', 'gym', 'friends', 'clean', 'job-applications',
  ]);
  assert.match(listed.description!, /The person calls softdev practice "cooking": "did my cooking" means softdev, not food-prep/);
  const missing = await client.callTool({ name: 'log_habit', arguments: { habit: 'swimming' } });
  assert.equal(missing.isError, true);

  const status = await client.callTool({ name: 'streak_status', arguments: {} });
  assert.match(text(status), /\nLeft tonight: Eat within diet, Drink water \(2L\), 30 minutes walking, Softdev practice \(1 hour\), Slept 7\.5 hours, Food prep \(2 more this week\), Friends hang out \(1 more this week\), Clean spaces \(1 more this week\), Job applications \(5 more this week\)\.$/);
  assert.equal(t.rowCount(), 2);
});
