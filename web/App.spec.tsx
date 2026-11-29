import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { App } from './App.tsx';
import type { LegacyApp, ShellServices } from './legacy/LegacyHost.tsx';
import { collectionServer, collector, makeDirty } from './pages/collection/collection.setup.tsx';
import { profileServer } from './pages/profile/profile.setup.tsx';
import { recyclingRoutes } from './pages/recycling/recycling.setup.tsx';
import { answering, FakeSocket } from './pages/home/home.setup.tsx';
import { statsServer } from './pages/stats/stats.setup.tsx';
import { ASH as TOUR_ASH, lobby, match, running, TOUR_ID } from './pages/tournament/tournament.setup.tsx';
import { challengeOf, lobbyOf, ROOM } from './pages/battle/battle.setup.tsx';
import { summaryData, towerServer } from './pages/tower/tower.setup.tsx';
import { forgetSession, rememberSession, setMe, type Me } from './state/session.ts';

const signIn = (user: Me = ASH) => {
  rememberSession('abcdefghijklmnopqrstuvwxyz012345');
  setMe(user);
};
const ASH: Me = { id: 'u1', name: 'Ash', avatar: 'red', frame: null, wins: 3, losses: 1, hasPassword: true, rosterSize: 6, shinies: 1, totalTokens: 9_000_000, team: [], aiLevels: ['easy', 'mid'], roster: [] };

const currentURL = () => window.location.pathname + window.location.search + window.location.hash;
const settle = async () => {
  flush();
  await new Promise((resolve) => setTimeout(resolve, 0));
  flush();
};
const popped = async (move: () => void) => {
  const done = new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }));
  move();
  await done;
  await settle();
  await settle();
};
const poppedBack = () => popped(() => window.history.back());
const poppedForward = () => popped(() => window.history.forward());
const followLegacyLink = (path: string) => {
  const link = Object.assign(document.createElement('a'), { href: path });
  link.setAttribute('data-link', '');
  document.body.append(link);
  fireEvent.click(link);
  link.remove();
};

function fakeLegacy({ paints = false } = {}) {
  const rendered: string[] = [];
  const renderScrolls: boolean[] = [];
  const left: string[] = [];
  let page: HTMLElement | null = null;
  let shell: ShellServices | null = null;
  const followLinks = (event: MouseEvent) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[data-link]');
    if (!link) return;
    event.preventDefault();
    shell!.navigate(link.pathname + link.search + link.hash);
  };
  const legacy: LegacyApp = {
    connectShell: (services) => {
      shell = services;
      document.addEventListener('click', followLinks);
    },
    renderRoute: (options) => {
      rendered.push(currentURL());
      renderScrolls.push(Boolean(options?.scroll));
      if (!paints) return;
      page = Object.assign(document.createElement('div'), { className: 'legacy-page', textContent: currentURL() });
      shell!.app.replaceChildren(page);
    },
    leaveRoute: () => {
      left.push(page?.textContent ?? '');
      page?.remove();
      page = null;
    },
  };
  return {
    legacy,
    rendered,
    renderScrolls,
    left,
    shell: () => shell!,
    navigate: (path: string, options?: { replace?: boolean }) => shell!.navigate(path, options),
    dispose: () => document.removeEventListener('click', followLinks),
  };
}

let mounted: ReturnType<typeof fakeLegacy> | null = null;

async function mountAt(url: string, app = fakeLegacy()) {
  window.history.replaceState(null, '', url);
  mounted = app;
  const view = render(() => <App legacy={app.legacy} />);
  await settle();
  return { ...app, view };
}

