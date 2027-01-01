import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/*
 * pnpm runs a dependency's install scripts only when `allowBuilds` in
 * pnpm-workspace.yaml says so (#526). The built-in database and the Prisma
 * client come from such scripts. The lockfile does not say which packages have
 * one, so an unreviewed newcomer is `strictDepBuilds`' to catch: it fails the
 * install itself.
 */

const ROOT = join(__dirname, '..');
const read = (file: string): string => readFileSync(join(ROOT, file), 'utf8').replaceAll('\r\n', '\n');
const workspace = read('pnpm-workspace.yaml');
const block = /^allowBuilds:\n((?: {2}.*\n?)+)/m.exec(workspace)?.[1] ?? '';
const allowBuilds = new Map([...block.matchAll(/^ {2}'?([^':\s]+)'?: (true|false)$/gm)].map((m) => [m[1]!, m[2] === 'true']));
/** Every package the lockfile holds, by name: `  '@prisma/client@6.19.3':` → `@prisma/client`. */
const locked = new Set([...read('pnpm-lock.yaml').matchAll(/^ {2}'?(@?[^@'\s]+)@[^'\s]+'?:/gm)].map((m) => m[1]!));

test('a dependency whose install scripts nobody reviewed fails the install', () => {
  assert.match(workspace, /^strictDepBuilds: true$/m);
});

test('the scripts pnpm start depends on are allowed', () => {
  for (const name of ['prisma', '@prisma/client', '@prisma/engines']) assert.equal(allowBuilds.get(name), true, name);
  const postgres = [...locked].filter((n) => n.startsWith('@embedded-postgres/'));
  assert.ok(postgres.length > 0);
  for (const name of postgres) assert.equal(allowBuilds.get(name), true, name);
});

test('an install writes the Prisma client again when only the schema changed, as an update does', () => {
  assert.match(workspace, /^optimisticRepeatInstall: false$/m);
});

test('the list names no package the lockfile no longer has', () => {
  for (const name of allowBuilds.keys()) assert.ok(locked.has(name), `${name} is not installed any more`);
});
