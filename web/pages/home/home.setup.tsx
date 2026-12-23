import { render } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { createRouter, useLocation } from '@solidjs/router';
import { vi } from 'vitest';
import type { Me, RosterMon } from '../../auth/session.ts';

export const KEY = 'abcdefghijklmnopqrstuvwxyz012345';

export const settle = async () => {
  flush();
  await new Promise((resolve) => setTimeout(resolve, 0));
  flush();
};

export const rosterMon = (uid: string, name: string, extra: Partial<RosterMon> = {}): RosterMon => ({
  uid,
  speciesId: Number(uid) || 0,
  dex: extra.speciesId ?? (Number(uid) || 0),
  species: extra.dex ?? extra.speciesId ?? (Number(uid) || 0),
  name,
  speciesName: name,
  sprite: uid,
  shiny: false,
  rarity: 'common',
  level: 50,
  types: ['fire'],
  gender: null,
  abilityInfo: null,
  stats: { hp: 1, atk: 1, def: 1, satk: 1, sdef: 1, spd: 1 },
  ...extra,
});

export const trainer = (extra: Partial<Me> = {}): Me => ({
  id: 'u1',
  name: 'Ash',
  avatar: 'red',
  frame: null,
  wins: 3,
  losses: 1,
  hasPassword: true,
  rosterSize: 120,
  shinies: 3,
  totalTokens: 9_000_000,
  team: ['6', '25'],
  aiLevels: ['easy', 'mid', 'hard', 'veryhard'],
  roster: [rosterMon('25', 'Pikachu', { types: ['electric'], gender: 'male' }), rosterMon('6', 'Charizard', { shiny: true, types: ['fire', 'flying'] })],
  ...extra,
});

export interface Sent {
  path: string;
  method: string;
  body: unknown;
}

export function answering(routes: Record<string, (body: unknown) => unknown>) {
  const sent: Sent[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      const request = { path, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined };
      sent.push(request);
      const answer = routes[`${request.method} ${path}`];
      if (!answer) return new Response(JSON.stringify({ error: 'No encontrado' }), { status: 404 });
      try {
        return new Response(JSON.stringify(await answer(request.body)));
      } catch (failure) {
        return new Response(JSON.stringify({ error: (failure as Error).message }), { status: 409 });
      }
    }),
  );
  return sent;
}

export class FakeSocket {
  static opened: FakeSocket[] = [];
  readonly sent: unknown[] = [];
  readyState = 0;
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.opened.push(this);
  }

  send(data: string) {
    this.sent.push(JSON.parse(data));
  }

  close() {
    this.closed = true;
    this.readyState = 3;
  }

  open() {
    this.readyState = 1;
    this.onopen?.();
  }

  receive(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }

  drop() {
    this.readyState = 3;
    this.onclose?.();
  }
}

export async function mountAt(url: string, page: () => JSX.Element) {
  window.history.replaceState(null, '', url);
  const Router = createRouter({
    routes: [
      { path: '/', component: page },
      { path: '*path', component: () => <p class="elsewhere">{useLocation().pathname + useLocation().search}</p> },
    ],
    explicitLinks: true,
    scrollRestoration: false,
  });
  const view = render(() => <Router>{(route) => <main id="app">{route.children}</main>}</Router>);
  await settle();
  const main = view.container.querySelector<HTMLElement>('main#app')!;
  return { view, main, elsewhere: () => main.querySelector('.elsewhere')?.textContent ?? null };
}