beforeEach(() => {
  forgetSession();
  window.history.replaceState(null, '', '/');
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});
afterEach(() => {
  mounted?.dispose();
  mounted = null;
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('an unmigrated route renders through the legacy app once, at the URL the browser shows', async () => {
  signIn();
  const app = await mountAt('/ruta-legacy?piso=4');
  expect(app.rendered).toEqual(['/ruta-legacy?piso=4']);
});

test('the shell hands the legacy app the main element it renders into, with the loading screen for the route', async () => {
  signIn();
  const app = await mountAt('/ruta-legacy');
  const main = app.view.container.querySelector('main#app');
  expect(app.shell().app).toBe(main);
  expect(main?.querySelector('.loading-screen .loading-text')?.textContent).toBe('Cargando…');
  expect(app.view.container.querySelector('header.top + .room-bar-slot:empty + main#app + footer.credits')).not.toBeNull();
});

test('/equipo redirects to /coleccion keeping the query and the hash, replacing the history entry, and the Solid collection renders there without the legacy app', async () => {
  collectionServer({ me: collector() });
  signIn(collector());
  Element.prototype.scrollIntoView = vi.fn();
  const before = window.history.length;
  const app = await mountAt('/equipo?p=25#poketokenbar');
  await settle();
  expect(currentURL()).toBe('/coleccion?p=25#poketokenbar');
  expect(window.history.length).toBe(before);
  expect(app.rendered).toEqual([]);
  expect(mainOf(app.view).querySelector(':scope > .coll-page-head h1')?.textContent).toBe('Colección');
  expect(mainOf(app.view).querySelector('#poketokenbar')?.hasAttribute('hidden')).toBe(false);
  expect(mainOf(app.view).querySelector('.mon-sheet.is-open .panel-side h2')?.textContent).toContain('Pikachu');
});

test('/tienda redirects to /perfil keeping the query, and the Solid profile renders there without the legacy app', async () => {
  profileServer();
  signIn();
  const app = await mountAt('/tienda?compra=marco');
  await settle();
  expect(currentURL()).toBe('/perfil?compra=marco');
  expect(app.rendered).toEqual([]);
  expect(app.view.container.querySelector('main#app > section.card.shop-section')).not.toBeNull();
});

test('a legacy navigation goes through the router: one history entry and one legacy render', async () => {
  signIn();
  const app = await mountAt('/ruta-legacy');
  const before = window.history.length;
  app.navigate('/ruta-legacy?piso=2');
  await settle();
  expect(currentURL()).toBe('/ruta-legacy?piso=2');
  expect(window.history.length).toBe(before + 1);
  expect(app.rendered).toEqual(['/ruta-legacy', '/ruta-legacy?piso=2']);
});

test('a legacy redirect through /equipo lands on the Solid /coleccion, and the legacy app leaves main to it', async () => {
  collectionServer({ me: collector() });
  signIn(collector());
  const app = await mountAt('/ruta-legacy', fakeLegacy({ paints: true }));
  app.navigate('/equipo?p=6');
  await settle();
  await settle();
  expect(currentURL()).toBe('/coleccion?p=6');
  expect(app.rendered).toEqual(['/ruta-legacy']);
  expect(app.left).toEqual(['/ruta-legacy']);
  expect(mainOf(app.view).querySelector('.legacy-page')).toBeNull();
  expect(mainOf(app.view).querySelector(':scope > .coll-page-head')).not.toBeNull();
});

test('a hash change renders the legacy route again', async () => {
  signIn();
  const app = await mountAt('/ruta-legacy');
  app.navigate('/ruta-legacy#piso-2');
  await settle();
  expect(app.rendered).toEqual(['/ruta-legacy', '/ruta-legacy#piso-2']);
});

test('the browser back button renders the previous legacy route once', async () => {
  signIn();
  const app = await mountAt('/ruta-legacy');
  app.navigate('/ruta-legacy?piso=2');
  await settle();
  await poppedBack();
  expect(currentURL()).toBe('/ruta-legacy');
  expect(app.rendered).toEqual(['/ruta-legacy', '/ruta-legacy?piso=2', '/ruta-legacy']);
});

test('the browser back button from a collection with unsaved changes asks first and stays put when told to', async () => {
  collectionServer({ me: collector() });
  signIn(collector());
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const app = await mountAt('/ruta-legacy', fakeLegacy({ paints: true }));
  app.navigate('/coleccion?p=6');
  await settle();
  await settle();
  await makeDirty(mainOf(app.view));
  await poppedBack();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(currentURL()).toBe('/coleccion?p=6');
  expect(app.rendered).toEqual(['/ruta-legacy']);
  expect(mainOf(app.view).querySelector('.save-bar.dirty')).not.toBeNull();
});

test('a header tab with unsaved changes in the collection asks once, then navigates and marks the tab', async () => {
  collectionServer({ me: collector(), routes: recyclingRoutes() });
  signIn(collector());
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  const app = await mountAt('/coleccion?p=6', fakeLegacy({ paints: true }));
  await makeDirty(mainOf(app.view));
  const tab = (nav: string) => app.view.container.querySelector<HTMLAnchorElement>(`.nav a[data-nav="${nav}"]`)!;
  expect(tab('collection').getAttribute('aria-current')).toBe('page');
  fireEvent.click(tab('recycling'));
  await settle();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(currentURL()).toBe('/reciclaje');
  expect(mainOf(app.view).querySelector('.coll-page-head')).toBeNull();
  expect(tab('recycling').getAttribute('aria-current')).toBe('page');
  expect(tab('collection').hasAttribute('aria-current')).toBe(false);
  expect(app.rendered).toEqual([]);
});

test('going back onto a redirect with unsaved changes asks only once, not again on the redirect hop', async () => {
  collectionServer({ me: collector() });
  signIn(collector());
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  window.history.replaceState(null, '', '/equipo?p=25');
  window.history.pushState(null, '', '/coleccion?p=6');
  const app = await mountAt('/coleccion?p=6');
  await makeDirty(mainOf(app.view));
  await poppedBack();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(currentURL()).toBe('/coleccion?p=25');
  expect(mainOf(app.view).querySelector('.save-bar.dirty')).toBeNull();
});

const mainOf = (view: { container: HTMLElement }) => view.container.querySelector<HTMLElement>('main#app')!;

test('/ is the Solid home page: the landing renders inside main#app, marks the body signed out, and the legacy app never renders it', async () => {
  const app = await mountAt('/', fakeLegacy({ paints: true }));
  const main = mainOf(app.view);
  expect(main.querySelector(':scope > .hero h1')?.textContent).toBe('Tus tokens criaron Pokémon. Ahora a pelear.');
  expect(document.body.classList.contains('signed-out')).toBe(true);
  expect(app.rendered).toEqual([]);
  expect(app.left).toEqual([]);
});

test('leaving the landing for a legacy route removes the landing and its signed-out mark before the legacy app paints into main alone', async () => {
  const app = await mountAt('/', fakeLegacy({ paints: true }));
  followLegacyLink('/b/x');
  await settle();
  const main = mainOf(app.view);
  expect(currentURL()).toBe('/b/x');
  expect(document.body.classList.contains('signed-out')).toBe(false);
  expect([...main.children].map((child) => child.className)).toEqual(['legacy-page']);
  expect(app.rendered).toEqual(['/b/x']);
});

test('coming back to / makes the legacy app leave first, so main holds only the Solid page, and Back and Forward swap them again', async () => {
  const app = await mountAt('/b/x', fakeLegacy({ paints: true }));
  app.navigate('/');
  await settle();
  const main = mainOf(app.view);
  expect(app.left).toEqual(['/b/x']);
  expect(main.querySelector('.legacy-page')).toBeNull();
  expect(main.querySelector(':scope > .hero')).not.toBeNull();
  await poppedBack();
  expect(currentURL()).toBe('/b/x');
  expect(document.body.classList.contains('signed-out')).toBe(false);
  expect([...main.children].map((child) => child.className)).toEqual(['legacy-page']);
  expect(app.rendered).toEqual(['/b/x', '/b/x']);
  await poppedForward();
  expect(currentURL()).toBe('/');
  expect(main.querySelector('.legacy-page')).toBeNull();
  expect(main.querySelector(':scope > .hero')).not.toBeNull();
  expect(app.left).toEqual(['/b/x', '/b/x']);
});

test('the home tab from a collection with unsaved changes asks first, stays put when told to, and does not leak scroll-to-top onto the next selection', async () => {
  collectionServer({ me: collector() });
  signIn(collector());
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const scrollTo = vi.spyOn(window, 'scrollTo');
  const app = await mountAt('/coleccion?p=6', fakeLegacy({ paints: true }));
  await makeDirty(mainOf(app.view));
  scrollTo.mockClear();
  fireEvent.click(app.view.container.querySelector<HTMLAnchorElement>('.nav a[data-nav="home"]')!);
  await settle();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(currentURL()).toBe('/coleccion?p=6');
  expect(mainOf(app.view).querySelector('.hero, .home')).toBeNull();
  expect(mainOf(app.view).querySelector('.save-bar.dirty')).not.toBeNull();
  confirm.mockReturnValue(true);
  fireEvent.click(mainOf(app.view).querySelector<HTMLElement>('.coll-card[aria-label="Editar a Squirtle"]')!);
  await settle();
  await settle();
  expect(currentURL()).toBe('/coleccion?p=7');
  expect(scrollTo).not.toHaveBeenCalled();
});

test('signed out, the collection tab sends the landing back home without asking the legacy app', async () => {
  const app = await mountAt('/', fakeLegacy({ paints: true }));
  fireEvent.click(app.view.container.querySelector<HTMLAnchorElement>('.nav a[data-nav="collection"]')!);
  await settle();
  await settle();
  expect(currentURL()).toBe('/');
  expect(mainOf(app.view).querySelector(':scope > .hero')).not.toBeNull();
  expect(app.rendered).toEqual([]);
});

test('signed out, /torre shows the landing without asking the legacy app, and signing in opens the Solid tower there', async () => {
  towerServer({ data: summaryData() });
  const app = await mountAt('/torre?piso=3', fakeLegacy({ paints: true }));
  expect(mainOf(app.view).querySelector(':scope > .hero')).not.toBeNull();
  signIn();
  await settle();
  await settle();
  expect(document.body.classList.contains('signed-out')).toBe(false);
  expect(mainOf(app.view).querySelector('.hero')).toBeNull();
  expect(mainOf(app.view).querySelector(':scope > section.tw-narrow > .card.tw-end h2')?.textContent).toBe('Caíste en el piso 4');
  expect(document.title).toBe('Torre · Token Clash');
  expect(app.rendered).toEqual([]);
});

test('signing out on /torre leaves the tower and shows the landing there, without the legacy app', async () => {
  towerServer({ data: summaryData() });
  signIn();
  const app = await mountAt('/torre', fakeLegacy({ paints: true }));
  await settle();
  expect(mainOf(app.view).querySelector('.tw-end')).not.toBeNull();
  forgetSession();
  await settle();
  expect([...mainOf(app.view).children].map((child) => child.className)).toEqual(['hero']);
  expect(app.rendered).toEqual([]);
  expect(app.left).toEqual([]);
});

test('swapping from one landing to another across logout, back and forward keeps body.signed-out and resets the title', async () => {
  towerServer({ data: summaryData() });
  signIn();
  const app = await mountAt('/torre', fakeLegacy({ paints: true }));
  document.title = 'La Torre · Token Clash';
  forgetSession();
  app.navigate('/');
  await settle();
  expect(document.body.classList.contains('signed-out')).toBe(true);
  expect(document.title).toBe('Token Clash');
  expect(mainOf(app.view).querySelector(':scope > .hero')).not.toBeNull();

  await poppedBack();
  expect(currentURL()).toBe('/torre');
  expect(document.body.classList.contains('signed-out')).toBe(true);
  expect(document.title).toBe('Token Clash');
  expect(mainOf(app.view).querySelector(':scope > .hero')).not.toBeNull();

  await poppedForward();
  expect(currentURL()).toBe('/');
  expect(document.body.classList.contains('signed-out')).toBe(true);
  expect(mainOf(app.view).querySelector(':scope > .hero')).not.toBeNull();
});

const POKEDEX = {
  total: 3,
  generations: [[1, 3]],
  registered: 1,
  shinies: 0,
  entries: [{ id: 1, name: 'Bulbasaur', types: ['grass'], stats: [45, 49, 49, 65, 65, 45], genus: null, entry: null, height: null, weight: null, genderRate: null, abilities: [], owned: 1, shiny: false, levels: [5], family: [] }],
};

const pokedexServer = () =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      if (path === '/api/me') return new Response(JSON.stringify({ me: ASH }));
      if (path === '/api/pokedex') return new Response(JSON.stringify({ pokedex: POKEDEX }));
      return new Response(JSON.stringify({ error: 'No encontrado' }), { status: 404 });
    }),
  );

