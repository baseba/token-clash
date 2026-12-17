import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { DeployVersion, versionedFiles } from './deploy-version.js';
import { PROJECT_ROOT, PUBLIC_DIR } from '../../shared/paths.js';

test('the deploy version is ten hex characters, the same for every reader of the same files', () => {
  const version = new DeployVersion().value;
  assert.match(version, /^[0-9a-f]{10}$/);
  assert.equal(new DeployVersion().value, version);
});

test('the deploy version covers the shared modules the browser loads, beside the files of public/', () => {
  const files = versionedFiles().map((file) => relative(PROJECT_ROOT, file));
  assert.ok(files.includes(join('public', 'fx.js')));
  assert.ok(files.includes(join('shared', 'upstream.js')));
  assert.ok(files.includes(join('shared', 'music.js')));
});

test('the deploy version covers the Vite build of web/, its page and its hashed bundles', () => {
  const files = versionedFiles().map((file) => relative(PROJECT_ROOT, file));
  assert.ok(files.includes(join('dist', 'web', 'index.html')));
  assert.ok(files.some((file) => file.startsWith(join('dist', 'web', 'assets') + sep) && file.endsWith('.js')));
});

test('the deploy version covers the battle animations and the sound manifests the browser asks for with it', { skip: !existsSync(join(PUBLIC_DIR, 'anims')) ? 'corre npm run anims para bajar las animaciones' : false }, () => {
  const files = versionedFiles().map((file) => relative(PROJECT_ROOT, file));
  assert.ok(files.includes(join('public', 'anims', 'thunderbolt.json')));
  assert.ok(files.includes(join('public', 'sfx', 'moves', 'moves.json')));
  assert.ok(files.includes(join('public', 'music', 'loops.json')));
  assert.ok(!files.some((file) => file.startsWith(join('public', 'anims', 'ui') + sep)));
});
