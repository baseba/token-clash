import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { AppConfig } from '../../../platform/config/app-config.js';
import { DomainError } from '../../../shared/domain/errors.js';
import { GithubIdentityClient } from './github-identity.client.js';

const requests: unknown[] = [];
let answer: { status: number; body: unknown } = { status: 200, body: { id: 9, login: 'ana' } };
const proxy = createServer((req, res) => {
  let raw = '';
  req.on('data', (chunk) => (raw += chunk));
  req.on('end', () => {
    requests.push(JSON.parse(raw));
    res.writeHead(answer.status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(answer.body));
  });
});
let identityUrl: string;
const GRANT = { code: 'c0de', codeVerifier: 'v'.repeat(43), origin: 'http://localhost:5173' };

before(async () => {
  await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve));
  identityUrl = `http://127.0.0.1:${(proxy.address() as AddressInfo).port}/github/identify`;
});
after(() => proxy.close());

const client = (env: Record<string, string> = {}) => new GithubIdentityClient(AppConfig.fromEnv({ GITHUB_CLIENT_ID: 'client-1', GITHUB_IDENTITY_URL: identityUrl, ...env }));
const rejection = (kind: string, message: RegExp) => (error: unknown) => error instanceof DomainError && error.kind === kind && message.test(error.message);

test('asks the proxy who the code belongs to, with the callback on the public origin', async () => {
  answer = { status: 200, body: { id: 9, login: 'ana' } };
  assert.deepEqual(await client({ PUBLIC_ORIGIN: 'https://clash.example.com' }).identify(GRANT), { id: 9, login: 'ana' });
  assert.deepEqual(requests.at(-1), { code: 'c0de', codeVerifier: GRANT.codeVerifier, redirectUri: 'https://clash.example.com/auth/github/callback' });
});

test('without a public origin, as in local development, the callback is on the origin of the request', async () => {
  await client().identify(GRANT);
  assert.equal((requests.at(-1) as { redirectUri: string }).redirectUri, 'http://localhost:5173/auth/github/callback');
});

test('a code GitHub refused is the player\'s problem; a proxy that fails or answers nonsense is the server\'s', async () => {
  answer = { status: 401, body: { error: 'rejected' } };
  await assert.rejects(client().identify(GRANT), rejection('invalid', /GitHub no confirmó/));
  answer = { status: 502, body: { error: 'upstream' } };
  await assert.rejects(client().identify(GRANT), rejection('unavailable', /GitHub no respondió/));
  answer = { status: 200, body: { login: 'ana' } };
  await assert.rejects(client().identify(GRANT), rejection('unavailable', /GitHub no respondió/));
  await assert.rejects(client({ GITHUB_IDENTITY_URL: 'http://127.0.0.1:1/github/identify' }).identify(GRANT), rejection('unavailable', /GitHub no respondió/));
});

test('a server without GitHub says so instead of calling anyone', async () => {
  const before = requests.length;
  const off = new GithubIdentityClient(AppConfig.fromEnv({}));
  await assert.rejects(off.identify(GRANT), rejection('not-found', /GitHub/));
  assert.throws(() => off.clientId, rejection('not-found', /GitHub/));
  assert.equal(requests.length, before);
  assert.equal(client().clientId, 'client-1');
});
