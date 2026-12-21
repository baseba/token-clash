import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render } from '@solidjs/testing-library';
import { forgetSession, setMe } from './session.ts';
import { UpdateSavePanel } from './UpdateSavePanel.tsx';

const ASH = { id: 'u1', name: 'Ash', avatar: 'red', frame: null, wins: 3, losses: 1, hasPassword: false, rosterSize: 6, shinies: 0, totalTokens: 0, team: [], aiLevels: [], roster: [] };
const onScreen = (phone: boolean) => vi.stubGlobal('matchMedia', (query: string) => ({ matches: phone && query === '(max-width: 640px)' }));

beforeEach(() => {
  forgetSession();
  onScreen(false);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mountPanel() {
  return { view: render(() => <UpdateSavePanel onDone={() => undefined} />) };
}

test('on a phone the panel only explains that the save is uploaded from the computer', () => {
  onScreen(true);
  setMe(ASH);
  const { view } = mountPanel();
  expect(view.container.firstElementChild?.className).toBe('phone-save-note');
  expect(view.container.querySelector('.update-save')).toBeNull();
});

test('on a computer the panel uploads the exported file and points to the other ways in the help', () => {
  setMe(ASH);
  const { view } = mountPanel();
  expect(view.container.querySelector('.update-save .card h2')?.textContent).toBe('Actualizar tu save');
  expect(view.container.querySelector('#tname')).not.toBeNull();
  const help = view.container.querySelector<HTMLAnchorElement>('.update-save a[data-link]')!;
  expect([help.getAttribute('href'), help.closest('p')?.textContent]).toEqual(['/ayuda#save', '¿Prefieres que se suba solo? Mira las otras formas de subir tu save']);
});
