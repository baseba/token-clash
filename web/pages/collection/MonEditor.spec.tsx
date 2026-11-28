import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { music } from '../../state/audio.ts';
import { forgetSession, me } from '../../state/session.ts';
import { toastState } from '../../state/toast.ts';
import { button, CHARIZARD, click, collectionServer, collector, monDetail, mountCollection, settle, signInAs } from './collection.setup.tsx';

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const toastText = () => String(toastState().message);

beforeEach(() => {
  forgetSession();
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === REDUCED_MOTION }));
  vi.spyOn(music, 'sfx').mockImplementation(() => undefined);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openCharizard(extra: Parameters<typeof monDetail>[1] = {}, routes: Record<string, (body: unknown) => unknown> = {}) {
  const sent = collectionServer({ me: collector(), details: { '6': monDetail(CHARIZARD, extra) }, routes });
  signInAs(collector());
  const page = await mountCollection('/coleccion?p=6');
  const panel = page.main.querySelector<HTMLElement>('.mon-panel')!;
  return { ...page, sent, panel };
}

const statValues = (panel: HTMLElement) => [...panel.querySelectorAll('.stat-bars.live .stat-row b')].map((value) => value.textContent);
const statRow = (panel: HTMLElement, label: string) => [...panel.querySelectorAll<HTMLElement>('.stat-bars.live .stat-row')].find((row) => row.querySelector('span')?.textContent === label)!;
const natureCell = (panel: HTMLElement, name: string) => [...panel.querySelectorAll<HTMLButtonElement>('.nature-grid .ng-cell')].find((cell) => cell.querySelector('span')?.textContent === name)!;
const slider = (panel: HTMLElement, label: string) => panel.querySelector<HTMLInputElement>(`input[type="range"][aria-label="EVs de ${label}"]`)!;
const moveRow = (panel: HTMLElement, name: string) => [...panel.querySelectorAll<HTMLTableRowElement>('.move-table tbody tr')].find((row) => row.querySelector('.mv-cell b')?.textContent === name)!;
const slotNames = (panel: HTMLElement) => [...panel.querySelectorAll('.move-slots .move-slot')].map((slot) => slot.querySelector('b')?.textContent ?? slot.textContent);
const status = (panel: HTMLElement) => panel.querySelector('.save-bar .sb-status')?.textContent;

async function slide(input: HTMLInputElement, value: number) {
  input.value = String(value);
  fireEvent.input(input);
  await settle();
}

test('the side column shows the ball, the name, species, level and nature, the types and the live stats with their breakdown', async () => {
  const { panel } = await openCharizard();
  const side = panel.querySelector<HTMLElement>('.panel-side')!;
  expect(side.querySelector('.ball-frame.lg .ball-mon')).not.toBeNull();
  expect(side.querySelector('h2')?.textContent).toBe(' Charizard ');
  expect(side.querySelector('h2 svg, h2 .glyph, h2 [aria-label="Shiny"]')).not.toBeNull();
  expect(side.querySelector('p.muted.small')?.textContent).toBe('#6 · Nv 50 · Fuerte (neutra)');
  expect([...side.querySelectorAll('.els .el')].map((chip) => chip.textContent)).toEqual(['Fuego', 'Volador']);
  expect(statValues(panel)).toEqual(['153', '104', '98', '129', '105', '120']);
  expect(statRow(panel, 'At. Esp.').getAttribute('data-tip')).toBe('Base 109 · EVs 0 (+0)');
  expect(parseFloat(statRow(panel, 'PS').querySelector<HTMLElement>('.stat-track i')!.style.width)).toBeCloseTo((153 / 400) * 100, 3);
  expect(parseFloat(statRow(panel, 'Ataque').querySelector<HTMLElement>('.stat-track i')!.style.width)).toBeCloseTo((104 / 300) * 100, 3);
});

test('a nickname shows the species before the number in the side line', async () => {
  const { panel } = await openCharizard({ name: 'Chari', nickname: 'Chari' });
  expect(panel.querySelector('.panel-side p.muted.small')?.textContent).toBe('Charizard · #6 · Nv 50 · Fuerte (neutra)');
});

