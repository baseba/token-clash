import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DeployVersion } from '../platform/http/deploy-version.js';
import { PUBLIC_DIR, SHARED_DIR, WEB_DIST_DIR } from '../shared/paths.js';
import { cacheFor, WebAssets } from './web-assets.js';

const IMMUTABLE = 'public, max-age=31536000, immutable';
const deployVersion = new DeployVersion();
const assets = new WebAssets(deployVersion);

test('a trainer sprite asked for with the current version is cached for good, recolors too', () => {
  assert.equal(cacheFor('trainers/red.png', true), IMMUTABLE);
  assert.equal(cacheFor('trainers/red_charizard_shiny.png', true), IMMUTABLE);
});

test('a trainer sprite asked for with another version or none is not cached for good, since it may be stale', () => {
  assert.equal(cacheFor('trainers/red.png', false), 'public, max-age=86400');
  assert.equal(cacheFor('trainers/red_charizard.png', false), 'no-cache');
  assert.equal(cacheFor('trainers/faces.json', true), 'no-cache');
});

test('overworld sprites and the Tower tiles are cached for good with the current version, like trainers', () => {
  assert.equal(cacheFor('overworlds/red.png', true), IMMUTABLE);
  assert.equal(cacheFor('tiles/tower.png', true), IMMUTABLE);
  assert.equal(cacheFor('animated/658-front.png', true), IMMUTABLE);
  assert.equal(cacheFor('animated/658-front.png', false), 'public, max-age=86400');
  assert.equal(cacheFor('animated/index.json', true), 'no-cache');
  assert.equal(cacheFor('tiles/tower.png', false), 'public, max-age=86400');
});

test('the battle animations and the sound manifests are cached for good only with the current version, and the Ball pictures keep revalidating', () => {
  assert.equal(cacheFor('anims/thunderbolt.json', true), IMMUTABLE);
  assert.equal(cacheFor('sfx/moves/moves.json', true), IMMUTABLE);
  assert.equal(cacheFor('music/loops.json', true), IMMUTABLE);
  assert.equal(cacheFor('anims/thunderbolt.json', false), 'no-cache');
  assert.equal(cacheFor('anims/ui/pb.png', true), 'no-cache');
});

test('code always revalidates and the upstream manifests are cached for good', () => {
  assert.equal(cacheFor('fx.js', true), 'no-cache');
  assert.equal(cacheFor('upstream/sprites.json', false), IMMUTABLE);
});

test('an app icon is cached for good only when asked for with the current version', () => {
  assert.equal(cacheFor('icons/token-ball-192.png', true), IMMUTABLE);
  assert.equal(cacheFor('icons/token-ball-192.png', false), 'public, max-age=86400');
});

test('a shared module is served from shared/ under /shared/, revalidated and pinned to the deploy version', async () => {
  const asset = await assets.read('/shared/music.js', deployVersion.value);
  assert.ok(asset);
  assert.equal(asset.type, 'text/javascript; charset=utf-8');
  assert.equal(asset.cache, 'no-cache');
  const source = readFileSync(join(SHARED_DIR, 'music.js'), 'utf8');
  assert.match(source, /\?v=dev'/);
  assert.equal(asset.body, source.replaceAll('?v=dev', `?v=${deployVersion.value}`));
});

test('only the JavaScript files of shared/ are served under /shared/, and no path climbs out of it', async () => {
  for (const path of ['/shared/../package.json', '/shared/../../package.json', '/shared/..%2fpackage.json', '/shared/%2e%2e/package.json', '/shared/../src/main.ts', '/shared/..\\package.json', '/shared/sub/types.js', '/shared/types.ts', '/shared/']) {
    assert.equal(await assets.read(path), null, path);
  }
});

test('the page is the Vite build of web/, revalidated and pinned to the deploy version', async () => {
  const asset = await assets.read('/', deployVersion.value);
  assert.ok(asset);
  assert.equal(asset.type, 'text/html; charset=utf-8');
  assert.equal(asset.cache, 'no-cache');
  const built = readFileSync(join(WEB_DIST_DIR, 'index.html'), 'utf8');
  assert.match(built, /src="\/assets\/[\w-]+\.js"/);
  assert.equal(asset.body, built.replaceAll('?v=dev', `?v=${deployVersion.value}`));
});

test('a hashed bundle of the Vite build is served as built and cached for good, whatever version is asked for', async () => {
  const bundle = readdirSync(join(WEB_DIST_DIR, 'assets')).find((name) => name.endsWith('.js'));
  assert.ok(bundle);
  const asset = await assets.read(`/assets/${bundle}`);
  assert.ok(asset);
  assert.equal(asset.type, 'text/javascript; charset=utf-8');
  assert.equal(asset.cache, IMMUTABLE);
  assert.deepEqual(asset.body, readFileSync(join(WEB_DIST_DIR, 'assets', bundle)));
});

test('a file the Vite build does not have comes from public/, like a battle effects module and the stylesheet', async () => {
  const effects = await assets.read('/fx.js', deployVersion.value);
  assert.ok(effects);
  assert.equal(effects.cache, 'no-cache');
  assert.equal(effects.body, readFileSync(join(PUBLIC_DIR, 'fx.js'), 'utf8').replaceAll('?v=dev', `?v=${deployVersion.value}`));
  const style = await assets.read('/style.css');
  assert.ok(style);
  assert.equal(style.type, 'text/css; charset=utf-8');
});

test('a bundle missing from the Vite build is not found, and no path climbs out of dist/web/', async () => {
  for (const path of ['/assets/missing.js', '/assets/../../package.json', '/assets/%2e%2e/index.html']) {
    assert.equal(await assets.read(path), null, path);
  }
});
