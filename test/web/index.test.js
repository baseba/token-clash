import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { duelPreview, withLinkPreview } from '../../dist/src/web/link-preview.js';

const ROOT = new URL('../../', import.meta.url);
const PUBLIC = new URL('public/', ROOT);
const PAGE = 'https://token-clash.test/';
const html = readFileSync(new URL('dist/web/index.html', ROOT), 'utf8');
const BUNDLE_DIR = new URL('dist/web/assets/', ROOT);
const bundle = readdirSync(BUNDLE_DIR).filter((name) => name.endsWith('.js')).map((name) => readFileSync(new URL(name, BUNDLE_DIR), 'utf8')).join('\n');
const servedByBundle = [...new Set([...bundle.matchAll(/[`'"](\/(?:shared\/)?[\w-]+\.js)[`'"]/g)].map((match) => `${match[1]}?v=dev`))];
const linkHrefs = (rel) => [...html.matchAll(new RegExp(`<link rel="${rel}"[^>]*href="([^"]+)"`, 'g'))].map((match) => match[1]);
const fileServedAt = (path) => new URL(`.${path}`, path.startsWith('/shared/') ? ROOT : PUBLIC);

function importGraph(entry) {
  const seen = new Set();
  const visit = (url) => {
    const source = readFileSync(fileServedAt(url.pathname), 'utf8');
    for (const [, specifier] of source.matchAll(/^import [^;]+ from '([^']+)';$/gm)) {
      const imported = new URL(specifier, url);
      if (seen.has(imported.href)) continue;
      seen.add(imported.href);
      visit(imported);
    }
  };
  visit(new URL(entry, PAGE));
  return [...seen].map((href) => href.slice(PAGE.length - 1));
}

test('the built page loads the theme boot script before its Solid bundle, both external, and keeps no inline script or style, so the CSP holds', () => {
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  assert.deepEqual(
    scripts.map(([, attributes, body]) => ({ src: /\bsrc="([^"]+)"/.exec(attributes)?.[1].replace(/^\/assets\/[\w-]+\.js$/, 'bundle'), module: /\btype="module"/.test(attributes), body: body.trim() })),
    [
      { src: '/theme-boot.js?v=dev', module: false, body: '' },
      { src: 'bundle', module: true, body: '' },
    ],
  );
  assert.doesNotMatch(html, /<style\b|\sstyle="/);
});

test('the built page mounts Solid on #solid-root', () => {
  assert.match(html, /<body>\s*<div id="solid-root">/);
});

test('#solid-root adds no box of its own, so the layout keeps #app, the header and the footer as direct children of body', () => {
  assert.match(readFileSync(new URL('style.css', PUBLIC), 'utf8'), /^#solid-root \{ display: contents; \}$/m);
});

test('the Solid bundle loads public/ and shared/ modules from the URL the server versions, never a copy baked into the immutable bundle', () => {
  assert.ok(servedByBundle.includes('/shared/music.js?v=dev'));
  assert.ok(servedByBundle.includes('/shared/creature.js?v=dev'));
  assert.doesNotMatch(bundle, /\?v=dev/);
  assert.doesNotMatch(bundle, /cdn\.jsdelivr\.net/);
});

test('the built page preloads every module the bundle loads from public/ or shared/ and every module they import, at the URL the browser asks for, and nothing else', () => {
  const preloaded = linkHrefs('modulepreload').filter((href) => !href.startsWith('/assets/'));
  assert.ok(preloaded.includes('/shared/upstream.js?v=dev'));
  assert.ok(!preloaded.some((href) => href.startsWith('/app.js')));
  assert.ok(!servedByBundle.some((href) => href.startsWith('/app.js')));
  assert.deepEqual(preloaded.toSorted(), [...new Set(servedByBundle.flatMap((entry) => [entry, ...importGraph(entry)]))].toSorted());
});

test('the built page preloads the manifests the first paint waits for, at the URLs that fetch them', async () => {
  const requested = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    requested.push(url);
    return new Response('{}');
  };
  try {
    const { loadSprites } = await import('../../shared/creature.js');
    await loadSprites();
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.match(bundle, /fetch\([\w$]+\([`'"]\/trainers\/faces\.json[`'"]\)\)/, 'the bundle fetches the faces at their served URL, the one the page preloads');
  assert.deepEqual(linkHrefs('preload'), [...requested, '/trainers/faces.json?v=dev']);
});

test('a shared battle link gets its preview tags in the built page: title, description and Open Graph', () => {
  const preview = duelPreview({ open: true, mode: 'team', visibility: 'private', host: { name: 'Blue', avatar: 'blue' }, partySize: 6 });
  const image = { url: 'https://token-clash.test/og/b/abcd.png?v=1', type: 'image/png', width: 1200, height: 630 };
  const shared = withLinkPreview(html, preview, 'https://token-clash.test/b/abcd', image);
  assert.match(shared, /<html lang="es" itemscope itemtype="https:\/\/schema\.org\/WebPage">/);
  assert.match(shared, /<title>Blue te desafía a una batalla · Token Clash<\/title>/);
  assert.match(shared, /<meta name="description" content="Batalla con tu equipo: [^"]+">\n {2}<link rel="canonical" href="https:\/\/token-clash\.test\/b\/abcd">/);
  assert.match(shared, /<meta property="og:image" content="https:\/\/token-clash\.test\/og\/b\/abcd\.png\?v=1">/);
  assert.equal(shared.match(/<meta name="description"/g)?.length, 1);
});
