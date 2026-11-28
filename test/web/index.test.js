import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { duelPreview, withLinkPreview } from '../../dist/src/web/link-preview.js';

const ROOT = new URL('../../', import.meta.url);
const PUBLIC = new URL('public/', ROOT);
const PAGE = 'https://token-clash.test/';
const LEGACY_ENTRY = '/app.js?v=dev';
const html = readFileSync(new URL('dist/web/index.html', ROOT), 'utf8');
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

test('the built page loads its Solid bundle as an external module and keeps no inline script or style, so the CSP holds', () => {
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  assert.deepEqual(scripts.map(([, attributes, body]) => ({ external: /\bsrc="\/assets\/[\w-]+\.js"/.test(attributes), body: body.trim() })), [{ external: true, body: '' }]);
  assert.doesNotMatch(html, /<style\b|\sstyle="/);
});

test('the built page preloads the legacy app and every module it imports, from public/ or shared/, at the URL the browser asks for, and nothing else', () => {
  const preloaded = linkHrefs('modulepreload').filter((href) => !href.startsWith('/assets/'));
  assert.ok(preloaded.includes('/shared/upstream.js?v=dev'));
  assert.deepEqual(preloaded.toSorted(), [LEGACY_ENTRY, ...importGraph(LEGACY_ENTRY)].toSorted());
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
  const app = readFileSync(new URL('app.js', PUBLIC), 'utf8');
  assert.match(app, /fetch\('\/trainers\/faces\.json\?v=dev'\)/, 'app.js fetches the faces at the preloaded URL');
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
