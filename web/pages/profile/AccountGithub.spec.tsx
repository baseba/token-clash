import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { forgetSession, me } from '../../state/session.ts';
import { toastState } from '../../state/toast.ts';
import { settle } from '../home/home.setup.tsx';
import { ashWithShop, fakeDialogs, mountPages, profileServer, signInAs, stopFollowingLinks, stubMotion } from './profile.setup.tsx';

const text = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
const buttons = (scope: Element) => [...scope.querySelectorAll<HTMLButtonElement>('button')].map(text);
const GITHUB = { 'GET /api/auth/github': () => ({ clientId: 'client-1' }) };

beforeAll(fakeDialogs);
beforeEach(() => {
  forgetSession();
  localStorage.clear();
  sessionStorage.clear();
  stubMotion(false);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => {
  stopFollowingLinks();
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function accountCard(main: HTMLElement) {
  fireEvent.click(main.querySelector('.profile-head button.account-open')!);
  await vi.waitFor(async () => {
    await settle();
    expect(main.querySelector('dialog.account-dlg .account-github')).not.toBeNull();
  });
  return main.querySelector('dialog.account-dlg .account-card')!;
}

test('an unlinked trainer is offered to link GitHub, which sends them to GitHub from this tab', async () => {
  profileServer({ routes: GITHUB });
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  const row = (await accountCard(main)).querySelector('.account-github')!;
  expect(text(row.querySelector('.account-text b'))).toBe('Entra también con GitHub');
  const assign = vi.fn();
  vi.stubGlobal('location', { origin: 'https://clash.example.com', assign });
  fireEvent.click([...row.querySelectorAll('button')].find((candidate) => text(candidate) === 'Vincular GitHub')!);
  await vi.waitFor(() => expect(assign).toHaveBeenCalledOnce());
  expect(new URL(assign.mock.calls[0][0]).searchParams.get('client_id')).toBe('client-1');
  expect(JSON.parse(sessionStorage.getItem('tc_github')!).intent).toBe('link');
});

test('a linked GitHub shows its login, lets an account without a password log out, and can be unlinked', async () => {
  const linked = ashWithShop({ hasPassword: false, github: 'ash-ketchum' });
  const sent = profileServer({ me: linked, routes: { ...GITHUB, 'DELETE /api/me/github': () => ({ me: ashWithShop({ hasPassword: false, github: null }) }) } });
  signInAs(linked);
  const { main } = await mountPages('/perfil');
  expect(main.querySelector('.profile-head button.account-open')?.classList.contains('needs-password')).toBe(false);
  const card = await accountCard(main);
  expect(buttons(card.querySelector('.account-head')!)).toEqual(['Agregar contraseña', 'Cerrar sesión']);
  expect(text(card.querySelector('.account-head .account-text b'))).toBe('Entras como Ash con GitHub desde cualquier dispositivo');
  expect(text(card.querySelector('.account-head .account-text small'))).not.toMatch(/solo vive en este navegador/);
  const row = card.querySelector('.account-github')!;
  expect(text(row.querySelector('.account-text b'))).toBe('GitHub vinculado: @ash-ketchum');
  fireEvent.click([...row.querySelectorAll('button')].find((candidate) => text(candidate) === 'Desvincular')!);
  await vi.waitFor(async () => {
    await settle();
    expect(me()?.github).toBeNull();
  });
  expect(sent.at(-1)).toEqual({ path: '/api/me/github', method: 'DELETE', body: undefined });
  expect(toastState().message).toBe('Desvinculaste tu GitHub');
  expect(text(card.querySelector('.account-github .account-text b'))).toBe('Entra también con GitHub');
  expect(buttons(card.querySelector('.account-head')!)).toEqual(['Agregar contraseña']);
  expect(text(card.querySelector('.account-head .account-text small'))).toMatch(/^Tu cuenta solo vive en este navegador/);
});
