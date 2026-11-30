import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { CONTRIBUTOR_TIP } from '../../components/ContributorBadge.tsx';
import { forgetSession, rememberSession, setMe } from '../../state/session.ts';
import { KEY, settle } from '../home/home.setup.tsx';
import { DIRECTORY, mountStatsRoutes, statsServer, stopFollowingLinks, ashSignedIn } from './stats.setup.tsx';

beforeEach(() => {
  forgetSession();
  localStorage.clear();
  vi.stubGlobal('IntersectionObserver', class {
    observe() {}
    disconnect() {}
  });
});
afterEach(() => {
  stopFollowingLinks();
  cleanup();
  vi.unstubAllGlobals();
});

async function mountSearch() {
  const mounted = await mountStatsRoutes('/stats');
  await settle();
  const input = mounted.main.querySelector<HTMLInputElement>('#trainer-search')!;
  const results = mounted.main.querySelector<HTMLUListElement>('#trainer-search-results')!;
  return {
    ...mounted,
    input,
    results,
    links: () => [...results.querySelectorAll<HTMLAnchorElement>('a.trainer-result')],
    type: async (text: string) => {
      input.value = text;
      fireEvent.input(input);
      await settle();
      await settle();
    },
  };
}

test('the search card labels its input, which controls a hidden result list until you type', async () => {
  statsServer();
  const { main, input, results } = await mountSearch();
  const label = main.querySelector('.card.trainer-search label[for="trainer-search"]');
  expect(label?.textContent?.trim()).toBe('Buscar entrenador Abre el perfil de cualquier jugador');
  expect(input.type).toBe('search');
  expect(input.placeholder).toBe('Escribe un nombre');
  expect(input.getAttribute('autocomplete')).toBe('off');
  expect(input.getAttribute('aria-controls')).toBe('trainer-search-results');
  expect(results.hidden).toBe(true);
});

test('typing lists the matching trainers with their avatar, frame and record, and marks you', async () => {
  setMe(ashSignedIn());
  rememberSession(KEY);
  statsServer();
  const { results, links, type } = await mountSearch();
  await type('a');
  expect(results.hidden).toBe(false);
  expect(links().map((link) => link.querySelector('b')?.textContent)).toEqual(['Ángela', 'Ash', 'Brandon']);
  expect(links().map((link) => link.getAttribute('href'))).toEqual(['/entrenador/angela', '/entrenador/ash01', '/entrenador/brandon']);
  expect(links()[0].querySelector('.avatar.avatar-sm')?.classList.contains('ring-gold')).toBe(true);
  expect(links()[0].querySelector('.record')?.textContent).toBe('0V 2D');
  expect(links().map((link) => link.querySelector('.chip.match-you')?.textContent ?? null)).toEqual([null, 'Tú', null]);
  expect(links().map((link) => link.querySelector('.chip.contributor')?.textContent ?? null)).toEqual([null, null, 'Contributor']);
  expect(links()[2].querySelector('.chip.contributor')?.getAttribute('data-tip')).toBe(CONTRIBUTOR_TIP);
});

test('a search with no match says nobody has that name, and clearing the box hides the list', async () => {
  statsServer();
  const { results, type } = await mountSearch();
  await type('  Zapdos ');
  expect(results.querySelector('li.muted.trainer-none')?.textContent).toBe('Nadie se llama «Zapdos».');
  await type('   ');
  expect(results.hidden).toBe(true);
});

test('the directory loads once on focus and serves every later search', async () => {
  const sent = statsServer();
  const { input, links, type } = await mountSearch();
  fireEvent.focus(input);
  await type('br');
  await type('mis');
  expect(links().map((link) => link.querySelector('b')?.textContent)).toEqual(['Misty']);
  expect(sent.filter((request) => request.path === '/api/stats/trainers')).toHaveLength(1);
});

test('a directory that fails to load comes back empty and is asked again on the next search', async () => {
  statsServer();
  const routes = vi.mocked(fetch).getMockImplementation()!;
  const asked: string[] = [];
  let failures = 1;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      asked.push(path);
      if (path === '/api/stats/trainers' && failures-- > 0) return new Response('{}', { status: 500 });
      return routes(path, init);
    }),
  );
  const { results, links, type } = await mountSearch();
  await type('ash');
  expect(results.querySelector('.trainer-none')?.textContent).toBe('Nadie se llama «ash».');
  await type('ash ');
  expect(links().map((link) => link.querySelector('b')?.textContent)).toEqual(['Ash']);
  expect(asked.filter((path) => path === '/api/stats/trainers')).toHaveLength(2);
});

test('Enter opens the first result, so the profile replaces the stats page', async () => {
  statsServer();
  const { main, input, type } = await mountSearch();
  await type('bran');
  fireEvent.keyDown(input, { key: 'Enter' });
  await settle();
  await settle();
  expect(window.location.pathname).toBe('/entrenador/brandon');
  expect(main.querySelector('#trainer-search')).toBeNull();
});

test('clicking a result opens that profile', async () => {
  statsServer();
  const { links, type } = await mountSearch();
  await type('mis');
  fireEvent.click(links()[0]);
  await settle();
  expect(window.location.pathname).toBe('/entrenador/misty1');
});

test('the arrows walk from the box through the results and back up to the box', async () => {
  statsServer();
  const { input, results, links, type } = await mountSearch();
  await type('br');
  input.focus();
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  expect(document.activeElement).toBe(links()[0]);
  fireEvent.keyDown(results, { key: 'ArrowDown' });
  expect(document.activeElement).toBe(links()[1]);
  fireEvent.keyDown(results, { key: 'ArrowDown' });
  expect(document.activeElement).toBe(links()[1]);
  fireEvent.keyDown(results, { key: 'ArrowUp' });
  fireEvent.keyDown(results, { key: 'ArrowUp' });
  expect(document.activeElement).toBe(input);
});

test('Escape empties the box and hides the results', async () => {
  statsServer();
  const { input, results, type } = await mountSearch();
  await type('ash');
  expect(results.hidden).toBe(false);
  fireEvent.keyDown(input, { key: 'Escape' });
  await settle();
  expect(input.value).toBe('');
  expect(results.hidden).toBe(true);
});

test('a slow answer for an old query never replaces the results of what you typed since', async () => {
  let answer!: () => void;
  const slow = new Promise<{ trainers: typeof DIRECTORY }>((resolve) => (answer = () => resolve({ trainers: DIRECTORY })));
  statsServer();
  const routes = vi.mocked(fetch).getMockImplementation()!;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => (path === '/api/stats/trainers' ? new Response(JSON.stringify(await slow)) : routes(path, init))),
  );
  const { input, results, links } = await mountSearch();
  input.value = 'a';
  fireEvent.input(input);
  input.value = 'mis';
  fireEvent.input(input);
  answer();
  await settle();
  await settle();
  expect(results.hidden).toBe(false);
  expect(links().map((link) => link.querySelector('b')?.textContent)).toEqual(['Misty']);
});
