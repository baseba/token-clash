import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createMemo, createRoot, flush } from 'solid-js';
import { canSignInElsewhere, forgetSession, loadMe, me, rememberSession, setMe, takeKeyFromFragment, token } from './session.ts';

const KEY = 'abcdefghijklmnopqrstuvwxyz012345';
const ASH = { id: 'u1', name: 'Ash', avatar: 'youngster_m', frame: null, wins: 3, losses: 1, hasPassword: false, rosterSize: 6, shinies: 0, totalTokens: 0, team: [], aiLevels: [], roster: [] };

function answering(status: number, body: unknown) {
  const fetch = vi.fn(async (_path: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

beforeEach(() => {
  forgetSession();
  window.history.replaceState(null, '', '/');
});
afterEach(() => vi.unstubAllGlobals());

test('a #key= link signs in with that key and leaves the address without it', () => {
  window.history.replaceState(null, '', `/coleccion?p=1#key=${KEY}`);
  takeKeyFromFragment();
  expect(token()).toBe(KEY);
  expect(localStorage.getItem('tc_token')).toBe(KEY);
  expect(window.location.pathname + window.location.search + window.location.hash).toBe('/coleccion?p=1');
});

test('a malformed #key= is dropped from the address without signing in', () => {
  window.history.replaceState(null, '', '/#key=short');
  takeKeyFromFragment();
  expect(token()).toBeNull();
  expect(window.location.hash).toBe('');
});

test('loadMe asks /api/me with the session token and keeps who answered', async () => {
  const fetch = answering(200, { me: ASH });
  rememberSession(KEY);
  await loadMe();
  expect(fetch.mock.calls[0][0]).toBe('/api/me');
  expect(new Headers(fetch.mock.calls[0][1]?.headers).get('Authorization')).toBe(`Bearer ${KEY}`);
  expect(me()).toEqual(ASH);
});

test('loadMe with a token the server no longer knows signs out', async () => {
  answering(401, { error: 'Sesión vencida' });
  rememberSession(KEY);
  setMe(ASH);
  await loadMe();
  expect(token()).toBeNull();
  expect(me()).toBeNull();
  expect(localStorage.getItem('tc_token')).toBeNull();
});

test('loadMe without a session does not call the server', async () => {
  const fetch = answering(200, { me: ASH });
  await loadMe();
  expect(fetch).not.toHaveBeenCalled();
});

test('a write is visible at once to the legacy code that made it, and to the views after the flush', () => {
  const shownName = createRoot(() => createMemo(() => me()?.name ?? 'nadie'));
  setMe(ASH);
  expect(me()?.name).toBe('Ash');
  flush();
  expect(shownName()).toBe('Ash');
  forgetSession();
  expect(me()).toBeNull();
  flush();
  expect(shownName()).toBe('nadie');
});

test('a password or a linked GitHub lets a trainer sign in from another device', () => {
  expect(canSignInElsewhere(ASH)).toBe(false);
  expect(canSignInElsewhere({ ...ASH, github: null })).toBe(false);
  expect(canSignInElsewhere({ ...ASH, github: 'ash-ketchum' })).toBe(true);
  expect(canSignInElsewhere({ ...ASH, hasPassword: true })).toBe(true);
  expect(canSignInElsewhere(null)).toBe(false);
});
