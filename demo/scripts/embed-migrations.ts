// Writes src/migrations.generated.ts: every server migration's SQL as a
// string. A Worker cannot read a folder at run time, and this way a new
// migration reaches the demo with no list to keep in step. Wrangler runs it
// before each build (wrangler.jsonc's build.command); typecheck runs it too.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readMigrations } from '../../server/src/db.ts';

const files = readMigrations().sort((a, b) => a.version - b.version);
const out = join(import.meta.dirname, '..', 'src', 'migrations.generated.ts');
writeFileSync(
  out,
  `// Made by demo/scripts/embed-migrations.ts from server/migrations; do not edit.\n` +
    `import type { MigrationFile } from '../../server/src/migrations.ts';\n\n` +
    `export const MIGRATIONS: readonly MigrationFile[] = ${JSON.stringify(files, null, 2)};\n`,
);
