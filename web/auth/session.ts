import { untrack } from 'solid-js';
import { api, ApiError, setToken, token } from '../api/client.ts';
import type { MonView } from '../api/mon.ts';
import { createLive } from '../state/live.ts';

export interface RosterMon extends MonView {
  uid: string;
  speciesId: number;
  dex: number;
  nickname?: string | null;
}

export type EquipKind = 'ball' | 'window' | 'frame';

export interface ShopSummary {
  balance: number;
  earned: number;
  spent: number;
  recycled?: number;
  total?: number;
  updatedAt?: number | null;
  owned: string[];
  equipped: Record<EquipKind, string | null>;
}

export interface Me {
  id: string;
  name: string;
  avatar: string;
  frame?: string | null;
  wins: number;
  losses: number;
  hasPassword: boolean;
  github?: string | null;
  contributor?: boolean;
  rosterSize: number;
  shinies: number;
  totalTokens: number;
  team: string[];
  aiLevels: string[];
  roster: RosterMon[];
  shop?: ShopSummary;
}

const KEY_FRAGMENT = '#key=';
const VALID_KEY = /^[A-Za-z0-9_-]{20,100}$/;

const [me, setMe] = createLive<Me | null>(null);
const [checked, setChecked] = createLive(false);

export { me, setMe, token };

export const canSignInElsewhere = (user: Me | null | undefined): boolean => Boolean(user?.hasPassword || user?.github);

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
