import { afterEach, beforeEach, expect, test } from 'vitest';
import { cleanup, render } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { App } from './App.tsx';
import type { LegacyApp, LegacyNavigate } from './legacy/LegacyHost.tsx';

const currentURL = () => window.location.pathname + window.location.search + window.location.hash;
const settle = async () => {
  flush();
  await new Promise((resolve) => setTimeout(resolve, 0));
  flush();
};

function fakeLegacy({ leaving = true } = {}) {
  const rendered: string[] = [];
  const guarded: string[] = [];
  let navigate: LegacyNavigate = () => {
    throw new Error('the router never connected');
  };
  const legacy: LegacyApp = {
    connectRouter: (connected) => {
      navigate = connected;
    },
    renderRoute: () => rendered.push(currentURL()),
    canLeave: () => {
      guarded.push(currentURL());
      return leaving;
    },
  };
  return { legacy, rendered, guarded, navigate: (path: string, options?: { replace?: boolean }) => navigate(path, options) };
}

async function mountAt(url: string, app = fakeLegacy()) {
  window.history.replaceState(null, '', url);
  render(() => <App legacy={app.legacy} />);
  await settle();
  return app;
}

beforeEach(() => window.history.replaceState(null, '', '/'));
afterEach(cleanup);

test('an unmigrated route renders through the legacy app once, at the URL the browser shows', async () => {
  const app = await mountAt('/stats?tab=tower');
  expect(app.rendered).toEqual(['/stats?tab=tower']);
});

test('the router mounts no markup of its own, so the static shell stays as it is', async () => {
  window.history.replaceState(null, '', '/pokedex');
  const { container } = render(() => <App legacy={fakeLegacy().legacy} />);
  await settle();
  expect(container.innerHTML).toBe('');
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
  window.history.back();
  await new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }));
  await settle();
  expect(currentURL()).toBe('/stats');
  expect(app.rendered).toEqual(['/stats', '/perfil', '/stats']);
});

test('the browser back button asks the legacy app first and stays put when it has unsaved changes', async () => {
  const app = await mountAt('/stats', fakeLegacy({ leaving: false }));
  app.navigate('/coleccion?p=3');
  await settle();
  window.history.back();
  await new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }));
  await settle();
  await settle();
  expect(app.guarded.length).toBe(1);
  expect(currentURL()).toBe('/coleccion?p=3');
  expect(app.rendered).toEqual(['/stats', '/coleccion?p=3']);
});