test('/pokedex is a Solid page: the legacy app never renders it, and / and /pokedex swap with Back and Forward', async () => {
  const app = await mountAt('/', fakeLegacy({ paints: true }));
  const main = mainOf(app.view);
  fireEvent.click(app.view.container.querySelector<HTMLAnchorElement>('.nav a[data-nav="pokedex"]')!);
  await settle();
  expect(currentURL()).toBe('/pokedex');
  expect(document.title).toBe('Pokédex · Token Clash');
  expect(document.body.classList.contains('signed-out')).toBe(false);
  expect(main.querySelector(':scope > section.card.banner h2')?.textContent).toBe('Tu Pokédex');
  expect(main.querySelector('.hero')).toBeNull();
  await poppedBack();
  expect(currentURL()).toBe('/');
  expect(main.querySelector('.card.banner')).toBeNull();
  expect(main.querySelector(':scope > .hero')).not.toBeNull();
  expect(document.body.classList.contains('signed-out')).toBe(true);
  await poppedForward();
  expect(currentURL()).toBe('/pokedex');
  expect(main.querySelector(':scope > section.card.banner h2')?.textContent).toBe('Tu Pokédex');
  expect(app.rendered).toEqual([]);
  expect(app.left).toEqual([]);
});

test('going from /pokedex to a legacy route and back hands main#app over cleanly each way', async () => {
  pokedexServer();
  signIn();
  const app = await mountAt('/pokedex', fakeLegacy({ paints: true }));
  await settle();
  const main = mainOf(app.view);
  expect(main.querySelector('.dex-grid .dex-tile.is-known .dex-name')?.textContent).toBe('Bulbasaur');
  followLegacyLink('/ruta-legacy');
  await settle();
  expect(currentURL()).toBe('/ruta-legacy');
  expect([...main.children].map((child) => child.className)).toEqual(['legacy-page']);
  expect(app.rendered).toEqual(['/ruta-legacy']);
  await poppedBack();
  expect(currentURL()).toBe('/pokedex');
  expect(app.left).toEqual(['/ruta-legacy']);
  expect(main.querySelector('.legacy-page')).toBeNull();
  expect(main.querySelector(':scope > .dex-shell h1')?.textContent).toBe('Pokédex');
  expect(main.querySelector('.dex-grid .dex-tile.is-known .dex-name')?.textContent).toBe('Bulbasaur');
  await poppedForward();
  expect(currentURL()).toBe('/ruta-legacy');
  expect([...main.children].map((child) => child.className)).toEqual(['legacy-page']);
  expect(app.rendered).toEqual(['/ruta-legacy', '/ruta-legacy']);
});

