import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { forgetSession } from '../../state/session.ts';
import { AccessCard } from './AccessCard.tsx';

const onScreen = (phone: boolean) => vi.stubGlobal('matchMedia', (query: string) => ({ matches: phone && query === '(max-width: 640px)' }));

beforeEach(() => forgetSession());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mountAccess() {
  const view = render(() => <AccessCard onDone={() => undefined} />);
  const access = view.container.querySelector('.access')!;
  const tabs = [...access.querySelectorAll<HTMLButtonElement>('.segmented.access-tabs > button.seg-item')];
  const pressed = () => tabs.map((tab) => tab.getAttribute('aria-pressed'));
  return { access, tabs, pressed };
}

test('on a computer the card opens on creating an account with the save, and switches to logging in', () => {
  onScreen(false);
  const { access, tabs, pressed } = mountAccess();
  const group = access.querySelector('.access-tabs')!;
  expect([group.getAttribute('role'), group.getAttribute('aria-label')]).toEqual(['group', 'Cómo entrar']);
  expect(tabs.map((tab) => [tab.type, tab.textContent])).toEqual([
    ['button', 'Crear cuenta'],
    ['button', 'Iniciar sesión'],
  ]);
  expect(pressed()).toEqual(['true', 'false']);
  expect(access.querySelector('.phone-save-note')).toBeNull();
  expect(access.querySelector('.card h2')?.textContent).toBe('Trae tu equipo');
  fireEvent.click(tabs[1]);
  flush();
  expect(pressed()).toEqual(['false', 'true']);
  expect(access.querySelector('form.card h2')?.textContent).toBe('Entra a tu cuenta');
  expect(access.querySelector('#tname')).toBeNull();
});

test('on a phone the card opens on logging in, and creating an account first warns that the save comes from the computer', () => {
  onScreen(true);
  const { access, tabs, pressed } = mountAccess();
  expect(pressed()).toEqual(['false', 'true']);
  expect(access.querySelector('form.card #luser')).not.toBeNull();
  fireEvent.click(tabs[0]);
  flush();
  const note = access.querySelector('.phone-save-note')!;
  expect(note.querySelector('svg.g-laptop')).not.toBeNull();
  expect(note.querySelector('b')?.textContent).toBe('El save se sube desde el computador. ');
  expect(note.nextElementSibling?.querySelector('#tname')).not.toBeNull();
});
