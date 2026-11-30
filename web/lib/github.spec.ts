import { afterEach, expect, test, vi } from 'vitest';
import { setMe } from '../state/session.ts';
import { trainer } from '../pages/home/home.setup.tsx';
import { githubAvailable, goToGithub, poketokenbarReturn, takeGithubReturn } from './github.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

const sha256url = async (text: string) => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

test('going to GitHub keeps a fresh state and verifier in this tab and sends only their S256 challenge', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ clientId: 'client-1' }))));
  githubAvailable();
  await vi.waitFor(() => expect(githubAvailable()).toBe('client-1'));
  const assign = vi.fn();
  vi.stubGlobal('location', { origin: 'https://clash.example.com', assign });
  setMe(trainer());
  await goToGithub('link');
  const url = new URL(assign.mock.calls[0][0]);
  const pending = JSON.parse(sessionStorage.getItem('tc_github')!);
  expect(url.origin + url.pathname).toBe('https://github.com/login/oauth/authorize');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    client_id: 'client-1',
    redirect_uri: 'https://clash.example.com/auth/github/callback',
    state: pending.state,
    code_challenge: await sha256url(pending.verifier),
    code_challenge_method: 'S256',
  });
  expect(pending.intent).toBe('link');
  expect(pending.trainerId, 'the tab remembers who asked to link').toBe('u1');
  expect(pending.verifier).toMatch(/^[\w-]{43}$/);
  expect(url.searchParams.has('scope')).toBe(false);

  expect(takeGithubReturn(`?code=c&state=${pending.state}`)).toEqual({ ok: true, intent: 'link', code: 'c', codeVerifier: pending.verifier, trainerId: 'u1' });
  expect(takeGithubReturn(`?code=c&state=${pending.state}`).ok, 'a state works once').toBe(false);
});

test('the GitHub probe asks again after a network failure, but a 404 means this server has no GitHub', async () => {
  vi.resetModules();
  const fresh = await import('./github.ts');
  const fetchMock = vi.fn(async (): Promise<Response> => {
    throw new TypeError('offline');
  });
  vi.stubGlobal('fetch', fetchMock);
  fresh.githubAvailable();
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  await new Promise((resolve) => setTimeout(resolve, 0));
  fetchMock.mockImplementation(async () => new Response(JSON.stringify({ error: 'No encontrado' }), { status: 404 }));
  fresh.githubAvailable();
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(fresh.githubAvailable()).toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test('a GitHub return that PokeTokenBar started goes back to the app with the exact query, and any other stays on the web', () => {
  const query = 'code=c%2B1&state=poketokenbar.AbC-_9';
  expect(poketokenbarReturn(`?${query}`)).toBe(`tokenclash-poketokenbar://github?${query}`);
  expect(poketokenbarReturn('?error=access_denied&state=poketokenbar.AbC')).toBe('tokenclash-poketokenbar://github?error=access_denied&state=poketokenbar.AbC');
  expect(poketokenbarReturn('?code=c&state=state-1')).toBeNull();
  expect(poketokenbarReturn('?code=c&state=xpoketokenbar.AbC')).toBeNull();
  expect(poketokenbarReturn('?code=c')).toBeNull();
});