test('abilities: the picked card is on, a hidden one is tagged, an inert one is disabled with its reason, and picking one marks the build dirty', async () => {
  const { panel } = await openCharizard({ abilityOptions: [...monDetail(CHARIZARD).abilityOptions, { key: 'drought', name: 'Sequía', desc: 'Sol al entrar.', hidden: false }] });
  const cards = [...panel.querySelectorAll<HTMLButtonElement>('.ability-cards .ability-card')];
  expect(cards.map((card) => card.querySelector('b')?.textContent)).toEqual(['Mar Llamas', 'Poder Solar', 'Sequía']);
  expect(cards[0].classList.contains('on')).toBe(true);
  expect(cards[0].getAttribute('aria-pressed')).toBe('true');
  expect(cards[1].querySelector('.ac-tag')?.textContent).toBe('Oculta');
  expect(cards[1].disabled).toBe(true);
  expect(cards[1].classList.contains('unusable')).toBe(true);
  expect(cards[1].getAttribute('data-tip')).toBe('Esta habilidad no tiene efecto en Token Clash: no se puede elegir.');
  expect(cards[1].querySelector('.ac-inert')?.textContent).toBe('Sin clima en Token Clash todavía.');
  expect(status(panel)).toBe('✓ Todo guardado');
  await click(cards[2]);
  expect(cards[2].classList.contains('on')).toBe(true);
  expect(cards[0].classList.contains('on')).toBe(false);
  expect(status(panel)).toBe('● Cambios sin guardar');
  expect(panel.querySelector('.save-bar')?.classList.contains('dirty')).toBe(true);
});

test('a Pokémon without a usable ability says so above the cards', async () => {
  const { panel } = await openCharizard({ ability: null });
  expect(panel.querySelector('.ability-cards > p.muted.small')?.textContent).toBe('Sin habilidad: ninguna de las de su especie tiene efecto en Token Clash.');
});

test('the nature grid has 25 radios with the five neutral ones on the diagonal, stars on the suggested ones and a dot on the saved one', async () => {
  const { panel } = await openCharizard();
  const grid = panel.querySelector<HTMLElement>('.nature-grid')!;
  expect(grid.getAttribute('role')).toBe('radiogroup');
  expect(grid.querySelector('.ng-corner')?.textContent).toBe('▲ subebaja ▼');
  expect([...grid.querySelectorAll('.ng-head.down')].map((head) => head.textContent)).toEqual(['Atq', 'Def', 'AtE', 'DfE', 'Vel']);
  const cells = [...grid.querySelectorAll<HTMLButtonElement>('.ng-cell')];
  expect(cells.length).toBe(25);
  expect(cells.filter((cell) => cell.classList.contains('neutral')).map((cell) => cell.textContent)).toEqual(['Fuerte', 'Dócil', 'Tímida', 'Rara', 'Seria']);
  expect(cells.filter((cell) => cell.classList.contains('suggested')).map((cell) => cell.querySelector('span')?.textContent)).toEqual(['Modesta', 'Miedosa']);
  expect(natureCell(panel, 'Modesta').querySelector('.ng-star')?.textContent).toBe('★');
  expect(natureCell(panel, 'Modesta').querySelector('.ng-saved')?.getAttribute('title')).toBe('La de tu save');
  expect(natureCell(panel, 'Modesta').getAttribute('aria-label')).toBe('Modesta (+At. Esp., −Ataque), recomendada');
  expect(natureCell(panel, 'Firme').getAttribute('data-tip')).toBe('Firme (+Ataque, −At. Esp.)');
  expect(natureCell(panel, 'Fuerte').getAttribute('aria-checked')).toBe('true');
  expect(natureCell(panel, 'Fuerte').classList.contains('on')).toBe(true);
  const note = panel.querySelector<HTMLElement>('.nature-card')!;
  expect(note.querySelector('.nc-kicker')?.textContent).toBe('La que tiene ahora');
  expect(note.querySelector('.nc-name')?.textContent).toBe('Fuerte');
  expect(note.querySelector('p.muted.small')?.textContent).toBe('Neutra: ningún stat cambia.');
  expect(note.querySelector('.nc-reset')?.textContent).toBe('Volver a Modesta, la de tu save');
});

