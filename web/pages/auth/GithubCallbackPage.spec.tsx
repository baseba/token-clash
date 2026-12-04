import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render } from '@solidjs/testing-library';
import { createRouter, useLocation } from '@solidjs/router';
import { GITHUB_CALLBACK_PATH } from '../../auth/github.ts';
import { forgetSession, me, rememberSession, setMe, token } from '../../auth/session.ts';
import { toastState } from '../../state/toast.ts';
import { answering, KEY, settle, trainer } from '../home/home.setup.tsx';
import { GithubCallbackPage } from './GithubCallbackPage.tsx';

const VERIFIER = 'verifier-'.padEnd(43, 'v');
const SESSION = 'zyxwvutsrqponmlkjihgfedcba543210';

function startedOnGithub(intent: 'login' | 'link', state = 'state-1', trainerId?: string) {
  sessionStorage.setItem('tc_github', JSON.stringify({ state, verifier: VERIFIER, intent, trainerId }));
}

function mountCallback(query: string) {
  window.history.replaceState(null, '', `${GITHUB_CALLBACK_PATH}${query}`);
  const Router = createRouter({
    routes: [
      { path: GITHUB_CALLBACK_PATH, component: GithubCallbackPage },
      { path: '*path', component: () => <p class="elsewhere">{useLocation().pathname}</p> },
    ],
    explicitLinks: true,
  });
  return render(() => <Router>{(route) => <>{route.children}</>}</Router>);
}

beforeEach(() => {
  forgetSession();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('coming back from a GitHub sign-in opens a session with the code and the verifier this tab kept, and goes home', async () => {
  const ash = trainer({ github: 'ash-ketchum' });
  const sent = answering({ 'POST /api/login/github': () => ({ token: SESSION, me: ash }) });
  startedOnGithub('login');
  const view = mountCallback('?code=code-1&state=state-1');
  await vi.waitFor(async () => {
    await settle();
    expect(view.container.querySelector('.elsewhere')?.textContent).toBe('/');
  });
  expect(sent).toEqual([{ path: '/api/login/github', method: 'POST', body: { code: 'code-1', codeVerifier: VERIFIER } }]);
  expect(token()).toBe(SESSION);
  expect(me()).toEqual(ash);
  expect(toastState().message).toBe('Hola de nuevo, Ash');
  expect(sessionStorage.getItem('tc_github')).toBeNull();
});

test('coming back from linking GitHub shows the linked login on the profile', async () => {
  rememberSession(KEY);
  setMe(trainer());
  const sent = answering({ 'PUT /api/me/github': () => ({ me: trainer({ github: 'ash-ketchum' }) }) });
  startedOnGithub('link', 'state-1', trainer().id);
  const view = mountCallback('?code=code-2&state=state-1');
  await vi.waitFor(async () => {
    await settle();
    expect(view.container.querySelector('.elsewhere')?.textContent).toBe('/perfil');
  });
  expect(sent.map(({ path, method }) => `${method} ${path}`)).toEqual(['PUT /api/me/github']);
  expect(me()?.github).toBe('ash-ketchum');
  expect(toastState().message).toBe('Listo: ahora entras también con GitHub @ash-ketchum');
});

test('switching trainer in another tab while on GitHub links nothing and says why', async () => {
  rememberSession(KEY);
  const sent = answering({ 'GET /api/me': () => ({ me: trainer({ id: 'u2', name: 'Misty' }) }) });
  startedOnGithub('link', 'state-1', 'u1');
  const view = mountCallback('?code=code-6&state=state-1');
  await vi.waitFor(async () => {
    await settle();
    expect(view.container.querySelector('p.muted')?.textContent).toBe('Cambiaste de entrenador mientras ibas a GitHub. Vuelve a intentarlo desde tu perfil.');
  });
  expect(sent.map(({ path, method }) => `${method} ${path}`)).toEqual(['GET /api/me']);
  expect(view.container.querySelector('a.btn')?.getAttribute('href')).toBe('/perfil');
});

test('signing out in another tab while on GitHub links nothing either', async () => {
  const sent = answering({});
  startedOnGithub('link', 'state-1', 'u1');
  const view = mountCallback('?code=code-7&state=state-1');
  await vi.waitFor(async () => {
    await settle();
    expect(view.container.querySelector('p.muted')?.textContent).toBe('Cambiaste de entrenador mientras ibas a GitHub. Vuelve a intentarlo desde tu perfil.');
  });
  expect(sent).toEqual([]);
});

test('a state this tab did not start is refused without calling the server', async () => {
  const sent = answering({});
  startedOnGithub('login', 'state-mine');
  const view = mountCallback('?code=code-3&state=state-someone-else');
  await settle();
  expect(sent).toEqual([]);
  expect(view.container.querySelector('h2')?.textContent).toBe('No pudimos entrar con GitHub');
  expect(view.container.querySelector('p.muted')?.textContent).toMatch(/No pudimos comprobar que este inicio de sesión con GitHub lo empezaste tú/);
  expect(sessionStorage.getItem('tc_github')).toBeNull();
  expect(token()).toBeNull();
});

test('a callback with no sign-in started in this tab is refused too', async () => {
  const sent = answering({});
  const view = mountCallback('?code=code-4&state=state-1');
  await settle();
  expect(sent).toEqual([]);
  expect(view.container.querySelector('h2')?.textContent).toBe('No pudimos entrar con GitHub');
});

test('cancelling on GitHub says so and offers the way back', async () => {
  answering({});
  startedOnGithub('link');
  const view = mountCallback('?error=access_denied&state=state-1');
  await settle();
  expect(view.container.querySelector('h2')?.textContent).toBe('No pudimos vincular tu GitHub');
  expect(view.container.querySelector('p.muted')?.textContent).toBe('Cancelaste el inicio de sesión en GitHub.');
  expect(view.container.querySelector('a.btn')?.getAttribute('href')).toBe('/perfil');
});

test('a GitHub account linked to nobody shows the server\'s reason and keeps the visitor signed out', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'Ese GitHub no está vinculado a ningún entrenador.' }), { status: 401 })));
  startedOnGithub('login');
  const view = mountCallback('?code=code-5&state=state-1');
  await vi.waitFor(async () => {
    await settle();
    expect(view.container.querySelector('p.muted')?.textContent).toBe('Ese GitHub no está vinculado a ningún entrenador.');
  });
  expect(token()).toBeNull();
  expect(view.container.querySelector('a.btn')?.getAttribute('href')).toBe('/');
});

test('a sign-in PokeTokenBar started goes back to the app with the same query and leaves this tab\'s own sign-in alone', async () => {
  const sent = answering({});
  const replace = vi.fn();
  const realLocation = window.location;
  vi.stubGlobal('location', new Proxy({}, { get: (_, key) => (key === 'replace' ? replace : realLocation[key as keyof Location]) }));
  startedOnGithub('login');
  const query = '?code=code-8&state=poketokenbar.AbC-_9';
  const view = mountCallback(query);
  await settle();
  expect(replace.mock.calls).toEqual([[`tokenclash-poketokenbar://github${query}`]]);
  expect(view.container.querySelector('h2')?.textContent).toBe('Volviendo a PokeTokenBar…');
  expect(view.container.querySelector('p.muted')?.textContent).toBe('Si la app ya se abrió, puedes cerrar esta ventana.');
  expect(sent).toEqual([]);
  expect(JSON.parse(sessionStorage.getItem('tc_github')!).state, 'the tab\'s pending sign-in is still there').toBe('state-1');
  expect(token()).toBeNull();
});
