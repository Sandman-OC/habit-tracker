// Renders scripts/icon.svg into the PNG icons the manifest and iOS ask for.
// Run with: node scripts/make-icons.ts (needs Playwright's WebKit installed).
import { webkit } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const here = import.meta.dirname;
const svg = readFileSync(join(here, 'icon.svg'), 'utf8');
const out = join(here, '..', 'public');

// The maskable icon keeps its artwork inside the middle 80%, the safe zone
// Android and Chrome may crop to any shape; iOS rounds the corners itself.
const icons = [
  { file: 'apple-touch-icon.png', size: 180, inset: 0 },
  { file: 'icon-192.png', size: 192, inset: 0 },
  { file: 'icon-512.png', size: 512, inset: 0 },
  { file: 'icon-maskable-512.png', size: 512, inset: 0.1 },
];

const browser = await webkit.launch();
for (const icon of icons) {
  const page = await browser.newPage({ viewport: { width: icon.size, height: icon.size } });
  const pad = icon.size * icon.inset;
  await page.setContent(
    `<body style="margin:0;background:#0b0710"><div style="padding:${pad}px;width:${icon.size}px;height:${icon.size}px;box-sizing:border-box">${svg.replace('<svg ', '<svg width="100%" height="100%" ')}</div></body>`,
  );
  await page.screenshot({ path: join(out, icon.file) });
  await page.close();
}
await browser.close();