test('picking a nature previews its effect on the stats, colors the rows, and the reset goes back to the one in the save', async () => {
  const { panel } = await openCharizard();
  await click(natureCell(panel, 'Firme'));
  const note = panel.querySelector<HTMLElement>('.nature-card')!;
  expect(note.querySelector('.nc-kicker')?.textContent).toBe('Vista previa');
  expect([...note.querySelectorAll('.nc-effect')].map((effect) => [effect.className, effect.textContent])).toEqual([
    ['nc-effect stat-up', '▲ Ataque +10 %104 → 114'],
    ['nc-effect stat-down', '▼ At. Esp. −10 %129 → 116'],
  ]);
  expect(statRow(panel, 'Ataque').classList.contains('up')).toBe(true);
  expect(statRow(panel, 'At. Esp.').classList.contains('down')).toBe(true);
  expect(statValues(panel)).toEqual(['153', '114', '98', '116', '105', '120']);
  expect(statRow(panel, 'Ataque').querySelector('.stat-delta')?.textContent).toBe('+10');
  expect(statRow(panel, 'Ataque').querySelector('.stat-delta')?.classList.contains('plus')).toBe(true);
  expect(statRow(panel, 'At. Esp.').querySelector('.stat-delta')?.textContent).toBe('−13');
  expect(statRow(panel, 'At. Esp.').querySelector('.stat-delta')?.classList.contains('minus')).toBe(true);
  expect(statRow(panel, 'Ataque').getAttribute('data-tip')).toBe('Base 84 · EVs 0 (+0) · naturaleza +10 %');
  expect(panel.querySelector('.panel-side p.muted.small')?.textContent).toBe('#6 · Nv 50 · Firme (+Ataque, −At. Esp.)');
  await click(note.querySelector('.nc-reset')!);
  expect(note.querySelector('.nc-kicker')?.textContent).toBe('La de tu save');
  expect(note.querySelector('.nc-reset')).toBeNull();
  expect(natureCell(panel, 'Modesta').getAttribute('aria-checked')).toBe('true');
  expect(natureCell(panel, 'Firme').getAttribute('aria-checked')).toBe('false');
});

test('Hidden Power follows the nature: its type changes in the slot and the table and flashes from the old color', async () => {
  const { panel } = await openCharizard();
  await click(moveRow(panel, 'Poder Oculto'));
  const slot = panel.querySelector<HTMLElement>('.move-slots .move-slot[aria-label="Quitar Poder Oculto"]')!;
  expect(slot.querySelector('.type-badge')?.textContent).toBe('Lucha');
  await click(natureCell(panel, 'Audaz'));
  const shifted = panel.querySelector<HTMLElement>('.move-slots .move-slot[aria-label="Quitar Poder Oculto"]')!;
  expect(shifted.querySelector('.type-badge')?.textContent).toBe('Fuego');
  expect(shifted.classList.contains('type-shift')).toBe(true);
  expect(shifted.style.getPropertyValue('--from')).not.toBe('');
  expect(moveRow(panel, 'Poder Oculto').classList.contains('type-shift')).toBe(true);
  expect(moveRow(panel, 'Poder Oculto').querySelector('.type-badge')?.textContent).toBe('Fuego');
  await click(natureCell(panel, 'Alocada'));
  expect(moveRow(panel, 'Poder Oculto').querySelector('.type-badge')?.textContent).toBe('Fuego');
});

