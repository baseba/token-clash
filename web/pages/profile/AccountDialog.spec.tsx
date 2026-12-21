import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { syncRenameCommand } from '../help/HackerGuide.tsx';
import { forgetSession, me, token } from '../../auth/session.ts';
import { toastState } from '../../state/toast.ts';
import { settle } from '../home/home.setup.tsx';
import { ashWithShop, fakeDialogs, mountPages, profileServer, signInAs, stopFollowingLinks, stubMotion } from './profile.setup.tsx';

const text = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
const button = (scope: Element, label: string) => [...scope.querySelectorAll<HTMLButtonElement>('button')].find((candidate) => text(candidate) === label)!;
const accountDialog = (main: HTMLElement) => main.querySelector<HTMLDialogElement>('dialog.account-dlg')!;
const confirmDialog = (main: HTMLElement) => main.querySelector<HTMLDialogElement>('dialog.confirm-dlg')!;
const type = (input: HTMLInputElement, value: string) => {
  input.value = value;
  fireEvent.input(input);
};

beforeAll(fakeDialogs);
beforeEach(() => {
  forgetSession();
  localStorage.clear();
  stubMotion(false);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => {
  stopFollowingLinks();
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openAccount(main: HTMLElement) {
  fireEvent.click(main.querySelector('.profile-head button.account-open')!);
  await settle();
  return accountDialog(main);
}

test('/perfil#cuenta opens the account dialog as soon as the profile loads', async () => {
  profileServer();
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil#cuenta');
  const dialog = accountDialog(main);
  expect(dialog.open).toBe(true);
  expect(dialog.getAttribute('aria-label')).toBe('Tu cuenta');
  expect(text(dialog.querySelector('.account-dlg-body h2'))).toBe('Tu cuenta');
  expect(dialog.querySelector<HTMLInputElement>('#account-name-input')?.value).toBe('Ash');
  expect(dialog.querySelector('section.card.account-card#cuenta')).not.toBeNull();
  fireEvent.click(dialog);
  expect(dialog.open).toBe(false);
});

test('without a password the card offers to add one, checks it, saves it and clears the reminder on close', async () => {
  const sent = profileServer({ me: ashWithShop({ hasPassword: false }), routes: { 'PUT /api/me/password': () => ({ me: ashWithShop({ hasPassword: true }) }) } });
  signInAs(ashWithShop({ hasPassword: false }));
  const { main } = await mountPages('/perfil');
  const dialog = await openAccount(main);
  const card = dialog.querySelector('.account-card')!;
  expect(text(card.querySelector('.account-text b'))).toBe('Juega desde cualquier dispositivo');
  expect(text(card.querySelector('.account-text small'))).toBe('Tu cuenta solo vive en este navegador. Con una contraseña entras como Ash desde cualquier lado, con el mismo save, y no la pierdes si borras los datos del navegador.');
  const toggle = button(card, 'Agregar contraseña');
  expect(toggle.className).toBe('btn sm primary');
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(toggle);
  await settle();
  expect(text(toggle)).toBe('Cancelar');
  expect(card.querySelector('#acur')).toBeNull();
  expect(card.querySelector('label[for="apass"]')?.textContent).toBe('Contraseña');
  const password = card.querySelector<HTMLInputElement>('#apass')!;
  const repeated = card.querySelector<HTMLInputElement>('#apass2')!;
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(document.activeElement).toBe(password);
  type(password, 'short');
  type(repeated, 'short');
  fireEvent.submit(card.querySelector('form.account-form')!);
  await settle();
  expect(text(card.querySelector('.error'))).toBe('La contraseña necesita al menos 8 caracteres.');
  type(repeated, 'shorter1');
  type(password, 'longenough');
  fireEvent.submit(card.querySelector('form.account-form')!);
  await settle();
  expect(text(card.querySelector('.error'))).toBe('Las contraseñas no coinciden.');
  type(repeated, 'longenough');
  fireEvent.submit(card.querySelector('form.account-form')!);
  await settle();
  await settle();
  expect(sent.at(-1)).toEqual({ path: '/api/me/password', method: 'PUT', body: { password: 'longenough' } });
  expect(toastState().message).toBe('Listo: ya puedes entrar desde cualquier dispositivo');
  expect(card.querySelector('form.account-form')).toBeNull();
  expect(text(card.querySelector('.account-text b'))).toBe('Entras como Ash desde cualquier dispositivo');
  const account = main.querySelector('.profile-head button.account-open')!;
  expect(account.classList.contains('needs-password')).toBe(true);
  fireEvent.click(dialog.querySelector('.info-close')!);
  await settle();
  expect(account.classList.contains('needs-password')).toBe(false);
  expect(account.getAttribute('data-tip')).toBe('Nombre, contraseña y sesión');
});

test('with a password the card changes it with the current one and shows a refusal without closing', async () => {
  const sent = profileServer({
    routes: {
      'PUT /api/me/password': () => {
        throw new Error('La contraseña actual no es correcta.');
      },
    },
  });
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  const card = (await openAccount(main)).querySelector('.account-card')!;
  expect(text(card.querySelector('.account-text b'))).toBe('Entras como Ash desde cualquier dispositivo');
  fireEvent.click(button(card, 'Cambiar contraseña'));
  await settle();
  expect(card.querySelector('label[for="apass"]')?.textContent).toBe('Contraseña nueva');
  expect(document.activeElement).toBe(card.querySelector('#acur'));
  type(card.querySelector<HTMLInputElement>('#acur')!, 'oldsecret');
  type(card.querySelector<HTMLInputElement>('#apass')!, 'newsecret1');
  type(card.querySelector<HTMLInputElement>('#apass2')!, 'newsecret1');
  fireEvent.submit(card.querySelector('form.account-form')!);
  await settle();
  await settle();
  expect(sent.at(-1)?.body).toEqual({ password: 'newsecret1', currentPassword: 'oldsecret' });
  expect(text(card.querySelector('.error'))).toBe('La contraseña actual no es correcta.');
  expect(button(card, 'Guardar').disabled).toBe(false);
});

test('logging out forgets the session on this device and goes home', async () => {
  const sent = profileServer({ routes: { 'POST /api/logout': () => ({}) } });
  signInAs(ashWithShop());
  const { main, elsewhere } = await mountPages('/perfil');
  fireEvent.click(button((await openAccount(main)).querySelector('.account-card')!, 'Cerrar sesión'));
  await settle();
  await settle();
  expect(sent.at(-1)).toEqual({ path: '/api/logout', method: 'POST', body: undefined });
  expect(token()).toBeNull();
  expect(me()).toBeNull();
  expect(toastState().message).toBe('Cerraste sesión en este dispositivo');
  expect(elsewhere()).toBe('/');
});

test('logging out forgets the session on this device even when the server does not answer, and says so', async () => {
  profileServer({ routes: { 'POST /api/logout': () => Promise.reject(new Error('Sin conexión')) } });
  signInAs(ashWithShop());
  const { main, elsewhere } = await mountPages('/perfil');
  fireEvent.click(button((await openAccount(main)).querySelector('.account-card')!, 'Cerrar sesión'));
  await settle();
  await settle();
  expect(token()).toBeNull();
  expect(me()).toBeNull();
  expect(localStorage.getItem('tc_token')).toBeNull();
  expect(toastState().message).toBe('Cerraste sesión en este dispositivo. El servidor no respondió, así que la sesión podría seguir abierta allá.');
  expect(elsewhere()).toBe('/');
});

test('renaming without a password saves at once and updates the head and the field', async () => {
  const sent = profileServer({ me: ashWithShop({ hasPassword: false }), routes: { 'PUT /api/me': () => ({ me: { name: 'Gary' } }) } });
  signInAs(ashWithShop({ hasPassword: false }));
  const { main } = await mountPages('/perfil');
  const dialog = await openAccount(main);
  const input = dialog.querySelector<HTMLInputElement>('#account-name-input')!;
  input.value = '   ';
  fireEvent.submit(dialog.querySelector('form.account-name')!);
  expect(input.value).toBe('Ash');
  input.value = ' Gary ';
  fireEvent.submit(dialog.querySelector('form.account-name')!);
  await settle();
  await settle();
  expect(sent.at(-1)).toEqual({ path: '/api/me', method: 'PUT', body: { name: 'Gary' } });
  expect(toastState().message).toBe('Nombre guardado');
  expect(text(main.querySelector('.profile-head h1'))).toBe('Gary');
  expect(input.value).toBe('Gary');
  expect(confirmDialog(main).open).toBe(false);
});

test('renaming with a password asks first, then shows the command that keeps the automatic save working', async () => {
  const sent = profileServer({ routes: { 'PUT /api/me': () => ({ me: { name: 'Gary' } }) } });
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  const dialog = await openAccount(main);
  const input = dialog.querySelector<HTMLInputElement>('#account-name-input')!;
  input.value = 'Gary';
  fireEvent.submit(dialog.querySelector('form.account-name')!);
  await settle();
  const confirm = confirmDialog(main);
  expect(confirm.open).toBe(true);
  expect(text(confirm.querySelector('.rename-confirm h2'))).toBe('¿Cambiar tu nombre a Gary?');
  expect(sent.map((request) => request.method)).not.toContain('PUT');
  fireEvent.click(button(confirm, 'Cambiar nombre'));
  await settle();
  await settle();
  expect(sent.at(-1)).toEqual({ path: '/api/me', method: 'PUT', body: { name: 'Gary' } });
  expect(text(confirm.querySelector('.rename-confirm h2'))).toBe('Ahora eres Gary');
  expect(confirm.querySelector('.hk-code code')?.textContent).toBe(syncRenameCommand('Gary'));
  expect(syncRenameCommand("O'Hara")).toBe(`printf '%s' 'O'\\''Hara' > ~/Library/Application\\ Support/TokenClash/usuario`);
  fireEvent.click(button(confirm, 'Listo'));
  expect(confirm.open).toBe(false);
  expect(text(main.querySelector('.profile-head h1'))).toBe('Gary');
});

test('a refused rename keeps the confirmation open to try again', async () => {
  profileServer({
    routes: {
      'PUT /api/me': () => {
        throw new Error('Ese nombre ya existe');
      },
    },
  });
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  const dialog = await openAccount(main);
  dialog.querySelector<HTMLInputElement>('#account-name-input')!.value = 'Misty';
  fireEvent.submit(dialog.querySelector('form.account-name')!);
  await settle();
  const rename = button(confirmDialog(main), 'Cambiar nombre');
  fireEvent.click(rename);
  await settle();
  await settle();
  expect(toastState().message).toBe('Ese nombre ya existe');
  expect(rename.disabled).toBe(false);
  expect(text(confirmDialog(main).querySelector('h2'))).toBe('¿Cambiar tu nombre a Misty?');
});