test('clicking a nav link scrolls to the top across Solid and legacy routes without leaking the flag to browser back', async () => {
  pokedexServer();
  signIn();
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  const app = await mountAt('/pokedex', fakeLegacy({ paints: true }));
  await settle();
  scrollTo.mockClear();

  fireEvent.click(app.view.container.querySelector<HTMLAnchorElement>('.nav a[data-nav="home"]')!);
  await settle();
  expect(currentURL()).toBe('/');
  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenCalledWith(0, 0);

  scrollTo.mockClear();
  followLegacyLink('/ruta-legacy');
  await settle();
  expect(currentURL()).toBe('/ruta-legacy');
  expect(scrollTo).not.toHaveBeenCalled();
  expect(app.renderScrolls).toEqual([true]);

  scrollTo.mockClear();
  fireEvent.click(app.view.container.querySelector<HTMLAnchorElement>('.nav a[data-nav="pokedex"]')!);
  await settle();
  expect(currentURL()).toBe('/pokedex');
  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenCalledWith(0, 0);

  scrollTo.mockClear();
  await poppedBack();
  expect(currentURL()).toBe('/ruta-legacy');
  expect(scrollTo).not.toHaveBeenCalled();
  expect(app.renderScrolls).toEqual([true, false]);
});

const searchFor = async (main: HTMLElement, query: string) => {
  const input = main.querySelector<HTMLInputElement>('#trainer-search')!;
  input.value = query;
  fireEvent.input(input);
  await settle();
  await settle();
  return main.querySelector<HTMLAnchorElement>('#trainer-search-results a.trainer-result')!;
};

