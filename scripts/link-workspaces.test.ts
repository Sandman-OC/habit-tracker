// Intent (the stale-links bug): a git worktree reused at a new path brings
// the node_modules installed at its old path, whose workspace links still
// point there. Before typecheck, tests or a deploy's checks load workspace
// code, every link must point at this checkout's own demo, server, shared
// and web folders, with no npm ci, and the old checkout's files must survive.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { linkWorkspaces } from './link-workspaces.ts';

const repo = resolve(import.meta.dirname, '..');
const { workspaces } = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8')) as { workspaces: string[] };

/** A checkout at `dir` holding this repository's root and workspace package.json files. */
function checkout(dir: string) {
  mkdirSync(dir);
  copyFileSync(join(repo, 'package.json'), join(dir, 'package.json'));
  for (const folder of workspaces) {
    mkdirSync(join(dir, folder));
    copyFileSync(join(repo, folder, 'package.json'), join(dir, folder, 'package.json'));
  }
}

function packageName(folder: string): string {
  return (JSON.parse(readFileSync(join(repo, folder, 'package.json'), 'utf8')) as { name: string }).name;
}

/**
 * `current`'s node_modules as npm installed it at `previous`: each workspace
 * link is a junction into `previous`, except demo's, which is missing, as in
 * a tree installed before the demo workspace was added.
 */
function installedAt(current: string, previous: string) {
  for (const folder of workspaces) {
    const link = join(current, 'node_modules', ...packageName(folder).split('/'));
    mkdirSync(join(link, '..'), { recursive: true });
    if (folder !== 'demo') symlinkSync(join(previous, folder), link, 'junction');
  }
}

function linkTargets(current: string): Record<string, string> {
  return Object.fromEntries(
    workspaces.map((folder) => [
      folder,
      realpathSync(join(current, 'node_modules', ...packageName(folder).split('/'))),
    ]),
  );
}

function ownFolders(current: string): Record<string, string> {
  return Object.fromEntries(workspaces.map((folder) => [folder, realpathSync(join(current, folder))]));
}

test('links into a checkout that moved away point at this checkout afterwards', () => {
  const dir = mkdtempSync(join(tmpdir(), 'habit-links-'));
  try {
    const previous = join(dir, 'previous');
    const current = join(dir, 'current');
    checkout(current);
    installedAt(current, previous);
    assert.equal(existsSync(previous), false);

    linkWorkspaces(current);

    assert.deepEqual(linkTargets(current), ownFolders(current));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('links into another checkout that still exists point at this checkout, and that checkout keeps its files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'habit-links-'));
  try {
    const previous = join(dir, 'previous');
    const current = join(dir, 'current');
    checkout(previous);
    checkout(current);
    installedAt(current, previous);

    linkWorkspaces(current);

    assert.deepEqual(linkTargets(current), ownFolders(current));
    for (const folder of workspaces) {
      assert.equal(existsSync(join(previous, folder, 'package.json')), true, `${folder} lost its files`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
