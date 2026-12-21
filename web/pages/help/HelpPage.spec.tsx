import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { forgetSession, setMe } from '../../auth/session.ts';
import { mountAt, settle, trainer } from '../home/home.setup.tsx';
import { HelpPage } from './HelpPage.tsx';

const mountHelp = () => mountAt('/', () => <HelpPage />);
const topicIds = (main: HTMLElement) => [...main.querySelectorAll<HTMLElement>('section.help-topic')].map((topic) => topic.id);

beforeEach(() => forgetSession());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'clipboard');
});

test('the help lists every question first, each linking to its topic on the page', async () => {
  const { main } = await mountHelp();
  expect(document.title).toBe('Ayuda · Token Clash');
  expect(main.querySelector('h1')?.textContent).toBe('Ayuda');
  const links = [...main.querySelectorAll<HTMLAnchorElement>('.help-index a[data-link]')];
  expect(links.map((link) => link.getAttribute('href'))).toEqual(topicIds(main).map((id) => `/ayuda#${id}`));
  expect(links.map((link) => link.textContent)).toEqual([...main.querySelectorAll('section.help-topic > h2')].map((heading) => heading.textContent));
  expect(topicIds(main)).toEqual(['jugar', 'poketokenbar', 'save', 'modo-hacker', 'cuenta', 'celular']);
});

test('the PokeTokenBar topic gives the install command for this server', async () => {
  const { main } = await mountHelp();
  const topic = main.querySelector<HTMLElement>('#poketokenbar')!;
  expect(topic.querySelector('code.install-command')?.textContent).toBe(`curl -fsSL ${location.origin}/poketokenbar/install.sh | bash -s ${location.origin}`);
  expect(topic.textContent).toContain('brew uninstall --cask poke-token-bar');
});

test('the save topic links to the app and the Terminal ways on the same page', async () => {
  const { main } = await mountHelp();
  const links = [...main.querySelectorAll<HTMLAnchorElement>('#save a[data-link]')].map((link) => link.getAttribute('href'));
  expect(links).toEqual(['/ayuda#poketokenbar', '/ayuda#modo-hacker']);
});

test('the Terminal topic shows the guide for this server, links back to the PokeTokenBar topic, and each block copies its command', async () => {
  vi.stubGlobal('isSecureContext', true);
  const writeText = vi.fn(async (_text: string) => undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const { main } = await mountHelp();
  const guide = main.querySelector('#modo-hacker section.hacker')!;
  expect(guide.getAttribute('aria-label')).toBe('Modo hacker: subir el save automáticamente');
  expect([...guide.querySelectorAll('h3')].map((heading) => heading.textContent)).toEqual(['## Qué se envía', '## Seguridad', '## Instalación']);
  expect([...guide.querySelectorAll('.hk-steps > li > b')].map((title) => title.textContent)).toEqual(['Guarda tu usuario y contraseña', 'Crea el script', 'Actívalo', 'Pruébalo']);
  const script = guide.querySelectorAll('.hk-code code')[1].textContent!;
  expect(script).toContain(`--data-binary @"$SAVE" ${location.origin}/api/sync)`);
  expect(script).not.toContain("--proto '=https'");
  expect(guide.querySelector('a[data-link]')?.getAttribute('href')).toBe('/ayuda#poketokenbar');
  expect(guide.querySelector('details.hk-details > summary')?.textContent).toBe('Desinstalar');
  fireEvent.click(guide.querySelector<HTMLButtonElement>('.hk-code button.hk-copy')!);
  await vi.waitFor(() => expect(writeText).toHaveBeenCalledOnce());
  expect(writeText.mock.calls[0][0]).toBe(guide.querySelector('.hk-code code')!.textContent);
});

test('a trainer without a password is told to add one before the Terminal guide', async () => {
  const { main } = await mountHelp();
  const note = () => main.querySelector('#modo-hacker > p')!;
  expect(note().textContent).toBe('Entra con tu nombre de entrenador y tu contraseña de Token Clash.');
  setMe(trainer({ hasPassword: false }));
  await settle();
  expect(note().querySelector('a[data-link]')?.getAttribute('href')).toBe('/perfil#cuenta');
  expect(note().textContent).toBe('Entra con tu nombre de entrenador y tu contraseña, y tu cuenta todavía no tiene una: agrégala en tu perfil antes de seguir.');
});
