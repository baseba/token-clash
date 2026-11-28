import { untrack } from 'solid-js';
import { api, ApiError, setToken, token } from '../api/client.ts';
import type { MonView } from '../lib/mon.ts';
import { createLive } from './live.ts';

export interface RosterMon extends MonView {
  uid: string;
}

export interface Me {
  id: string;
  name: string;
  avatar: string;
  frame?: string | null;
  wins: number;
  losses: number;
  hasPassword: boolean;
  rosterSize: number;
  shinies: number;
  totalTokens: number;
  team: string[];
  aiLevels: string[];
  roster: RosterMon[];
}

const KEY_FRAGMENT = '#key=';
const VALID_KEY = /^[A-Za-z0-9_-]{20,100}$/;

const [me, setMe] = createLive<Me | null>(null);
const [checked, setChecked] = createLive(false);

export { me, setMe, token };

export const signedOut = (): boolean => !token() || (checked() && !me());

export const sessionKnown = (): boolean => Boolean(me()) || signedOut();

export function rememberSession(sessionToken: string): void {
  setToken(sessionToken);
}

export function forgetSession(): void {
  setToken(null);
  setMe(null);
}

export async function loadMe(): Promise<void> {
  if (!untrack(token)) return;
  try {
    setMe((await api<{ me: Me }>('/api/me')).me);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) forgetSession();
  } finally {
    setChecked(true);
  }
}

export function takeKeyFromFragment(): void {
  if (!location.hash.startsWith(KEY_FRAGMENT)) return;
  const key = location.hash.slice(KEY_FRAGMENT.length);
  if (VALID_KEY.test(key)) rememberSession(key);
  history.replaceState(null, '', location.pathname + location.search);
}
