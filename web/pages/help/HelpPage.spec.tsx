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

test('the help lists every question first, grouped by theme, each linking to its topic on the page', async () => {
  const { main } = await mountHelp();
  expect(document.title).toBe('Ayuda · Token Clash');
  expect(main.querySelector('h1')?.textContent).toBe('Ayuda');
  const links = [...main.querySelectorAll<HTMLAnchorElement>('.help-index a[data-link]')];
  expect(links.map((link) => link.getAttribute('href'))).toEqual(topicIds(main).map((id) => `/ayuda#${id}`));
  expect(links.map((link) => link.textContent)).toEqual([...main.querySelectorAll('section.help-topic > h3')].map((heading) => heading.textContent));
  expect([...main.querySelectorAll('.help-index h2')].map((heading) => heading.textContent)).toEqual([...main.querySelectorAll('.help-group > h2')].map((heading) => heading.textContent));
  expect([...main.querySelectorAll('.help-group > h2')].map((heading) => heading.textContent)).toEqual([
    'Primeros pasos',
    'Formas de jugar',
    'Durante la pelea',
    'Colección, tienda y ranking',
    'Mirar y conversar',
    'Tu save y PokeTokenBar',
    'Tu cuenta',
  ]);
  expect(topicIds(main)).toEqual(expect.arrayContaining(['jugar', 'poketokenbar', 'save', 'modo-hacker', 'cuenta', 'celular', 'torneos', 'torre', 'github-en-la-app', 'espectadores']));
});

test('the search keeps only the topics whose text has every word, ignoring case and accents, and says when nothing matches', async () => {
  const { main } = await mountHelp();
  const search = main.querySelector<HTMLInputElement>('.help-head .search-field input[type="search"]')!;
  const type = async (text: string) => {
    fireEvent.input(search, { target: { value: text } });
    await settle();
  };
  const visibleTopics = () => [...main.querySelectorAll<HTMLElement>('section.help-topic')].filter((topic) => !topic.hidden).map((topic) => topic.id);
  const visibleLinks = () => [...main.querySelectorAll<HTMLElement>('.help-index li')].filter((item) => !item.hidden).map((item) => item.querySelector('a')!.getAttribute('href'));
  const visibleGroups = () => [...main.querySelectorAll<HTMLElement>('.help-group')].filter((group) => !group.hidden).map((group) => group.querySelector('h2')!.textContent);

  await type('GITHUB confirma NAVEGADOR');
  expect(visibleTopics()).toEqual(['github-en-la-app']);
  expect(visibleLinks()).toEqual(['/ayuda#github-en-la-app']);
  expect(visibleGroups()).toEqual(['Tu save y PokeTokenBar']);

  await type('eliminacion directa');
  expect(visibleTopics()).toEqual(['torneos']);

  await type('zzz');
  expect(visibleTopics()).toEqual([]);
  expect(visibleGroups()).toEqual([]);
  expect(main.querySelector('.help-empty')?.textContent).toBe('No encontramos nada con eso. Prueba con otra palabra.');

  await type('');
  expect(visibleTopics()).toEqual(topicIds(main));
  expect(main.querySelector('.help-empty')).toBeNull();
});

test('the GitHub topics link the app sign-in to linking GitHub in the profile', async () => {
  const { main } = await mountHelp();
  expect(main.querySelector('#github-en-la-app a[data-link]')?.getAttribute('href')).toBe('/ayuda#github');
  expect(main.querySelector('#github a[data-link]')?.getAttribute('href')).toBe('/perfil#cuenta');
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
  expect(links).toEqual(['/ayuda#poketokenbar', '/ayuda#github-en-la-app', '/ayuda#modo-hacker']);
});

test('the Terminal topic shows the guide for this server, links back to the PokeTokenBar topic, and each block copies its command', async () => {
  vi.stubGlobal('isSecureContext', true);
  const writeText = vi.fn(async (_text: string) => undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const { main } = await mountHelp();
  const guide = main.querySelector('#modo-hacker section.hacker')!;
  expect(guide.getAttribute('aria-label')).toBe('Modo hacker: subir el save automáticamente');
  expect([...guide.querySelectorAll('h3')].map((heading) => heading.textContent)).toEqual(['## Qué se envía', '## Seguridad', '## Instalación']);
  expect([...guide.querySelectorAll('.hk-steps > li > b')].map((title) => title.textContent)).toEqual(['Abre tu sesión', 'Crea el script', 'Actívalo', 'Pruébalo']);
  const script = guide.querySelectorAll('.hk-code code')[1].textContent!;
  expect(script).toContain(`--data-binary @"$SAVE" ${location.origin}/api/sync)`);
  expect(script).not.toContain("--proto '=https'");
  expect(guide.querySelectorAll('.hk-code code')[0].textContent).toContain(`--data-binary @- --write-out '\\n%{http_code}' ${location.origin}/api/login)`);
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
