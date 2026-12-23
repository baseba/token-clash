import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { compact } from '../../lib/format.ts';
import { music } from '../../state/audio.ts';
import { forgetSession } from '../../auth/session.ts';
import { toastState } from '../../state/toast.ts';

const toastText = () => String(toastState().message);
import { button, CHARIZARD, click, collectionServer, collector, currentURL, makeDirty, monDetail, mountCollection, settle, signInAs, SQUIRTLE } from './collection.setup.tsx';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});
beforeEach(() => {
  forgetSession();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.spyOn(music, 'sfx').mockImplementation(() => undefined);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const cells = (main: HTMLElement) => [...main.querySelectorAll<HTMLElement>('.party-row .party-cell')];
const filledNames = (main: HTMLElement) => cells(main).map((cell) => (cell.classList.contains('empty') ? '???' : cell.querySelector('.name-plate b')?.textContent?.trim()));
const card = (main: HTMLElement, name: string) => main.querySelector<HTMLElement>(`.collection .coll-card[aria-label="Editar a ${name}"]`)!;

test('signed out, /coleccion sends the browser home, replacing the history entry', async () => {
  const before = window.history.length;
  const { elsewhere } = await mountCollection('/coleccion');
  expect(currentURL()).toBe('/');
  expect(window.history.length).toBe(before);
  expect(elsewhere()).toBe('/');
});

test('while the session loads the page shows its loading screen, then the collection head with the trainer totals', async () => {
  collectionServer({ me: collector({ totalTokens: 12_300_000 }) });
  signInAs(collector({ totalTokens: 12_300_000 }));
  const { main } = await mountCollection('/coleccion');
  expect(document.title).toBe('Colección · Token Clash');
  expect(main.querySelector('.coll-page-head h1')?.textContent).toBe('Colección');
  expect([...main.querySelectorAll('.coll-page-head .chip')].map((chip) => chip.textContent?.trim())).toEqual(['5 Pokémon', '2 shiny', `${compact(12_300_000)} tokens`]);
  expect(main.querySelector('.coll-page-head .chip[data-tip]')?.getAttribute('data-tip')).toBe('Tokens totales según PokeTokenBar');
});

test('the party board shows the team in order with the leader tag and empty slots, and the team count', async () => {
  collectionServer({ me: collector() });
  signInAs(collector());
  const { main } = await mountCollection('/coleccion');
  expect(main.querySelector('.team-head h2')?.textContent).toBe('Tu equipo 2/6');
  expect(filledNames(main)).toEqual(['Charizard', 'Pikachu♂', '???', '???', '???', '???']);
  const [lead, second] = cells(main);
  expect(lead.querySelector('.lead-tag')?.textContent).toBe('Líder');
  expect(second.querySelector('.lead-tag')).toBeNull();
  expect(lead.getAttribute('aria-label')).toBe('Charizard, puesto 1. Enter para editar.');
  expect(lead.getAttribute('draggable')).toBe('true');
  expect(lead.querySelector('.ball-frame.md .ball-mon')).not.toBeNull();
  expect(cells(main)[2].getAttribute('aria-label')).toBe('Elige un Pokémon de tu colección');
  expect(main.querySelector('.party-board .hint')?.textContent).toBe('Arrastra para ordenar · el líder abre la pelea · antes de cada combate eliges 3 de estos 6');
});

test('the + on a collection card adds it to the party, pops its new cell and flips to ✓; ✕ on the cell removes it again', async () => {
  const sent = collectionServer({ me: collector() });
  signInAs(collector());
  const { main } = await mountCollection('/coleccion');
  const add = card(main, 'Squirtle').querySelector<HTMLButtonElement>('.col-add')!;
  expect(add.textContent).toBe('+');
  expect(add.getAttribute('aria-label')).toBe('Agregar a Squirtle al equipo');
  await click(add);
  expect(sent.at(-1)).toEqual({ path: '/api/me', method: 'PUT', body: { team: ['6', '25', '7'] } });
  expect(filledNames(main).slice(0, 3)).toEqual(['Charizard', 'Pikachu♂', 'Squirtle']);
  expect(cells(main)[2].classList.contains('pop')).toBe(true);
  expect(card(main, 'Squirtle').classList.contains('in-party')).toBe(true);
  expect(card(main, 'Squirtle').querySelector('.col-add')?.textContent).toBe('✓');
  await click(cells(main)[2].querySelector('.cell-remove')!);
  expect(sent.at(-1)?.body).toEqual({ team: ['6', '25'] });
  expect(filledNames(main)[2]).toBe('???');
});

test('the last Pokémon of the team cannot leave it', async () => {
  const sent = collectionServer({ me: collector({ team: ['6'] }) });
  signInAs(collector({ team: ['6'] }));
  const { main } = await mountCollection('/coleccion');
  await click(cells(main)[0].querySelector('.cell-remove')!);
  expect(sent.filter((request) => request.method === 'PUT')).toEqual([]);
  expect(toastText()).toBe('Tu equipo necesita al menos un Pokémon.');
});

test('a species with several variants is one card, and the switch in the editor turns it shiny', async () => {
  const sent = collectionServer({ me: collector() });
  signInAs(collector());
  const { main } = await mountCollection('/coleccion');
  expect(main.querySelectorAll('.collection .coll-card[aria-label="Editar a Pikachu"]').length).toBe(1);
  await click(card(main, 'Pikachu'));
  await click(main.querySelector('.mon-panel input[aria-label="Pikachu shiny"]')!);
  expect(sent.filter((request) => request.method === 'PUT').map((request) => request.body)).toEqual([{ preferred: '25s' }]);
  expect(currentURL()).toBe('/coleccion?p=25s');
  expect(main.querySelector<HTMLInputElement>('.mon-panel input[aria-label="Pikachu shiny"]')?.checked).toBe(true);
});

const traitChip = (main: Element, label: string) => [...main.querySelectorAll('.trait-chip')].find((chip) => chip.textContent === label)!;

test('a filter shows the variant that matches, and adding it swaps the one in the team in place and explains the swap', async () => {
  const sent = collectionServer({ me: collector() });
  signInAs(collector());
  const { main } = await mountCollection('/coleccion');
  await click(traitChip(main, 'Shiny'));
  await click(card(main, 'Pikachu').querySelector('.col-add')!);
  expect(sent.at(-1)?.body).toEqual({ team: ['6', '25s'] });
  expect(toastText()).toBe('Solo puedes llevar un Pikachu: cambié el normal por el shiny.');
  expect(cells(main)[1].classList.contains('pop')).toBe(true);
});

test('a full party shakes and refuses a seventh Pokémon', async () => {
  const roster = collector().roster;
  const full = collector({ team: ['1', '6', '7', '25', 'a', 'b'], roster: [...roster, { ...SQUIRTLE, uid: 'a', speciesId: 100, dex: 100, species: 100, name: 'Voltorb' }, { ...SQUIRTLE, uid: 'b', speciesId: 101, dex: 101, species: 101, name: 'Electrode' }, { ...SQUIRTLE, uid: 'c', speciesId: 102, dex: 102, species: 102, name: 'Exeggcute' }] });
  const sent = collectionServer({ me: full });
  signInAs(full);
  const { main } = await mountCollection('/coleccion');
  await click(card(main, 'Exeggcute').querySelector('.col-add')!);
  expect(sent.filter((request) => request.method === 'PUT')).toEqual([]);
  expect(main.querySelector('.party-row')?.classList.contains('shake')).toBe(true);
  expect(toastText()).toBe('Tu equipo ya tiene 6: quita uno primero.');
});

test('arrow keys move a party cell left and right, and Enter opens it', async () => {
  const sent = collectionServer({ me: collector({ team: ['6', '25', '1'] }) });
  signInAs(collector({ team: ['6', '25', '1'] }));
  const { main } = await mountCollection('/coleccion');
  fireEvent.keyDown(cells(main)[1], { key: 'ArrowLeft' });
  await settle();
  expect(sent.at(-1)?.body).toEqual({ team: ['25', '6', '1'] });
  fireEvent.keyDown(cells(main)[2], { key: 'ArrowRight' });
  await settle();
  expect(sent.filter((request) => request.method === 'PUT').length).toBe(1);
  fireEvent.keyDown(cells(main)[1], { key: 'ArrowRight' });
  await settle();
  expect(sent.at(-1)?.body).toEqual({ team: ['25', '1', '6'] });
  fireEvent.keyDown(cells(main)[0], { key: 'Enter' });
  await settle();
  expect(currentURL()).toBe('/coleccion?p=25');
});

test('dragging a party cell onto another moves it there', async () => {
  const sent = collectionServer({ me: collector({ team: ['6', '25', '1'] }) });
  signInAs(collector({ team: ['6', '25', '1'] }));
  const { main } = await mountCollection('/coleccion');
  const dataTransfer = { effectAllowed: '' };
  fireEvent.dragStart(cells(main)[0], { dataTransfer });
  await settle();
  expect(cells(main)[0].classList.contains('dragging')).toBe(true);
  fireEvent.dragOver(cells(main)[2]);
  await settle();
  expect(cells(main)[2].classList.contains('drop-target')).toBe(true);
  fireEvent.drop(cells(main)[2]);
  await settle();
  await settle();
  expect(sent.at(-1)?.body).toEqual({ team: ['25', '1', '6'] });
  expect(dataTransfer.effectAllowed).toBe('move');
  expect(main.querySelector('.drop-target')).toBeNull();
});

test('the pencil asks for a nickname and saves it', async () => {
  const sent = collectionServer({ me: collector() });
  signInAs(collector());
  vi.spyOn(window, 'prompt').mockReturnValue('Chari');
  const { main } = await mountCollection('/coleccion?p=6');
  await click(main.querySelector('.mon-rename')!);
  expect(window.prompt).toHaveBeenCalledWith('Apodo para Charizard (vacío para quitarlo)', '');
  expect(sent.at(-1)).toEqual({ path: '/api/me', method: 'PUT', body: { nickname: { id: '6', name: 'Chari' } } });
  expect(card(main, 'Chari')).not.toBeNull();
  expect(filledNames(main)[0]).toBe('Chari');
  expect(main.querySelector('.panel-side h2')?.textContent).toContain('Chari');
});

test('the shiny switch of a card changes it without leaving the list or opening the editor', async () => {
  const sent = collectionServer({ me: collector() });
  signInAs(collector());
  const { main } = await mountCollection('/coleccion');
  expect(card(main, 'Pikachu').querySelector('.look-count')).toBeNull();
  await click(card(main, 'Pikachu').querySelector('input[aria-label="Pikachu shiny"]')!);
  expect(sent.at(-1)?.body).toEqual({ preferred: '25s' });
  expect(currentURL()).toBe('/coleccion');
  expect(card(main, 'Bulbasaur').querySelector('[role="switch"]')).toBeNull();
});

test('choosing a variant prefers the one unlocked and keeps the picker open', async () => {
  const silvally = { ...SQUIRTLE, uid: 's', speciesId: 773, dex: 773, species: 773, name: 'Silvally', speciesName: 'Silvally' };
  const owner = collector({ roster: [silvally, { ...silvally, uid: 'sf', speciesId: 30240, name: 'Silvally Tipo Fuego', speciesName: 'Silvally Tipo Fuego' }], team: ['s'] });
  const sent = collectionServer({ me: owner });
  signInAs(owner);
  const { main } = await mountCollection('/coleccion');
  expect(card(main, 'Silvally').querySelector('.look-count')?.textContent).toBe('2 variantes');
  await click(card(main, 'Silvally').querySelector('.look-count')!);
  await click(main.querySelector('.look-option[aria-label="Silvally Tipo Fuego"]')!);
  expect(sent.find((request) => request.method === 'PUT')).toEqual({ path: '/api/me', method: 'PUT', body: { preferred: 'sf' } });
  expect(main.querySelector<HTMLDialogElement>('.looks-dlg')?.open).toBe(true);
});

test('the roster filters narrow the collection and the count says how many show', async () => {
  collectionServer({ me: collector() });
  signInAs(collector());
  const { main } = await mountCollection('/coleccion');
  expect(main.querySelector('.coll-count')?.textContent).toBe('4 Pokémon');
  const search = main.querySelector<HTMLInputElement>('.coll-filters input[type="search"]')!;
  search.value = 'PIKA';
  fireEvent.input(search);
  await settle();
  expect(main.querySelector('.coll-count')?.textContent).toBe('1 de 4');
  await click(traitChip(main, 'Con variantes'));
  expect(main.querySelectorAll('.collection .coll-card').length).toBe(0);
  await click(traitChip(main, 'Con variantes'));
  expect(main.querySelectorAll('.collection .coll-card').length).toBe(1);
  search.value = 'mew';
  fireEvent.input(search);
  await settle();
  expect(main.querySelector('.collection p.muted')?.textContent).toBe('Ningún Pokémon coincide con el filtro.');
});

test('clicking a collection card selects it, opens the sheet, plays its cry and puts it in the URL without leaving the page', async () => {
  collectionServer({ me: collector() });
  signInAs(collector());
  const { main } = await mountCollection('/coleccion');
  expect(main.querySelector('.mon-sheet')?.classList.contains('is-open')).toBe(false);
  expect(main.querySelector('.panel-side')).toBeNull();
  await click(card(main, 'Squirtle'));
  expect(currentURL()).toBe('/coleccion?p=7');
  expect(main.querySelector('.mon-sheet')?.classList.contains('is-open')).toBe(true);
  expect(music.sfx).toHaveBeenCalledWith('cry', { sprite: '7' });
  expect(card(main, 'Squirtle').classList.contains('selected')).toBe(true);
  expect(card(main, 'Charizard').classList.contains('selected')).toBe(false);
  expect(main.querySelector('.panel-side h2')?.textContent).toContain('Squirtle');
  expect(main.querySelector('.mon-sheet-bar .sheet-title')?.textContent).toBe('Squirtle');
});

test('?p= picks the Pokémon on load, opens the sheet and plays its cry once', async () => {
  collectionServer({ me: collector() });
  signInAs(collector());
  const { main } = await mountCollection('/coleccion?p=25');
  expect(main.querySelector('.mon-sheet.is-open')).not.toBeNull();
  expect(cells(main)[1].classList.contains('selected')).toBe(true);
  expect(music.sfx).toHaveBeenCalledTimes(1);
  expect(music.sfx).toHaveBeenCalledWith('cry', { sprite: '25' });
});

test('the sheet bar pages through the team, makes the selected one leader and goes back closing the sheet', async () => {
  const sent = collectionServer({ me: collector({ team: ['6', '25', '1'] }) });
  signInAs(collector({ team: ['6', '25', '1'] }));
  const { main } = await mountCollection('/coleccion?p=25');
  const bar = main.querySelector<HTMLElement>('.mon-sheet-bar')!;
  expect(bar.querySelector('.sheet-pager span')?.textContent).toBe('2 de 3');
  await click(bar.querySelector('[aria-label="Siguiente"]')!);
  expect(currentURL()).toBe('/coleccion?p=1');
  expect(bar.querySelector('.sheet-pager span')?.textContent).toBe('3 de 3');
  expect(bar.querySelector<HTMLButtonElement>('[aria-label="Siguiente"]')!.disabled).toBe(true);
  await click(bar.querySelector('.sheet-lead')!);
  expect(sent.at(-1)?.body).toEqual({ team: ['1', '6', '25'] });
  expect(bar.querySelector('.sheet-lead')).toBeNull();
  expect(bar.querySelector<HTMLButtonElement>('[aria-label="Anterior"]')!.disabled).toBe(true);
  await click(button(bar, '← Volver'));
  expect(currentURL()).toBe('/coleccion');
  expect(main.querySelector('.mon-sheet')?.classList.contains('is-open')).toBe(false);
});

test('a Pokémon outside the team pages through the collection as it is listed', async () => {
  collectionServer({ me: collector() });
  signInAs(collector());
  const { main } = await mountCollection('/coleccion?p=7');
  const bar = main.querySelector<HTMLElement>('.mon-sheet-bar')!;
  expect(bar.querySelector('.sheet-pager')?.getAttribute('aria-label')).toBe('Tu colección');
  expect(bar.querySelector('.sheet-pager span')?.textContent).toBe('3 de 4');
  expect(bar.querySelector('.sheet-lead')).toBeNull();
  fireEvent.keyDown(window, { key: 'Escape' });
  await settle();
  expect(currentURL()).toBe('/coleccion');
});

test('the PokeTokenBar tool links to its help, and the save button toggles the save panel', async () => {
  collectionServer({ me: collector() });
  signInAs(collector());
  const { main } = await mountCollection('/coleccion');
  const gen9 = main.querySelector<HTMLAnchorElement>('.coll-page-head a.tool-btn')!;
  expect([gen9.getAttribute('href'), gen9.hasAttribute('data-link'), gen9.textContent]).toEqual(['/ayuda#poketokenbar', true, 'PokeTokenBar 6.ª a 9.ªCría Kalos a Paldea']);
  const saveButton = main.querySelector<HTMLButtonElement>('.coll-page-head button.tool-btn')!;
  const reimport = main.querySelector<HTMLElement>('.reimport')!;
  expect(reimport.hidden).toBe(true);
  await click(saveButton);
  expect(reimport.hidden).toBe(false);
  expect(saveButton.getAttribute('aria-expanded')).toBe('true');
  expect(reimport.querySelector('.update-save a[data-link]')?.getAttribute('href')).toBe('/ayuda#save');
});

test('the #poketokenbar link the PokeTokenBar update opens goes on to its help', async () => {
  collectionServer({ me: collector() });
  signInAs(collector());
  const { main } = await mountCollection('/coleccion#poketokenbar');
  expect(currentURL()).toBe('/ayuda#poketokenbar');
  expect(main.querySelector('.elsewhere')?.textContent).toBe('/ayuda');
});

test('a trainer without a password gets a nudge to add one', async () => {
  collectionServer({ me: collector({ hasPassword: false }) });
  signInAs(collector({ hasPassword: false }));
  const { main } = await mountCollection('/coleccion');
  const nudge = main.querySelector<HTMLAnchorElement>('a[href="/perfil#cuenta"]')!;
  expect(nudge.textContent).toBe('Agrega una contraseña');
  expect(nudge.closest('p')?.textContent).toBe('Tu cuenta solo vive en este navegador. Agrega una contraseña para jugar con el mismo save desde otro dispositivo.');
});

test('selecting a Pokémon while another is still loading never shows the stale one', async () => {
  let releaseCharizard!: () => void;
  const charizardLoaded = new Promise<void>((resolve) => (releaseCharizard = resolve));
  collectionServer({
    me: collector(),
    routes: {
      'GET /api/me/mons/6': async () => {
        await charizardLoaded;
        return { mon: monDetail(CHARIZARD) };
      },
    },
  });
  signInAs(collector());
  const { main } = await mountCollection('/coleccion?p=6');
  expect(main.querySelector('.mon-panel .loading-screen.compact')).not.toBeNull();
  await click(card(main, 'Pikachu'));
  expect(main.querySelector('.panel-side h2')?.textContent).toContain('Pikachu');
  releaseCharizard();
  await settle();
  await settle();
  expect(main.querySelector('.panel-side h2')?.textContent).toContain('Pikachu');
  expect(main.querySelectorAll('.panel-grid').length).toBe(1);
});

test('a failed load shows the error inside the panel', async () => {
  collectionServer({ me: collector(), routes: { 'GET /api/me/mons/6': () => { throw new Error('Ese Pokémon no es tuyo'); } } });
  signInAs(collector());
  const { main } = await mountCollection('/coleccion?p=6');
  expect(main.querySelector('.mon-panel p.error')?.textContent).toBe('Ese Pokémon no es tuyo');
});

test('an empty roster shows no cards and no editor', async () => {
  collectionServer({ me: collector({ team: [], roster: [], rosterSize: 0 }) });
  signInAs(collector({ team: [], roster: [], rosterSize: 0 }));
  const { main } = await mountCollection('/coleccion');
  expect(main.querySelectorAll('.coll-card').length).toBe(0);
  expect(main.querySelector('.panel-side')).toBeNull();
});

async function dirtyCharizard() {
  const sent = collectionServer({ me: collector() });
  signInAs(collector());
  const page = await mountCollection('/coleccion?p=6');
  await makeDirty(page.main);
  return { ...page, sent };
}

test('with unsaved changes, picking another Pokémon asks first and stays put when told to', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const { main } = await dirtyCharizard();
  await click(card(main, 'Squirtle'));
  expect(confirm).toHaveBeenCalledWith('Tienes cambios sin guardar. ¿Descartarlos?');
  expect(currentURL()).toBe('/coleccion?p=6');
  expect(main.querySelector('.panel-side h2')?.textContent).toContain('Charizard');
  expect(main.querySelector('.save-bar .sb-status')?.textContent).toBe('● Cambios sin guardar');
  confirm.mockReturnValue(true);
  await click(card(main, 'Squirtle'));
  expect(currentURL()).toBe('/coleccion?p=7');
  expect(main.querySelector('.panel-side h2')?.textContent).toContain('Squirtle');
});

test('with unsaved changes, picking the same Pokémon again and confirming reloads it without the changes', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const { main } = await dirtyCharizard();
  await click(card(main, 'Charizard'));
  expect(main.querySelector('.save-bar .sb-status')?.textContent).toBe('✓ Todo guardado');
});

