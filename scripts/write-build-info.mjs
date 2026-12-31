#!/usr/bin/env node
/**
 * Write build-info.json for the current release (version + UTC build time).
 * Used by stage-electron-app.sh so the Settings page matches the installer.
 *
 * Env:
 *   KARAOKEJ_VERSION   — override version (default: apps/desktop/package.json)
 *   KARAOKEJ_BUILT_AT  — override ISO timestamp (default: now UTC)
 *
 * Args: optional output paths (default: dist/electron-app/build-info.json when that dir exists)
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const desktopPkg = JSON.parse(
  readFileSync(join(root, 'apps/desktop/package.json'), 'utf8'),
);

const version = (process.env.KARAOKEJ_VERSION || desktopPkg.version || '').trim();
if (!version) {
  console.error('Cannot resolve Karaokej version');
  process.exit(1);
}

const builtAt = (
  process.env.KARAOKEJ_BUILT_AT || new Date().toISOString()
).trim();

const info = { version, builtAt };
const json = `${JSON.stringify(info, null, 2)}\n`;

const outputs = process.argv.slice(2);
if (outputs.length === 0) {
  const staged = join(root, 'dist/electron-app/build-info.json');
  if (existsSync(dirname(staged))) {
    outputs.push(staged);
  } else {
    outputs.push(join(root, 'build-info.json'));
  }
}

for (const out of outputs) {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, json);
  console.error(`Wrote ${out}`);
}

process.stdout.write(JSON.stringify(info));
