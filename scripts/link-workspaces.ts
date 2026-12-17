// Points each workspace's link in node_modules, such as
// node_modules/@habit/shared, at this checkout's own folder.
//
// npm links every workspace into node_modules. On Windows each link is a
// junction, and a junction holds an absolute path. A node_modules folder that
// moves to another path with its checkout, as a reused git worktree's does,
// keeps pointing into the checkout it was installed in: imports of
// @habit/shared then fail when that folder is gone, and silently load its
// code when it is still there. npm ci repairs the links by reinstalling
// everything; this repairs only the links, so the npm scripts that load
// workspace code run it first (package.json's pre scripts).
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
  unlinkSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

export type Relinked = {
  /** The package name, such as @habit/shared. */
  name: string;
  /** Where the old link pointed, or null when no link was there. */
  was: string | null;
};

export function linkWorkspaces(root: string): Relinked[] {
  const modules = join(root, 'node_modules');
  if (!existsSync(modules)) throw new Error(`${modules} is missing; run npm ci first`);
  const { workspaces = [] } = readJson<{ workspaces?: string[] }>(join(root, 'package.json'));
  const relinked: Relinked[] = [];
  for (const folder of workspaces) {
    const target = resolve(root, folder);
    const { name } = readJson<{ name: string }>(join(target, 'package.json'));
    const link = join(modules, ...name.split('/'));
    if (resolvesTo(link) === realpathSync(target)) continue;
    relinked.push({ name, was: remove(link) });
    mkdirSync(dirname(link), { recursive: true });
    // Made as npm makes it: a relative symlink, which Node turns into an
    // absolute junction on Windows, where a directory symlink needs admin rights.
    symlinkSync(relative(dirname(link), target), link, 'junction');
  }
  return relinked;
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

/** The real path a link leads to, or null when it is missing or dangling. */
function resolvesTo(link: string): string | null {
  try {
    return realpathSync(link);
  } catch {
    return null;
  }
}

/**
 * Removes whatever is at `link` and answers where a link there pointed. A
 * link is unlinked, never deleted recursively: its target is another
 * checkout's folder, which must survive.
 */
function remove(link: string): string | null {
  if (isLink(link)) {
    const was = readlinkSync(link);
    unlinkSync(link);
    return was;
  }
  // A plain folder, as a copy that followed the links would leave, or nothing.
  rmSync(link, { recursive: true, force: true });
  return null;
}

function isLink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

if (import.meta.main) {
  const root = resolve(import.meta.dirname, '..');
  let relinked: Relinked[];
  try {
    relinked = linkWorkspaces(root);
  } catch (caught) {
    console.error(`link-workspaces: ${(caught as Error).message}`);
    process.exit(1);
  }
  for (const { name, was } of relinked) {
    const before = was ? ` (it pointed at ${was})` : '';
    console.log(`link-workspaces: pointed node_modules/${name} at this checkout${before}`);
  }
}