test('with unsaved changes, ← Volver asks first, keeps the sheet open when told to, and discards once confirmed so nothing asks twice', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const { main, navigate } = await dirtyCharizard();
  await click(button(main.querySelector('.mon-sheet-bar')!, '← Volver'));
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(main.querySelector('.mon-sheet.is-open')).not.toBeNull();
  expect(currentURL()).toBe('/coleccion?p=6');
  confirm.mockReturnValue(true);
  await click(button(main.querySelector('.mon-sheet-bar')!, '← Volver'));
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(main.querySelector('.mon-sheet')?.classList.contains('is-open')).toBe(false);
  expect(currentURL()).toBe('/coleccion');
  expect(main.querySelector('.save-bar.dirty')).toBeNull();
  await click(card(main, 'Squirtle'));
  navigate('/stats');
  await settle();
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(currentURL()).toBe('/stats');
});

test('with unsaved changes, leaving for another page asks first and stays when told to, while ?p= and #hash changes never ask', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const { main, navigate, elsewhere } = await dirtyCharizard();
  navigate('/coleccion?p=6#poketokenbar', { scroll: false });
  await settle();
  expect(confirm).not.toHaveBeenCalled();
  navigate('/stats');
  await settle();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(currentURL()).toBe('/coleccion?p=6#poketokenbar');
  expect(main.querySelector('.save-bar.dirty')).not.toBeNull();
  confirm.mockReturnValue(true);
  navigate('/stats');
  await settle();
  expect(currentURL()).toBe('/stats');
  expect(elsewhere()).toBe('/stats');
});

