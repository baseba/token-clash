import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { App } from './App.tsx';
import type { LegacyApp, ShellServices } from './legacy/LegacyHost.tsx';
import { profileServer } from './pages/profile/profile.setup.tsx';
import { recyclingRoutes } from './pages/recycling/recycling.setup.tsx';
import { statsServer } from './pages/stats/stats.setup.tsx';
import { forgetSession, rememberSession, setMe, type Me } from './state/session.ts';

const signIn = () => {
  rememberSession('abcdefghijklmnopqrstuvwxyz012345');
  setMe(ASH);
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

function fakeLegacy({ unsaved = false, paints = false } = {}) {
  const rendered: string[] = [];
  const renderScrolls: boolean[] = [];
  const left: string[] = [];
  const guarded: string[] = [];
  let page: HTMLElement | null = null;
  let shell: ShellServices | null = null;
  let changes = unsaved;
  const canLeave = () => {
    guarded.push(currentURL());
    if (changes && !window.confirm('Tienes cambios sin guardar. ¿Descartarlos?')) return false;
    changes = false;
    return true;
  };
  const followLinks = (event: MouseEvent) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[data-link]');
    if (!link) return;
    event.preventDefault();
    if (canLeave()) shell!.navigate(link.pathname + link.search + link.hash);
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
    canLeave,
  };
  return {
    legacy,
    rendered,
    renderScrolls,
    left,
    guarded,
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
  const app = await mountAt('/coleccion?p=4');
  expect(app.rendered).toEqual(['/coleccion?p=4']);
});

test('the shell hands the legacy app the main element it renders into, with the loading screen for the route', async () => {
  const app = await mountAt('/coleccion');
  const main = app.view.container.querySelector('main#app');
  expect(app.shell().app).toBe(main);
  expect(main?.querySelector('.loading-screen .loading-text')?.textContent).toBe('Abriendo tu colección…');
  expect(app.view.container.querySelector('header.top + main#app + footer.credits')).not.toBeNull();
});

test('/equipo redirects to /coleccion keeping the query, replacing the history entry, and legacy never sees /equipo', async () => {
  const before = window.history.length;
  const app = await mountAt('/equipo?p=42');
  expect(currentURL()).toBe('/coleccion?p=42');
  expect(window.history.length).toBe(before);
  expect(app.rendered).toEqual(['/coleccion?p=42']);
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

test('a legacy navigation goes through the router: one history entry and one legacy render, without asking the guard again', async () => {
  const app = await mountAt('/t/abcd');
  const before = window.history.length;
  app.navigate('/coleccion');
  await settle();
  expect(currentURL()).toBe('/coleccion');
  expect(window.history.length).toBe(before + 1);
  expect(app.rendered).toEqual(['/t/abcd', '/coleccion']);
  expect(app.guarded).toEqual([]);
});

test('a legacy redirect through /equipo lands on /coleccion with a single legacy render', async () => {
  const app = await mountAt('/t/abcd');
  app.navigate('/equipo?p=7');
  await settle();
  expect(currentURL()).toBe('/coleccion?p=7');
  expect(app.rendered).toEqual(['/t/abcd', '/coleccion?p=7']);
});

test('a hash change renders the legacy route again', async () => {
  const app = await mountAt('/coleccion');
  app.navigate('/coleccion#poketokenbar');
  await settle();
  expect(app.rendered).toEqual(['/coleccion', '/coleccion#poketokenbar']);
});

test('the browser back button renders the previous legacy route once', async () => {
  signIn();
  const app = await mountAt('/t/abcd');
  app.navigate('/torre');
  await settle();
  await poppedBack();
  expect(currentURL()).toBe('/t/abcd');
  expect(app.rendered).toEqual(['/t/abcd', '/torre', '/t/abcd']);
});

test('the browser back button asks the legacy app first and stays put when it has unsaved changes', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(false);
  const app = await mountAt('/t/abcd', fakeLegacy({ unsaved: true }));
  app.navigate('/coleccion?p=3');
  await settle();
  await poppedBack();
  expect(app.guarded.length).toBe(1);
  expect(currentURL()).toBe('/coleccion?p=3');
  expect(app.rendered).toEqual(['/t/abcd', '/coleccion?p=3']);
});

test('a header tab with unsaved changes asks once, then navigates, marks the tab and hands main to the page once', async () => {
  profileServer({ routes: recyclingRoutes() });
  signIn();
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  const app = await mountAt('/coleccion', fakeLegacy({ unsaved: true, paints: true }));
  const tab = (nav: string) => app.view.container.querySelector<HTMLAnchorElement>(`.nav a[data-nav="${nav}"]`)!;
  expect(tab('collection').getAttribute('aria-current')).toBe('page');
  fireEvent.click(tab('recycling'));
  await settle();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(currentURL()).toBe('/reciclaje');
  expect(app.rendered).toEqual(['/coleccion']);
  expect(app.left).toEqual(['/coleccion']);
  expect(tab('recycling').getAttribute('aria-current')).toBe('page');
  expect(tab('collection').hasAttribute('aria-current')).toBe(false);
});

test('going back onto a redirect with unsaved changes asks only once, not again on the redirect hop', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  window.history.replaceState(null, '', '/equipo?p=1');
  window.history.pushState(null, '', '/coleccion?p=2');
  const app = await mountAt('/coleccion?p=2', fakeLegacy({ unsaved: true }));
  await poppedBack();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(currentURL()).toBe('/coleccion?p=1');
  expect(app.rendered).toEqual(['/coleccion?p=2', '/coleccion?p=1']);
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
  fireEvent.click(app.view.container.querySelector<HTMLAnchorElement>('.nav a[data-nav="collection"]')!);
  await settle();
  const main = mainOf(app.view);
  expect(currentURL()).toBe('/coleccion');
  expect(document.body.classList.contains('signed-out')).toBe(false);
  expect([...main.children].map((child) => child.className)).toEqual(['legacy-page']);
  expect(app.rendered).toEqual(['/coleccion']);
});