test('/stats and /entrenador/:id are Solid pages: search, rival links, Back and Forward swap them with / and the legacy app never renders them', async () => {
  statsServer();
  const app = await mountAt('/', fakeLegacy({ paints: true }));
  const main = mainOf(app.view);
  fireEvent.click(app.view.container.querySelector<HTMLAnchorElement>('.nav a[data-nav="stats"]')!);
  await settle();
  await settle();
  expect(currentURL()).toBe('/stats');
  expect(document.title).toBe('Stats · Token Clash');
  expect(main.querySelector(':scope > section h1')?.textContent).toBe('Stats');
  expect(document.body.classList.contains('signed-out')).toBe(false);

  fireEvent.click(await searchFor(main, 'ash'));
  await settle();
  await settle();
  expect(currentURL()).toBe('/entrenador/ash01');
  expect(document.title).toBe('Ash · Token Clash');
  expect(main.querySelector('.trainer-head h1')?.textContent).toBe('Ash');

  fireEvent.click(main.querySelector<HTMLAnchorElement>('.recent-vs a.trainer-link[href="/entrenador/misty1"]')!);
  await settle();
  await settle();
  expect(currentURL()).toBe('/entrenador/misty1');
  expect(main.querySelector('.trainer-head h1')?.textContent).toBe('Misty');

  await poppedBack();
  expect(currentURL()).toBe('/entrenador/ash01');
  expect(main.querySelector('.trainer-head h1')?.textContent).toBe('Ash');
  await poppedBack();
  expect(currentURL()).toBe('/stats');
  expect(main.querySelector(':scope > section h1')?.textContent).toBe('Stats');
  await poppedBack();
  expect(currentURL()).toBe('/');
  expect(main.querySelector(':scope > .hero')).not.toBeNull();
  expect(main.querySelector('.trainer-head, #trainer-search')).toBeNull();
  await poppedForward();
  expect(currentURL()).toBe('/stats');
  expect(main.querySelector(':scope > .hero')).toBeNull();
  expect(app.rendered).toEqual([]);
  expect(app.left).toEqual([]);
});