test('with unsaved changes, the browser back button asks first and stays put when told to', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  collectionServer({ me: collector() });
  signInAs(collector());
  const { main, navigate } = await mountCollection('/stats');
  navigate('/coleccion?p=6');
  await settle();
  await settle();
  await makeDirty(main);
  const popped = new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }));
  window.history.back();
  await popped;
  await settle();
  await settle();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(currentURL()).toBe('/coleccion?p=6');
  expect(main.querySelector('.save-bar.dirty')).not.toBeNull();
});

test('with unsaved changes, closing the tab asks the browser to warn, and it stops once the page is gone', async () => {
  const { view } = await dirtyCharizard();
  const unload = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(true);
  view.unmount();
  const later = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(later);
  expect(later.defaultPrevented).toBe(false);
});

test('without changes nothing asks, and selecting never scrolls the page', async () => {
  const confirm = vi.spyOn(window, 'confirm');
  collectionServer({ me: collector() });
  signInAs(collector());
  const { main, navigate } = await mountCollection('/coleccion');
  vi.mocked(window.scrollTo).mockClear();
  await click(card(main, 'Squirtle'));
  expect(window.scrollTo).not.toHaveBeenCalled();
  const unload = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(false);
  navigate('/stats');
  await settle();
  expect(confirm).not.toHaveBeenCalled();
  expect(currentURL()).toBe('/stats');
});

