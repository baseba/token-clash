import { afterEach, beforeEach, expect, test } from 'vitest';
import { cleanup, render } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { createRouter, useNavigate } from '@solidjs/router';
import { forgetSession, setMe } from '../auth/session.ts';
import { Header } from './Header.tsx';

const settle = async () => {
  flush();
  await new Promise((resolve) => setTimeout(resolve, 0));
  flush();
};

async function mountHeaderAt(url: string) {
  window.history.replaceState(null, '', url);
  let navigate!: ReturnType<typeof useNavigate>;
  const Router = createRouter({ routes: [{ path: '*path', component: () => null }], explicitLinks: true, scrollRestoration: false });
  const view = render(() => (
    <Router>
      {() => {
        navigate = useNavigate();
        return <Header />;
      }}
    </Router>
  ));
  await settle();
  const tab = (nav: string) => view.container.querySelector<HTMLAnchorElement>(`.nav a[data-nav="${nav}"]`)!;
  return { view, tab, navigate: async (path: string) => { navigate(path, { scroll: false }); await settle(); } };
}

beforeEach(() => forgetSession());
afterEach(cleanup);

test('the header shows the seven tabs with their icon, label and tooltip, as links the shell follows', async () => {
  const { view } = await mountHeaderAt('/');
  const tabs = [...view.container.querySelectorAll<HTMLAnchorElement>('.nav a')];
  expect(tabs.map((tab) => [tab.getAttribute('href'), tab.dataset.nav, tab.getAttribute('aria-label'), tab.dataset.tip, tab.hasAttribute('data-link')])).toEqual([
    ['/', 'home', 'Inicio', 'Inicio', true],
    ['/coleccion', 'collection', 'Colección', 'Colección', true],
    ['/pokedex', 'pokedex', 'Pokédex', 'Pokédex', true],
    ['/perfil', 'profile', 'Perfil', 'Perfil', true],
    ['/stats', 'stats', 'Stats', 'Stats', true],
    ['/reciclaje', 'recycling', 'Reciclaje', 'Reciclaje', true],
    ['/ayuda', 'help', 'Ayuda', 'Ayuda', true],
  ]);
  expect(tabs.map((tab) => tab.querySelector('svg.glyph')?.getAttribute('class'))).toEqual(['glyph g-home', 'glyph g-ball', 'glyph g-dex', 'glyph g-cap', 'glyph g-chart', 'glyph g-recycle', 'glyph g-question']);
  expect(view.container.querySelector('a.logo[data-link]')?.getAttribute('href')).toBe('/');
});

test('the tab of the current page is marked, and only on its exact path', async () => {
  const { tab, navigate } = await mountHeaderAt('/stats?tab=tower');
  expect(tab('stats').getAttribute('aria-current')).toBe('page');
  expect(tab('home').hasAttribute('aria-current')).toBe(false);
  await navigate('/entrenador/abcd1234');
  expect(tab('stats').hasAttribute('aria-current')).toBe(false);
  await navigate('/');
  expect(tab('home').getAttribute('aria-current')).toBe('page');
});

test('the trainer bar appears on sign in with name, avatar and record, follows changes, and leaves on sign out', async () => {
  const { view } = await mountHeaderAt('/');
  const who = () => view.container.querySelector('#who')!;
  expect(who().children.length).toBe(0);
  setMe({ id: 'u1', name: 'Ash', avatar: 'youngster_m', frame: 'gold', wins: 3, losses: 1, hasPassword: false, rosterSize: 6, shinies: 0, totalTokens: 0, team: [], aiLevels: [], roster: [] });
  await settle();
  const chip = who().querySelector<HTMLAnchorElement>('a.who-chip')!;
  expect(chip.getAttribute('href')).toBe('/perfil');
  expect(chip.hasAttribute('data-link')).toBe(true);
  expect(chip.textContent).toBe('Ash');
  expect(chip.querySelector('.avatar.avatar-sm.ring-gold img.trainer-img')?.getAttribute('src')).toBe('/trainers/youngster_m.png?v=test');
  expect(who().querySelector('.chip:not(.who-chip)')?.textContent).toBe('3V · 1D');
  setMe({ id: 'u1', name: 'Ash', avatar: 'youngster_m', frame: null, wins: 4, losses: 1, hasPassword: false, rosterSize: 6, shinies: 0, totalTokens: 0, team: [], aiLevels: [], roster: [] });
  await settle();
  expect(who().querySelector('.chip .w')?.textContent).toBe('4V');
  forgetSession();
  await settle();
  expect(who().children.length).toBe(0);
});