test('going from /stats to a legacy route and back hands main#app over cleanly each way', async () => {
  statsServer();
  const app = await mountAt('/stats', fakeLegacy({ paints: true }));
  await settle();
  const main = mainOf(app.view);
  expect(main.querySelector(':scope > section h1')?.textContent).toBe('Stats');
  followLegacyLink('/b/x');
  await settle();
  expect(currentURL()).toBe('/b/x');
  expect([...main.children].map((child) => child.className)).toEqual(['legacy-page']);
  await poppedBack();
  await settle();
  expect(currentURL()).toBe('/stats');
  expect(app.left).toEqual(['/b/x']);
  expect(main.querySelector('.legacy-page')).toBeNull();
  expect(main.querySelector(':scope > section h1')?.textContent).toBe('Stats');
  await poppedForward();
  expect(currentURL()).toBe('/b/x');
  expect([...main.children].map((child) => child.className)).toEqual(['legacy-page']);
  expect(app.rendered).toEqual(['/b/x', '/b/x']);
});

test('a link from the stats page to a profile scrolls to the top, as does leaving for a legacy page, and browser back does not', async () => {
  statsServer();
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  const app = await mountAt('/stats', fakeLegacy({ paints: true }));
  await settle();
  const main = mainOf(app.view);
  scrollTo.mockClear();

  fireEvent.click(await searchFor(main, 'mis'));
  await settle();
  expect(currentURL()).toBe('/entrenador/misty1');
  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenCalledWith(0, 0);

  scrollTo.mockClear();
  await settle();
  followLegacyLink('/b/x');
  await settle();
  expect(currentURL()).toBe('/b/x');
  expect(app.renderScrolls).toEqual([true]);
  expect(scrollTo).not.toHaveBeenCalled();

  scrollTo.mockClear();
  await poppedBack();
  expect(currentURL()).toBe('/entrenador/misty1');
  expect(scrollTo).not.toHaveBeenCalled();
});