test('coming back to / makes the legacy app leave first, so main holds only the Solid page, and Back and Forward swap them again', async () => {
  const app = await mountAt('/coleccion', fakeLegacy({ paints: true }));
  app.navigate('/');
  await settle();
  const main = mainOf(app.view);
  expect(app.left).toEqual(['/coleccion']);
  expect(main.querySelector('.legacy-page')).toBeNull();
  expect(main.querySelector(':scope > .hero')).not.toBeNull();
  await poppedBack();
  expect(currentURL()).toBe('/coleccion');
  expect(document.body.classList.contains('signed-out')).toBe(false);
  expect([...main.children].map((child) => child.className)).toEqual(['legacy-page']);
  expect(app.rendered).toEqual(['/coleccion', '/coleccion']);
  await poppedForward();
  expect(currentURL()).toBe('/');
  expect(main.querySelector('.legacy-page')).toBeNull();
  expect(main.querySelector(':scope > .hero')).not.toBeNull();
  expect(app.left).toEqual(['/coleccion', '/coleccion']);
});

test('the home tab from a legacy page with unsaved changes asks the legacy app first and stays put when told to', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const app = await mountAt('/coleccion', fakeLegacy({ unsaved: true, paints: true }));
  fireEvent.click(app.view.container.querySelector<HTMLAnchorElement>('.nav a[data-nav="home"]')!);
  await settle();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(currentURL()).toBe('/coleccion');
  expect(app.left).toEqual([]);
  expect(mainOf(app.view).querySelector('.hero')).toBeNull();
});

test('a page that needs a session shows the landing without asking the legacy app, and signing in hands that same page to it', async () => {
  const app = await mountAt('/torre?piso=3', fakeLegacy({ paints: true }));
  expect(mainOf(app.view).querySelector(':scope > .hero')).not.toBeNull();
  expect(app.rendered).toEqual([]);
  signIn();
  await settle();
  expect(document.body.classList.contains('signed-out')).toBe(false);
  expect(mainOf(app.view).querySelector('.hero')).toBeNull();
  expect(app.rendered).toEqual(['/torre?piso=3']);
});

test('signing out on a page that needs a session makes the legacy app leave and shows the landing there', async () => {
  signIn();
  const app = await mountAt('/torre', fakeLegacy({ paints: true }));
  expect(app.rendered).toEqual(['/torre']);
  forgetSession();
  await settle();
  expect(app.left).toEqual(['/torre']);
  expect([...mainOf(app.view).children].map((child) => child.className)).toEqual(['hero']);
});

test('swapping from one landing to another across logout, back and forward keeps body.signed-out and resets the title', async () => {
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

const POKEDEX = { total: 3, generations: [[1, 3]], registered: 1, shinies: 0, entries: [{ id: 1, name: 'Bulbasaur', types: ['grass'], stats: [45, 49, 49, 65, 65, 45], genus: null, entry: null, height: null, weight: null, genderRate: null, abilities: [], owned: 1, shiny: false, levels: [5], family: [] }] };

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
  fireEvent.click(app.view.container.querySelector<HTMLAnchorElement>('.nav a[data-nav="collection"]')!);
  await settle();
  expect(currentURL()).toBe('/coleccion');
  expect([...main.children].map((child) => child.className)).toEqual(['legacy-page']);
  expect(app.rendered).toEqual(['/coleccion']);
  await poppedBack();
  expect(currentURL()).toBe('/pokedex');
  expect(app.left).toEqual(['/coleccion']);
  expect(main.querySelector('.legacy-page')).toBeNull();
  expect(main.querySelector(':scope > .dex-shell h1')?.textContent).toBe('Pokédex');
  expect(main.querySelector('.dex-grid .dex-tile.is-known .dex-name')?.textContent).toBe('Bulbasaur');
  await poppedForward();
  expect(currentURL()).toBe('/coleccion');
  expect([...main.children].map((child) => child.className)).toEqual(['legacy-page']);
  expect(app.rendered).toEqual(['/coleccion', '/coleccion']);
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
  fireEvent.click(app.view.container.querySelector<HTMLAnchorElement>('.nav a[data-nav="collection"]')!);
  await settle();
  expect(currentURL()).toBe('/coleccion');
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
  expect(currentURL()).toBe('/coleccion');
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
  fireEvent.click(app.view.container.querySelector<HTMLAnchorElement>('.nav a[data-nav="collection"]')!);
  await settle();
  expect(currentURL()).toBe('/coleccion');
  expect([...main.children].map((child) => child.className)).toEqual(['legacy-page']);
  await poppedBack();
  await settle();
  expect(currentURL()).toBe('/stats');
  expect(app.left).toEqual(['/coleccion']);
  expect(main.querySelector('.legacy-page')).toBeNull();
  expect(main.querySelector(':scope > section h1')?.textContent).toBe('Stats');
  await poppedForward();
  expect(currentURL()).toBe('/coleccion');
  expect([...main.children].map((child) => child.className)).toEqual(['legacy-page']);
  expect(app.rendered).toEqual(['/coleccion', '/coleccion']);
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
  fireEvent.click(app.view.container.querySelector<HTMLAnchorElement>('.nav a[data-nav="collection"]')!);
  await settle();
  expect(currentURL()).toBe('/coleccion');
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
  for (const [name, path] of [['profile', '/perfil'], ['recycling', '/reciclaje'], ['home', '/']]) {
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
