import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { forgetSession, setMe } from '../../state/session.ts';
import { toastState } from '../../state/toast.ts';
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
  Reflect.deleteProperty(navigator, 'clipboard');
});

function mountPanel() {
  const view = render(() => <UpdateSavePanel onDone={() => undefined} />);
  const tabs = () => [...view.container.querySelectorAll<HTMLButtonElement>('.update-save-tabs > button.seg-item')];
  return { view, tabs };
}

test('on a phone the panel only explains that the save is uploaded from the computer', () => {
  onScreen(true);
  setMe(ASH);
  const { view } = mountPanel();
  expect(view.container.firstElementChild?.className).toBe('phone-save-note');
  expect(view.container.querySelector('.update-save')).toBeNull();
});

test('without a password the hacker mode is locked: it says why and stays on the file upload', () => {
  setMe(ASH);
  const { view, tabs } = mountPanel();
  const group = view.container.querySelector('.update-save-tabs')!;
  expect([group.getAttribute('role'), group.getAttribute('aria-label')]).toEqual(['group', 'Cómo actualizar tu save']);
  const [fileTab, hackerTab] = tabs();
  expect([fileTab.textContent, fileTab.getAttribute('aria-pressed'), fileTab.querySelector('svg.g-box') !== null]).toEqual([' Subir archivo', 'true', true]);
  expect([hackerTab.className, hackerTab.textContent, hackerTab.getAttribute('aria-pressed'), hackerTab.getAttribute('aria-disabled')]).toEqual(['seg-item hacker-tab is-locked', ' Modo hacker', 'false', 'true']);
  expect([hackerTab.dataset.tip, hackerTab.dataset.tipNote]).toEqual(['Primero agrega una contraseña en tu perfil', 'El save automático entra con tu nombre de entrenador y tu contraseña.']);
  fireEvent.click(hackerTab);
  flush();
  expect(toastState().message).toBe('Primero agrega una contraseña en tu perfil');
  expect(view.container.querySelector('.card h2')?.textContent).toBe('Actualizar tu save');
  expect(view.container.querySelector('.hacker')).toBeNull();
});

test('with a password the hacker mode shows the terminal guide for this server, and each block copies its command', async () => {
  setMe({ ...ASH, hasPassword: true });
  vi.stubGlobal('isSecureContext', true);
  const writeText = vi.fn(async (_text: string) => undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const { view, tabs } = mountPanel();
  expect(tabs()[1].className).toBe('seg-item hacker-tab');
  expect(tabs()[1].textContent).toBe('>_ Modo hacker');
  fireEvent.click(tabs()[1]);
  flush();
  expect(tabs().map((tab) => tab.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
  const guide = view.container.querySelector('section.hacker')!;
  expect(guide.getAttribute('aria-label')).toBe('Modo hacker: subir el save automáticamente');
  expect([...guide.querySelectorAll('h3')].map((heading) => heading.textContent)).toEqual(['## Qué se envía', '## Seguridad', '## Instalación']);
  expect([...guide.querySelectorAll('.hk-steps > li > b')].map((title) => title.textContent)).toEqual(['Guarda tu usuario y contraseña', 'Crea el script', 'Actívalo', 'Pruébalo']);
  const script = guide.querySelectorAll('.hk-code code')[1].textContent!;
  expect(script).toContain(`--data-binary @"$SAVE" ${location.origin}/api/sync)`);
  expect(script).not.toContain("--proto '=https'");
  expect(guide.querySelector('a[data-link]')?.getAttribute('href')).toBe('/coleccion#poketokenbar');
  expect(guide.querySelector('details.hk-details > summary')?.textContent).toBe('Desinstalar');
  fireEvent.click(guide.querySelector<HTMLButtonElement>('.hk-code button.hk-copy')!);
  await vi.waitFor(() => expect(writeText).toHaveBeenCalledOnce());
  expect(writeText.mock.calls[0][0]).toBe(guide.querySelector('.hk-code code')!.textContent);
  fireEvent.click(tabs()[0]);
  flush();
  expect(view.container.querySelector('.hacker')).toBeNull();
  expect(view.container.querySelector('#tname')).not.toBeNull();
});