test('a trainer id outside the pattern is still handed to the legacy app, which sends it home as before', async () => {
  const app = await mountAt('/entrenador/ab');
  expect(app.rendered).toEqual(['/entrenador/ab']);
});

test('/perfil and /reciclaje are Solid pages: signed out each shows the landing, signing in shows the page itself, and the legacy app never renders them', async () => {
  profileServer({ routes: recyclingRoutes() });
  const app = await mountAt('/perfil', fakeLegacy({ paints: true }));
  const main = mainOf(app.view);
  expect(main.querySelector(':scope > .hero')).not.toBeNull();
  expect(document.title).toBe('Token Clash');
  signIn();
  await settle();
  await settle();
  expect(document.title).toBe('Perfil · Token Clash');
  expect(document.body.classList.contains('signed-out')).toBe(false);
  expect(main.querySelector(':scope > section.card.profile-head h1')?.textContent).toBe('Ash');
  fireEvent.click(app.view.container.querySelector<HTMLAnchorElement>('.nav a[data-nav="recycling"]')!);
  await settle();
  await settle();
  expect(currentURL()).toBe('/reciclaje');
  expect(document.title).toBe('Reciclaje · Token Clash');
  expect(main.querySelector(':scope > section.card.recycle-stage .shredder')).not.toBeNull();
  forgetSession();
  await settle();
  expect(main.querySelector(':scope > .hero')).not.toBeNull();
  expect(main.querySelector('.recycle-stage')).toBeNull();
  await poppedBack();
  expect(currentURL()).toBe('/perfil');
  expect(main.querySelector(':scope > .hero')).not.toBeNull();
  expect(app.rendered).toEqual([]);
  expect(app.left).toEqual([]);
});

test('nav links between /, /perfil and /reciclaje scroll to the top, and browser back does not', async () => {
  profileServer({ routes: { ...recyclingRoutes(), 'GET /api/me/achievements': () => ({ sprites: [] }), 'GET /api/tower': () => ({ run: null }), 'GET /api/challenges': () => ({ challenges: [] }) } });
  signIn();
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  const app = await mountAt('/', fakeLegacy({ paints: true }));
  await settle();
  const nav = (name: string) => app.view.container.querySelector<HTMLAnchorElement>(`.nav a[data-nav="${name}"]`)!;
  for (const [name, path] of [
    ['profile', '/perfil'],
    ['recycling', '/reciclaje'],
    ['home', '/'],
  ]) {
    scrollTo.mockClear();
    fireEvent.click(nav(name));
    await settle();
    expect(currentURL()).toBe(path);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  }
  scrollTo.mockClear();
  await poppedBack();
  expect(currentURL()).toBe('/reciclaje');
  expect(scrollTo).not.toHaveBeenCalled();
  expect(app.rendered).toEqual([]);
});

test('/t/:id renders the Solid tournament without the legacy app, and an id the route does not accept falls through to it', async () => {
  answering({ 'GET /api/me': () => ({ me: TOUR_ASH }), [`GET /api/tournaments/${TOUR_ID}`]: () => ({ tournament: lobby() }) });
  vi.stubGlobal('WebSocket', FakeSocket);
  signIn(TOUR_ASH);
  const app = await mountAt(`/t/${TOUR_ID}`, fakeLegacy({ paints: true }));
  await settle();
  expect(app.rendered).toEqual([]);
  expect(mainOf(app.view).querySelector(':scope > section.tour-head h1')?.textContent).toBe(' Torneo de 4');
  expect(document.querySelector('body > .chat-dock')).not.toBeNull();
  app.navigate('/t/x');
  await settle();
  expect(app.rendered).toEqual(['/t/x']);
  expect(document.querySelector('body > .chat-dock')).toBeNull();
  expect(mainOf(app.view).querySelector('.tour-head')).toBeNull();
});