test('EV sliders clamp to what is left of the 510 points, and the meter and gains follow', async () => {
  const { panel } = await openCharizard();
  const left = panel.querySelector<HTMLElement>('.tr-meter .tr-left')!;
  expect(left.textContent).toBe('0 / 510 · te quedan 510');
  await slide(slider(panel, 'At. Esp.'), 252);
  await slide(slider(panel, 'Velocidad'), 252);
  await slide(slider(panel, 'PS'), 252);
  expect(slider(panel, 'PS').value).toBe('6');
  expect(left.textContent).toBe('510 / 510 · todo repartido');
  expect(left.classList.contains('full')).toBe(true);
  const special = slider(panel, 'At. Esp.').closest('.tr-row')!;
  expect(special.querySelector('.tr-ev')?.textContent).toBe('252');
  expect(special.querySelector('.tr-gain')?.textContent).toBe('+63');
  expect(slider(panel, 'PS').closest('.tr-row')!.querySelector('.tr-gain')?.textContent).toBe('+1');
  expect(slider(panel, 'At. Esp.').style.getPropertyValue('--fill')).toBe('100%');
  expect(panel.querySelector<HTMLElement>('.tr-meter .tr-bar i')!.style.width).toBe('100%');
  expect(statRow(panel, 'At. Esp.').querySelector('b')?.textContent).toBe('161');
  expect(statRow(panel, 'At. Esp.').getAttribute('data-tip')).toBe('Base 109 · EVs 252 (+63)');
  expect(button(panel, '★ Sugerido').classList.contains('on')).toBe(true);
  await click(button(panel, 'Quitar todo'));
  expect(left.textContent).toBe('0 / 510 · te quedan 510');
  expect(button(panel, '★ Sugerido').classList.contains('on')).toBe(false);
});

test('EV presets fill the spread, mark themselves and star the suggestion that fits the species', async () => {
  const { panel } = await openCharizard();
  const presets = [...panel.querySelectorAll<HTMLButtonElement>('.tr-presets .tr-preset')];
  expect(presets.map((preset) => preset.textContent)).toEqual(['★ Sugerido', 'Atacante físico', 'Atacante especial', 'Muro físico', 'Muro especial', 'Equilibrado', 'Quitar todo']);
  expect(presets[0].getAttribute('data-tip')).toBe('At. Esp. y Velocidad al máximo: pega fuerte y primero.');
  await click(button(panel, 'Muro físico'));
  expect([slider(panel, 'PS').value, slider(panel, 'Defensa').value, slider(panel, 'Def. Esp.').value]).toEqual(['252', '252', '6']);
  expect(button(panel, 'Muro físico').classList.contains('on')).toBe(true);
  await click(button(panel, 'Atacante especial'));
  expect(button(panel, '★ Sugerido').classList.contains('on')).toBe(true);
  expect(button(panel, 'Atacante especial').classList.contains('on')).toBe(true);
});

test('moves: free slots invite a pick, the table adds up to four, shakes past that and never leaves the Pokémon without one', async () => {
  const { panel } = await openCharizard();
  expect(slotNames(panel)).toEqual(['Lanzallamas', 'Tajo Aéreo', 'Libre: agrega uno de la lista', 'Libre: agrega uno de la lista']);
  await click(moveRow(panel, 'Garra Dragón'));
  fireEvent.keyDown(moveRow(panel, 'Terremoto'), { key: 'Enter' });
  await settle();
  expect(slotNames(panel)).toEqual(['Lanzallamas', 'Tajo Aéreo', 'Garra Dragón', 'Terremoto']);
  expect(panel.querySelector('.move-table')?.classList.contains('is-full')).toBe(true);
  expect(moveRow(panel, 'Terremoto').querySelector('.check')?.textContent).toBe('✓');
  await click(moveRow(panel, 'Poder Oculto'));
  expect(toastText()).toBe('Ya tiene 4: quita uno de arriba primero.');
  expect(panel.querySelector('.move-slots')?.classList.contains('shake')).toBe(true);
  for (const name of ['Lanzallamas', 'Tajo Aéreo', 'Garra Dragón']) await click(panel.querySelector(`.move-slot[aria-label="Quitar ${name}"]`)!);
  expect(slotNames(panel)[0]).toBe('Terremoto');
  await click(panel.querySelector('.move-slot[aria-label="Quitar Terremoto"]')!);
  expect(toastText()).toBe('Necesita al menos un movimiento.');
  expect(slotNames(panel)[0]).toBe('Terremoto');
});

