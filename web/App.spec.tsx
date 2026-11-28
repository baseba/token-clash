import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { App } from './App.tsx';
import type { LegacyApp, ShellServices } from './legacy/LegacyHost.tsx';

const currentURL = () => window.location.pathname + window.location.search + window.location.hash;
const settle = async () => {
  flush();
  await new Promise((resolve) => setTimeout(resolve, 0));
  flush();
};
const poppedBack = async () => {
  const popped = new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }));
  window.history.back();
  await popped;
  await settle();
  await settle();
};

function fakeLegacy({ unsaved = false } = {}) {
  const rendered: string[] = [];
  const guarded: string[] = [];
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
    renderRoute: () => rendered.push(currentURL()),
    canLeave,
  };
  return {
    legacy,
    rendered,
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

beforeEach(() => window.history.replaceState(null, '', '/'));
afterEach(() => {
  mounted?.dispose();
  mounted = null;
  cleanup();
  vi.restoreAllMocks();
});

test('an unmigrated route renders through the legacy app once, at the URL the browser shows', async () => {
  const app = await mountAt('/stats?tab=tower');
  expect(app.rendered).toEqual(['/stats?tab=tower']);
});

test('the shell hands the legacy app the main element it renders into, with the loading screen for the route', async () => {
  const app = await mountAt('/pokedex');
  const main = app.view.container.querySelector('main#app');
  expect(app.shell().app).toBe(main);
  expect(main?.querySelector('.loading-screen .loading-text')?.textContent).toBe('Abriendo la Pokédex…');
  expect(app.view.container.querySelector('header.top + main#app + footer.credits')).not.toBeNull();
});

test('/equipo redirects to /coleccion keeping the query, replacing the history entry, and legacy never sees /equipo', async () => {
  const before = window.history.length;
  const app = await mountAt('/equipo?p=42');
  expect(currentURL()).toBe('/coleccion?p=42');
  expect(window.history.length).toBe(before);
  expect(app.rendered).toEqual(['/coleccion?p=42']);
});

test('/tienda redirects to /perfil keeping the query', async () => {
  const app = await mountAt('/tienda?compra=marco');
  expect(currentURL()).toBe('/perfil?compra=marco');
  expect(app.rendered).toEqual(['/perfil?compra=marco']);
});

test('a legacy navigation goes through the router: one history entry and one legacy render, without asking the guard again', async () => {
  const app = await mountAt('/');
  const before = window.history.length;
  app.navigate('/pokedex');
  await settle();
  expect(currentURL()).toBe('/pokedex');
  expect(window.history.length).toBe(before + 1);
  expect(app.rendered).toEqual(['/', '/pokedex']);
  expect(app.guarded).toEqual([]);
});

test('a legacy redirect through /equipo lands on /coleccion with a single legacy render', async () => {
  const app = await mountAt('/stats');
  app.navigate('/equipo?p=7');
  await settle();
  expect(currentURL()).toBe('/coleccion?p=7');
  expect(app.rendered).toEqual(['/stats', '/coleccion?p=7']);
});

test('a hash change renders the legacy route again', async () => {
  const app = await mountAt('/coleccion');
  app.navigate('/coleccion#poketokenbar');
  await settle();
  expect(app.rendered).toEqual(['/coleccion', '/coleccion#poketokenbar']);
});

test('the browser back button renders the previous legacy route once', async () => {
  const app = await mountAt('/stats');
  app.navigate('/perfil');
  await settle();
  await poppedBack();
  expect(currentURL()).toBe('/stats');
  expect(app.rendered).toEqual(['/stats', '/perfil', '/stats']);
});

test('the browser back button asks the legacy app first and stays put when it has unsaved changes', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(false);
  const app = await mountAt('/stats', fakeLegacy({ unsaved: true }));
  app.navigate('/coleccion?p=3');
  await settle();
  await poppedBack();
  expect(app.guarded.length).toBe(1);
  expect(currentURL()).toBe('/coleccion?p=3');
  expect(app.rendered).toEqual(['/stats', '/coleccion?p=3']);
});

test('a header tab with unsaved changes asks once, then navigates, marks the tab and renders the page once', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  const app = await mountAt('/coleccion', fakeLegacy({ unsaved: true }));
  const tab = (nav: string) => app.view.container.querySelector<HTMLAnchorElement>(`.nav a[data-nav="${nav}"]`)!;
  expect(tab('collection').getAttribute('aria-current')).toBe('page');
  fireEvent.click(tab('pokedex'));
  await settle();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(currentURL()).toBe('/pokedex');
  expect(app.rendered).toEqual(['/coleccion', '/pokedex']);
  expect(tab('pokedex').getAttribute('aria-current')).toBe('page');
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