test('the gender toggle of a card changes to the other one, and names the one in use', async () => {
  const male = { ...SQUIRTLE, uid: 'm', gender: 'male' as const };
  const female = { ...SQUIRTLE, uid: 'f', gender: 'female' as const };
  const sent = collectionServer({ me: collector({ roster: [male, female] }) });
  signInAs(collector({ roster: [male, female] }));
  const { main } = await mountCollection('/coleccion');
  await click(main.querySelector('[aria-label="Género de Squirtle: macho"]')!);
  expect(sent.at(-1)?.body).toEqual({ preferred: 'f' });
  expect(main.querySelector('[aria-label="Género de Squirtle: hembra"]')).not.toBeNull();
});

test('one switch turns every Pokémon shiny and back, and it reads as on only while all of them are', async () => {
  const sent = collectionServer({ me: collector() });
  signInAs(collector());
  const { main } = await mountCollection('/coleccion');
  const all = () => main.querySelector<HTMLInputElement>('.all-shiny input')!;
  const pikachu = () => main.querySelector<HTMLInputElement>('.coll-card input[aria-label="Pikachu shiny"]')!;
  expect([all().checked, pikachu().checked]).toEqual([false, false]);
  await click(all());
  expect(sent.at(-1)?.body).toEqual({ allShiny: true });
  expect([all().checked, pikachu().checked]).toEqual([true, true]);
  await click(all());
  expect(sent.at(-1)?.body).toEqual({ allShiny: false });
  expect([all().checked, pikachu().checked]).toEqual([false, false]);
});