test('/b/:id renders the Solid battle with its room bar between the header and main, and an id the route does not accept falls through to the legacy app', async () => {
  answering({ 'GET /api/me': () => ({ me: TOUR_ASH }), [`GET /api/challenges/${ROOM}`]: () => ({ challenge: challengeOf() }) });
  FakeSocket.opened = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  signIn(TOUR_ASH);
  const app = await mountAt(`/b/${ROOM}`, fakeLegacy({ paints: true }));
  await settle();
  expect(document.title).toBe('Ash desafía · Token Clash');
  const room = FakeSocket.opened.at(-1)!;
  room.open();
  room.receive(lobbyOf());
  await settle();
  expect(app.rendered).toEqual([]);
  expect(mainOf(app.view).querySelector(':scope > section.card.duel-lobby h1')?.textContent).toBe('¡Sala completa!');
  expect(app.view.container.querySelector('header.top + .room-bar-slot:has(> .room-bar.is-playing:only-child) + main#app')).not.toBeNull();
  expect(document.body.classList.contains('in-room')).toBe(true);
  expect(document.querySelector('body > .chat-dock')).not.toBeNull();
  app.navigate('/b/x');
  await settle();
  expect(app.rendered).toEqual(['/b/x']);
  expect(room.closed).toBe(true);
  expect(app.view.container.querySelector('.room-bar')).toBeNull();
  expect(app.view.container.querySelector('.room-bar-slot')?.childElementCount).toBe(0);
  expect(document.body.classList.contains('in-room')).toBe(false);
  expect(document.querySelector('body > .chat-dock')).toBeNull();
});

test('a tournament battle that ends hands its result to the Solid bracket, which marks it and holds before the next match', async () => {
  const decided = running({
    played: 1,
    current: { round: 0, index: 1, challengeId: 'semi0002' },
    rounds: [
      { name: 'Semifinales', matches: [match(0, 1, { winner: 0, challengeId: 'semi0001' }), match(2, 3, { challengeId: 'semi0002' })] },
      { name: 'Final', matches: [match(0, null)] },
    ],
  });
  const tournament = { id: TOUR_ID, size: 4, round: 'Semifinales', next: 'Final', final: false, number: 1, total: 3 };
  answering({
    'GET /api/me': () => ({ me: TOUR_ASH }),
    'GET /api/challenges/semi0001': () => ({ challenge: challengeOf({ id: 'semi0001', tournament }) }),
    [`GET /api/tournaments/${TOUR_ID}`]: () => ({ tournament: decided }),
  });
  FakeSocket.opened = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  signIn(TOUR_ASH);
  const app = await mountAt('/b/semi0001', fakeLegacy({ paints: true }));
  await settle();
  const feed = FakeSocket.opened[0];
  feed.open();
  expect(feed.sent).toEqual([{ t: 'tour', id: TOUR_ID, token: 'abcdefghijklmnopqrstuvwxyz012345' }]);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  feed.receive({ t: 'tour', tournament: running() });
  feed.receive({ t: 'tour', tournament: decided });
  await vi.advanceTimersByTimeAsync(4499);
  flush();
  expect(currentURL()).toBe('/b/semi0001');
  await vi.advanceTimersByTimeAsync(1);
  await vi.advanceTimersByTimeAsync(0);
  flush();
  await vi.advanceTimersByTimeAsync(0);
  flush();
  expect(currentURL()).toBe(`/t/${TOUR_ID}`);
  expect(mainOf(app.view).querySelector('.bk-match.just-played .bk-head')?.textContent).toBe('Pelea 1Ver pelea');
  FakeSocket.opened.at(-1)!.receive({ t: 'tour', tournament: decided });
  await vi.advanceTimersByTimeAsync(3999);
  flush();
  expect(currentURL()).toBe(`/t/${TOUR_ID}`);
  await vi.advanceTimersByTimeAsync(1);
  flush();
  expect(currentURL()).toBe('/b/semi0002');
  expect(app.rendered).toEqual([]);
  vi.useRealTimers();
});
