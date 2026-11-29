import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createEgressProxy, type EgressRoute } from './egress-proxy.js';

const echo = (path: string, upstream: string): EgressRoute => ({ path, upstream, forward: async (body) => ({ status: 200, body: { upstream, got: String(body) } }) });

test('refuses to start without a single route', () => {
  assert.throws(() => createEgressProxy([]), /JEV_API_KEY|GITHUB_CLIENT_ID/);
});

test('each POST goes to the route that owns its path, and nothing else gets out', async () => {
  const proxy = createEgressProxy([echo('/a', 'Alpha'), echo('/b', 'Beta')]);
  await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`;
  assert.deepEqual(await (await fetch(`${base}/a`, { method: 'POST', body: 'one' })).json(), { upstream: 'Alpha', got: 'one' });
  assert.deepEqual(await (await fetch(`${base}/b`, { method: 'POST', body: 'two' })).json(), { upstream: 'Beta', got: 'two' });
  assert.equal((await fetch(`${base}/a`)).status, 404);
  assert.equal((await fetch(`${base}/c`, { method: 'POST', body: '{}' })).status, 404);
  assert.equal((await fetch(`${base}/healthz`)).status, 200);
  proxy.close();
});

test('a route that cannot reach its upstream answers 502 and names it in the log', async () => {
  const warnings: string[] = [];
  const failing: EgressRoute = { path: '/down', upstream: 'Nowhere', forward: async () => Promise.reject(new TypeError('fetch failed')) };
  const proxy = createEgressProxy([failing], { log: { warn: (line: string) => warnings.push(line) } });
  await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve));
  assert.equal((await fetch(`http://127.0.0.1:${(proxy.address() as AddressInfo).port}/down`, { method: 'POST', body: '{}' })).status, 502);
  assert.deepEqual(warnings, ['egress-proxy: sin conexión con Nowhere']);
  proxy.close();
});
