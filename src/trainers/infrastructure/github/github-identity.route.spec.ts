import { test } from 'node:test';
import assert from 'node:assert/strict';
import { githubIdentityRoute } from './github-identity.route.js';

const VERIFIER = 'v'.repeat(43);
const GRANT = { code: 'the-code', codeVerifier: VERIFIER, redirectUri: 'https://clash.example.com/auth/github/callback' };
const quiet = { warn: () => {} };

interface Call {
  url: string;
  init: RequestInit;
}

function fakeGithub({ token = { access_token: 'gho_secret' } as unknown, tokenStatus = 200, user = { id: 583231, login: 'octocat', name: 'The Octocat' } as unknown, userStatus = 200 } = {}) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const [status, body] = url.endsWith('/access_token') ? [tokenStatus, token] : [userStatus, user];
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  return { calls, fetchImpl };
}

const ask = (fetchImpl: typeof fetch, body: unknown = GRANT, log: Pick<Console, 'warn'> = quiet) =>
  githubIdentityRoute({ clientId: 'client-1', clientSecret: 'secret-1\n', fetchImpl, log }).forward(Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)));

test('trades the code and verifier for a token with the app secret, reads the user and returns only its id and login', async () => {
  const github = fakeGithub();
  assert.deepEqual(await ask(github.fetchImpl), { status: 200, body: { id: 583231, login: 'octocat' } });
  const [exchange, profile] = github.calls;
  assert.equal(exchange.url, 'https://github.com/login/oauth/access_token');
  assert.equal(exchange.init.method, 'POST');
  assert.equal(exchange.init.redirect, 'error');
  assert.equal((exchange.init.headers as Record<string, string>).Accept, 'application/json');
  assert.deepEqual(Object.fromEntries(exchange.init.body as URLSearchParams), { client_id: 'client-1', client_secret: 'secret-1', code: 'the-code', code_verifier: VERIFIER, redirect_uri: GRANT.redirectUri });
  assert.equal(profile.url, 'https://api.github.com/user');
  assert.equal(profile.init.redirect, 'error');
  assert.equal((profile.init.headers as Record<string, string>).Authorization, 'Bearer gho_secret');
});

test('a code GitHub refuses is a 401, and nothing asks for the user', async () => {
  const github = fakeGithub({ token: { error: 'bad_verification_code', error_description: 'The code passed is incorrect or expired.' } });
  assert.deepEqual(await ask(github.fetchImpl), { status: 401, body: { error: 'rejected' } });
  assert.equal(github.calls.length, 1);
});

test('GitHub refusing the app itself is a 502 the operator sees in the log, without the code or the secret', async () => {
  for (const error of ['incorrect_client_credentials', 'redirect_uri_mismatch']) {
    const warnings: string[] = [];
    const github = fakeGithub({ token: { error } });
    assert.deepEqual(await ask(github.fetchImpl, GRANT, { warn: (line: string) => warnings.push(line) }), { status: 502, body: { error: 'upstream' } });
    assert.equal(github.calls.length, 1);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], new RegExp(error));
    assert.doesNotMatch(warnings[0], /the-code|secret-1|vvvv/);
  }
});

test('a request without a well-formed code, verifier and redirect never reaches GitHub', async () => {
  const github = fakeGithub();
  for (const body of ['not json', {}, { ...GRANT, codeVerifier: 'short' }, { ...GRANT, redirectUri: 'nope' }, { ...GRANT, code: '' }]) assert.equal((await ask(github.fetchImpl, body)).status, 400, JSON.stringify(body));
  assert.equal(github.calls.length, 0);
});

test('GitHub failing or answering something unexpected is a 502', async () => {
  assert.equal((await ask(fakeGithub({ tokenStatus: 500 }).fetchImpl)).status, 502);
  assert.equal((await ask(fakeGithub({ token: { nothing: true } }).fetchImpl)).status, 502);
  assert.equal((await ask(fakeGithub({ userStatus: 401 }).fetchImpl)).status, 502);
  assert.equal((await ask(fakeGithub({ user: { id: 'x', login: 'octocat' } }).fetchImpl)).status, 502);
});

test('refuses to start without both the client id and the secret', () => {
  assert.throws(() => githubIdentityRoute({ clientId: 'client-1' }), /GITHUB_CLIENT_SECRET/);
  assert.throws(() => githubIdentityRoute({ clientId: ' ', clientSecret: 'secret-1' }), /GITHUB_CLIENT_ID/);
});
