import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url);
const PUBLIC = new URL('public/', ROOT);
const PAGE = 'https://token-clash.test/';
const html = readFileSync(new URL('index.html', PUBLIC), 'utf8');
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

test('the page preloads every module app.js imports, directly or not, from public/ or shared/, at the URL the browser asks for, and nothing else', () => {
  const preloaded = linkHrefs('modulepreload');
  assert.ok(preloaded.includes('/shared/upstream.js?v=dev'));
  assert.deepEqual(preloaded.toSorted(), importGraph('/app.js?v=dev').toSorted());
});

test('the page preloads the manifests the first paint waits for, at the URLs that fetch them', async () => {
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