test('the move table shows origin, type, category, power, accuracy and PP, and filters by name, type, origin and usability', async () => {
  const { panel } = await openCharizard();
  const flamethrower = moveRow(panel, 'Lanzallamas');
  expect([...flamethrower.querySelectorAll('td')].map((cell) => cell.textContent)).toEqual(['Nv 36', '✓LanzallamasLanzallamas golpea.', 'Fuego', 'Especial', '90', '100%', '15']);
  expect(moveRow(panel, 'Garra Dragón').querySelector('.origin')?.textContent).toBe('Tutor');
  expect(moveRow(panel, 'Danza Espada').querySelector('td:nth-child(5)')?.textContent).toBe('—');
  expect(moveRow(panel, 'Danza Espada').querySelector('td:nth-child(6)')?.textContent).toBe('∞');
  expect(moveRow(panel, 'Salpicadura')).toBeUndefined();
  const origin = panel.querySelector<HTMLSelectElement>('select[aria-label="Origen del movimiento"]')!;
  expect([...origin.options].map((option) => option.textContent)).toEqual(['Todos los orígenes', 'Por nivel', 'MT / MO', 'Tutor', 'Huevo']);
  const usable = panel.querySelector<HTMLInputElement>('.table-tools .toggle input')!;
  expect(usable.checked).toBe(true);
  usable.checked = false;
  fireEvent.change(usable);
  await settle();
  const splash = moveRow(panel, 'Salpicadura');
  expect(splash.classList.contains('unsupported')).toBe(true);
  expect(splash.getAttribute('aria-disabled')).toBe('true');
  expect(splash.getAttribute('tabindex')).toBe('-1');
  expect(splash.querySelector('small')?.textContent).toBe('Sin efecto en Token Clash todavía');
  await click(splash);
  expect(slotNames(panel)).not.toContain('Salpicadura');
  origin.value = 'egg';
  fireEvent.change(origin);
  await settle();
  expect([...panel.querySelectorAll('.move-table tbody tr')].map((row) => row.querySelector('.mv-cell b')?.textContent)).toEqual(['Salpicadura']);
  origin.value = 'all';
  fireEvent.change(origin);
  const search = panel.querySelector<HTMLInputElement>('.table-tools input[type="search"]')!;
  search.value = 'dragón';
  fireEvent.input(search);
  await settle();
  expect([...panel.querySelectorAll('.move-table tbody tr')].map((row) => row.querySelector('.mv-cell b')?.textContent)).toEqual(['Garra Dragón']);
  search.value = 'tierra';
  fireEvent.input(search);
  await settle();
  expect([...panel.querySelectorAll('.move-table tbody tr')].map((row) => row.querySelector('.mv-cell b')?.textContent)).toEqual(['Terremoto']);
  search.value = 'zzz';
  fireEvent.input(search);
  await settle();
  expect(panel.querySelector('.move-table tbody td.empty-row')?.textContent).toBe('Ningún movimiento coincide.');
});

test('saving sends only what changed, refreshes the trainer, flashes the panel and says it is ready', async () => {
  const saved = { ...monDetail(CHARIZARD), name: 'Charizard' };
  const { panel, sent } = await openCharizard({}, { 'PUT /api/me/mons/6': () => ({ mon: saved }) });
  const save = button(panel, 'Guardar cambios');
  expect(save.disabled).toBe(true);
  expect(button(panel, 'Descartar').disabled).toBe(true);
  await click(natureCell(panel, 'Modesta'));
  await slide(slider(panel, 'At. Esp.'), 100);
  await click(moveRow(panel, 'Garra Dragón'));
  expect(save.disabled).toBe(false);
  await click(save);
  const put = sent.find((request) => request.method === 'PUT');
  expect(put).toEqual({ path: '/api/me/mons/6', method: 'PUT', body: { moves: ['flamethrower', 'air-slash', 'dragon-claw'], ability: 'blaze', nature: 'modest', evs: { hp: 0, atk: 0, def: 0, satk: 100, sdef: 0, spd: 0 } } });
  expect(sent.at(-1)).toEqual({ path: '/api/me', method: 'GET', body: undefined });
  expect(toastText()).toBe('Charizard quedó listo para pelear.');
  expect(panel.classList.contains('saved')).toBe(true);
  expect(status(panel)).toBe('✓ Todo guardado');
  expect(statRow(panel, 'At. Esp.').querySelector('.stat-delta')?.textContent).toBe('');
});

