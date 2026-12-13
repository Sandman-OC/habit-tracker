// Intent (dashboard brief): the backend serves the built dashboard at /, and a
// phone must fetch a fresh index.html after each deploy while keeping the
// content-hashed assets cached.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/db.ts';
import { createHabitService } from '../src/service.ts';
import { createApp } from '../src/app.ts';

function withDist(run: (app: ReturnType<typeof createApp>) => Promise<void>) {
  return async () => {
    const dir = mkdtempSync(join(tmpdir(), 'habit-dist-'));
    try {
      mkdirSync(join(dir, 'assets'));
      writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Streak</title><div id="root"></div>');
      writeFileSync(join(dir, 'assets', 'index-3f9a1c.js'), 'console.log("dashboard")');
      writeFileSync(join(dir, 'manifest.webmanifest'), '{"display":"standalone"}');
      const db = openDatabase(':memory:');
      await run(createApp(createHabitService({ db }), db, { webRoot: dir }));
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

test(
  '/ serves the dashboard and asks the phone to revalidate it',
  withDist(async (app) => {
    const res = await app.request('/');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type')!, /text\/html/);
    assert.equal(res.headers.get('cache-control'), 'no-cache');
    assert.match(await res.text(), /<title>Streak<\/title>/);
  }),
);

test(
  'hashed assets are cached for a year; other paths fall back to the dashboard',
  withDist(async (app) => {
    const asset = await app.request('/assets/index-3f9a1c.js');
    assert.equal(asset.status, 200);
    assert.equal(asset.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    assert.match(asset.headers.get('content-type')!, /javascript/);
    assert.equal(await asset.text(), 'console.log("dashboard")');
    const deep = await app.request('/some/old/link');
    assert.equal(deep.status, 200);
    assert.match(await deep.text(), /<div id="root">/);
  }),
);

test(
  'unknown API paths stay JSON 404s instead of the dashboard',
  withDist(async (app) => {
    const res = await app.request('/api/nope');
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'No such API route.' });
    const today = await app.request('/api/today');
    assert.equal(today.status, 200);
  }),
);

test('without a built dashboard, / says how to build it', async () => {
  const db = openDatabase(':memory:');
  const app = createApp(createHabitService({ db }), db, { webRoot: join(tmpdir(), 'habit-no-such-dist') });
  const res = await app.request('/');
  assert.equal(res.status, 503);
  assert.match(await res.text(), /npm run build/);
  db.close();
});