test('saving only moves leaves nature and EVs out of the request', async () => {
  const { panel, sent } = await openCharizard();
  await click(moveRow(panel, 'Garra Dragón'));
  await click(button(panel, 'Guardar cambios'));
  expect(sent.find((request) => request.method === 'PUT')?.body).toEqual({ moves: ['flamethrower', 'air-slash', 'dragon-claw'], ability: 'blaze' });
});

test('a failed save shakes the panel, shows the error and keeps the changes', async () => {
  const { panel } = await openCharizard({}, { 'PUT /api/me/mons/6': () => { throw new Error('No se pudo guardar'); } });
  await click(moveRow(panel, 'Garra Dragón'));
  await click(button(panel, 'Guardar cambios'));
  expect(toastText()).toBe('No se pudo guardar');
  expect(panel.classList.contains('shake')).toBe(true);
  expect(status(panel)).toBe('● Cambios sin guardar');
  expect(button(panel, 'Guardar cambios').disabled).toBe(false);
});

test('Descartar puts every change back', async () => {
  const { panel } = await openCharizard();
  await click(natureCell(panel, 'Firme'));
  await slide(slider(panel, 'Ataque'), 120);
  await click(moveRow(panel, 'Garra Dragón'));
  await click(panel.querySelectorAll<HTMLButtonElement>('.ability-card')[0]);
  await click(button(panel, 'Descartar'));
  expect(status(panel)).toBe('✓ Todo guardado');
  expect(natureCell(panel, 'Fuerte').getAttribute('aria-checked')).toBe('true');
  expect(slider(panel, 'Ataque').value).toBe('0');
  expect(slotNames(panel).slice(0, 3)).toEqual(['Lanzallamas', 'Tajo Aéreo', 'Libre: agrega uno de la lista']);
});

test('the save bar adds the Pokémon to the team or takes it out', async () => {
  const sent = collectionServer({ me: collector() });
  signInAs(collector());
  const { main } = await mountCollection('/coleccion?p=7');
  const panel = main.querySelector<HTMLElement>('.mon-panel')!;
  await click(button(panel, '+ Agregar al equipo'));
  expect(sent.at(-1)?.body).toEqual({ team: ['6', '25', '7'] });
  expect(me()?.team).toEqual(['6', '25', '7']);
  await click(button(panel, '− Quitar del equipo'));
  expect(sent.at(-1)?.body).toEqual({ team: ['6', '25'] });
  expect(button(panel, '+ Agregar al equipo')).toBeDefined();
});

test('with motion allowed the stat numbers count up to their value and stop when the editor goes away', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame));
  const cancelled: number[] = [];
  vi.stubGlobal('cancelAnimationFrame', (frame: number) => cancelled.push(frame));
  const now = vi.spyOn(performance, 'now').mockReturnValue(0);
  const { panel, view } = await openCharizard();
  expect(statValues(panel)[0]).toBe('');
  frames.splice(0).forEach((frame) => frame(175));
  expect(Number(statValues(panel)[0])).toBeGreaterThan(100);
  expect(Number(statValues(panel)[0])).toBeLessThan(153);
  frames.splice(0).forEach((frame) => frame(350));
  expect(statValues(panel)).toEqual(['153', '104', '98', '129', '105', '120']);
  now.mockReturnValue(400);
  await click(natureCell(panel, 'Firme'));
  view.unmount();
  expect(cancelled.length).toBeGreaterThan(0);
});
