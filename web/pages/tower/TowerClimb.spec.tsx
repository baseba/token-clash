import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { music } from '../../state/audio.ts';
import { forgetSession } from '../../auth/session.ts';
import { toastState } from '../../state/toast.ts';
import { settle } from '../home/home.setup.tsx';
import {
  BULBASAUR,
  buttonWith,
  CHARMANDER,
  click,
  dialogs,
  FLAMETHROWER,
  floor,
  mountTower,
  offer,
  openDialog,
  restRun,
  reward,
  room,
  signInAsh,
  SQUIRTLE,
  stopFollowingLinks,
  stubBrowser,
  text,
  towerMon,
  towerRun,
  towerServer,
} from './tower.setup.tsx';
import type { TowerRun } from './tower.ts';

beforeEach(() => {
  forgetSession();
  localStorage.clear();
  sessionStorage.clear();
  sessionStorage.setItem('tw-seen:run1:3', '1');
  stubBrowser();
});
afterEach(() => {
  stopFollowingLinks();
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const climbAt = (run: TowerRun, routes: Record<string, (body: unknown) => unknown> = {}) => {
  const sent = towerServer({ data: { run, last: null, records: [] }, routes });
  signInAsh();
  return sent;
};

test('a floor shows the map, the rival, the facts, the matchup, your team and the next floors', async () => {
  climbAt(towerRun({ party: [CHARMANDER, towerMon('25', 'Pikachu', { types: ['electric'] })] }));
  const play = vi.spyOn(music, 'play');
  const { main } = await mountTower();
  expect(play).toHaveBeenCalledWith('track:plains');
  const page = main.querySelector('section.tw-page')!;
  expect(text(page.querySelector('.tw-top .tw-floor-pill'))).toBe('Piso 3 de 10');
  expect([...page.querySelectorAll('.tw-top > .chip')].map(text)).toEqual(['Media', '1200 pts']);
  expect(page.querySelector('.tw-map')?.getAttribute('aria-label')).toBe('Joven Tomás');
  expect(text(page.querySelector('.tw-map .tw-place'))).toBe('Piso 3Ruta');
  expect(text(page.querySelector('.tw-foe-head .tw-kind'))).toBe('Ruta');
  expect([...page.querySelectorAll('.tw-facts > div')].map(text)).toEqual(['TemaAgua', 'NivelNv 8 a 10', 'TuyosNv 8tope 12', 'Trae3 Poké.']);
  expect([...page.querySelectorAll('.tw-match-line')].map(text)).toEqual(['Le gananPikachu (con Eléctrico)', 'SufrenCharmander (por Agua)']);
  expect(text(page.querySelector('.tw-cta'))).toBe('¡A pelear!');
  expect(text(page.querySelector('.tw-desk-only .party-count'))).toBe('2/6');
  expect([...page.querySelectorAll('.tw-desk-only .tw-floor')].map((step) => step.className)).toEqual(['tw-floor is-done', 'tw-floor is-here', 'tw-floor  unknown', 'tw-floor  unknown']);
  expect(page.querySelectorAll('.tw-strip .tw-strip-slot').length).toBe(6);
});

test('the floor pill opens the whole ladder and the rumor chip explains the twist', async () => {
  climbAt(towerRun({ twist: 'wild' }));
  const { main } = await mountTower();
  await click(main.querySelector('.tw-top .tw-floor-pill')!);
  expect(openDialog().getAttribute('aria-label')).toBe('La torre');
  expect([...openDialog().querySelectorAll('.tw-floor span')].map(text)).toEqual(['Piso 2 · Chica Ana', 'Piso 3 · Joven Tomás', 'Piso 4 · ?', 'Piso 5 · Gimnasio']);
  expect(text(openDialog().querySelector('.nb-note'))).toBe('Tu tope de nivel en este piso: 12. Superados: 2.');
  await click(openDialog());
  expect(dialogs()).toEqual([]);
  await click(main.querySelector('.tw-twist')!);
  expect(openDialog().getAttribute('aria-label')).toBe('Rutas salvajes');
});

test('the team sheet opens the editor, which swaps moves within the limits and saves moves and ability', async () => {
  const charmander = towerMon('4', 'Charmander', { abilities: [...CHARMANDER.abilities, { key: 'solar-power', name: 'Poder Solar', desc: 'Más ataque especial con sol.' }] });
  const sent = climbAt(towerRun({ party: [charmander, SQUIRTLE] }), { 'PUT /api/tower/party/4': () => ({ run: towerRun({ party: [charmander, SQUIRTLE] }) }) });
  const { main } = await mountTower();
  await click(main.querySelector('.tw-strip')!);
  const sheet = openDialog();
  expect(sheet.getAttribute('aria-label')).toBe('Tu equipo');
  expect(text(sheet.querySelector('.nb-note'))).toBe('En cada pelea eliges 3. Toca uno para cambiar sus movimientos o su habilidad. Tope de nivel en este piso: 12.');
  await click(sheet.querySelector('.tw-row')!);
  const editor = openDialog();
  expect(dialogs().length).toBe(2);
  expect(editor.getAttribute('aria-label')).toBe('Charmander ♂');
  expect(text(editor.querySelector('header p.muted.small'))).toBe('Nv 8 · tope del piso 12');
  const carried = () => [...editor.querySelectorAll('section:nth-of-type(3) .tw-move-pick')];
  const known = () => [...editor.querySelectorAll('section:nth-of-type(4) .tw-move-pick')];
  expect(carried().map((move) => move.getAttribute('aria-label'))).toEqual(['Dejar de llevar Placaje', 'Dejar de llevar Ascuas']);
  await click(known()[0]);
  await click(known()[0]);
  expect(carried().length).toBe(4);
  expect(text(editor.querySelector('section:nth-of-type(4) li'))).toBe('Aún no sabe otros.');
  await click(carried()[0]);
  await click(carried()[0]);
  await click(carried()[0]);
  await click(carried()[0]);
  expect(toastState().message).toBe('Lleva al menos 1 movimiento');
  await click(buttonWith(editor, 'Poder Solar'));
  expect(editor.querySelector('.tw-ab-choices .ab-on')?.textContent).toContain('Poder Solar');
  await click(buttonWith(editor, 'Listo'));
  await settle();
  expect(sent.at(-1)).toMatchObject({ method: 'PUT', path: '/api/tower/party/4', body: { moves: ['scratch'], ability: 'solar-power' } });
  expect(dialogs().length).toBe(1);
  expect(openDialog().getAttribute('aria-label')).toBe('Tu equipo');
});

test('a locked ability waits for its patch, an unchanged editor closes without saving, and letting one go asks first', async () => {
  const sent = climbAt(towerRun(), { 'DELETE /api/tower/party/7': () => ({ run: towerRun({ party: [CHARMANDER] }) }) });
  const { main } = await mountTower();
  await click(main.querySelector('.tw-desk-only .tw-row')!);
  const locked = buttonWith(openDialog(), 'Poder Solar');
  expect(locked.disabled).toBe(true);
  expect(locked.getAttribute('data-tip')).toBe('Se abre con un Parche Habilidad');
  await click(buttonWith(openDialog(), 'Listo'));
  expect(dialogs()).toEqual([]);
  expect(sent.some((request) => request.method === 'PUT')).toBe(false);

  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  await click(main.querySelectorAll('.tw-desk-only .tw-row')[1]);
  await click(buttonWith(openDialog(), 'Dejar ir'));
  expect(confirm).toHaveBeenCalledWith('¿Dejar ir a Squirtle para siempre?');
  expect(sent.some((request) => request.method === 'DELETE')).toBe(false);
  await click(buttonWith(openDialog(), 'Dejar ir'));
  await settle();
  expect(sent.at(-1)).toMatchObject({ method: 'DELETE', path: '/api/tower/party/7' });
  expect(dialogs()).toEqual([]);
  expect(text(main.querySelector('.tw-desk-only .party-count'))).toBe('1/6');
});

test('fighting asks for the battle and opens it, and comes back with the room closing in', async () => {
  const sent = climbAt(towerRun(), { 'POST /api/tower/fight': () => ({ run: towerRun({ challengeId: 'b0001' }), challengeId: 'b0001' }) });
  const { main, elsewhere } = await mountTower();
  await click(main.querySelector('.tw-cta')!);
  await settle();
  expect(sent.at(-1)).toMatchObject({ method: 'POST', path: '/api/tower/fight' });
  expect(elsewhere()).toBe('/b/b0001');
});

test('a failed fight toasts and gives the button back', async () => {
  climbAt(towerRun(), { 'POST /api/tower/fight': () => Promise.reject(new Error('Ya hay una pelea')) });
  const { main } = await mountTower();
  const cta = main.querySelector<HTMLButtonElement>('.tw-cta')!;
  await click(cta);
  await settle();
  expect(toastState().message).toBe('Ya hay una pelea');
  expect(cta.disabled).toBe(false);
});

test('a running battle offers to go back to it', async () => {
  climbAt(towerRun({ challengeId: 'b0001' }));
  const { main } = await mountTower();
  expect(text(main.querySelector('.tw-cta'))).toBe('Volver a la pelea');
});

const forkRun = () =>
  towerRun({
    room: null,
    current: floor({ room: null }),
    rooms: [
      room('trainer', { label: 'Ruta', foe: { key: 'lass', title: 'Chica', name: 'Ana' }, types: ['grass'], levels: { min: 9, max: 9 } }),
      room('rest', { label: 'Parada', icon: 'heart' }),
      room('deal', { label: 'Pacto oscuro', icon: 'diamond' }),
    ],
  });

test('a fork lists each path, puts a sign on each exit, and walking one asks for that room', async () => {
  const sent = climbAt(forkRun(), { 'POST /api/tower/room': () => ({ run: towerRun() }) });
  const { main } = await mountTower();
  expect(main.querySelector('.tw-map')?.getAttribute('aria-label')).toBe('El camino se divide');
  expect(text(main.querySelector('.tw-main .tw-panel h2'))).toBe('El camino se divide');
  expect([...main.querySelectorAll('.tw-room')].map((row) => row.className)).toEqual(['tw-reward tw-room room-trainer', 'tw-reward tw-room room-rest', 'tw-reward tw-room room-deal']);
  expect(text(main.querySelector('.tw-room .tw-room-meta'))).toBe('Planta Nv 9 · 3 Pokémon');
  const signs = [...main.querySelectorAll<HTMLButtonElement>('.tw-map .tw-sign')];
  expect(signs.map((sign) => sign.getAttribute('aria-label'))).toEqual(['Ruta', 'Parada', 'Pacto oscuro']);
  await click(signs[1]);
  await settle();
  expect(sent.at(-1)).toMatchObject({ path: '/api/tower/room', body: { room: 'rest' } });
  expect(JSON.parse(localStorage.getItem('tower-entries')!).entries['3:floor']).toBeDefined();
});

test('the dark deal asks who to hand over and confirms before taking the room', async () => {
  const sent = climbAt(forkRun(), { 'POST /api/tower/room': () => ({ run: towerRun() }) });
  const { main } = await mountTower();
  await click(main.querySelectorAll('.tw-room')[2]);
  expect(openDialog().getAttribute('aria-label')).toBe('Pacto oscuro');
  await click(openDialog().querySelectorAll('.party-cell')[1]);
  expect(dialogs().length).toBe(1);
  expect(openDialog().getAttribute('aria-label')).toBe('¿Entregar a Squirtle?');
  await click(buttonWith(openDialog(), 'Entregar a Squirtle'));
  await settle();
  expect(sent.at(-1)).toMatchObject({ path: '/api/tower/room', body: { room: 'deal', release: '7' } });
});

test('a failed room choice gives the paths back', async () => {
  climbAt(forkRun(), { 'POST /api/tower/room': () => Promise.reject(new Error('No')) });
  const { main } = await mountTower();
  await click(main.querySelectorAll('.tw-room')[0]);
  await settle();
  expect([...main.querySelectorAll<HTMLButtonElement>('.tw-room, .tw-sign')].every((button) => !button.disabled)).toBe(true);
});

test('at a rest stop the rewards list opens each reward, rerolls, and moving on without one asks first', async () => {
  const run = restRun({
    picks: 1,
    rerolls: 2,
    lastResult: { floor: 3, room: 'rest', rival: null, growth: [] },
    rewards: [reward('r1', 'candy', { levels: 2, reasons: { '4': '(Nv 8 → 10)', '7': '(Nv 8 → 10)' } }), reward('r2', 'feather', { stat: 'spd', tier: 'rare' })],
  });
  const sent = climbAt(run, { 'POST /api/tower/reroll': () => ({ run }), 'POST /api/tower/move-on': () => ({ run: towerRun({ floor: 4 }) }) });
  const { main } = await mountTower();
  const panel = main.querySelector('.tw-main > .tw-panel > .tw-panel')!;
  expect(text(panel.querySelector('.tw-say .tw-speaker'))).toBe('Enfermera de la ruta');
  expect(text(panel.querySelector('.tw-panel-head h2'))).toBe('Elige un premio');
  expect([...panel.querySelectorAll('.tw-reward b')].map(text)).toEqual(['Caramelo Raro ×2', 'Pluma Ímpetu']);
  expect(text(panel.querySelector('.tw-reward small'))).toBe('Charmander (Nv 8 → 10) y Squirtle (Nv 8 → 10)');
  expect(panel.querySelector('.tw-reward .tw-item')?.getAttribute('src')).toContain('images/items/rare_candy.png');
  await click(panel.querySelector('.tw-reroll')!);
  await settle();
  expect(sent.at(-1)).toMatchObject({ path: '/api/tower/reroll' });

  const cta = main.querySelector<HTMLButtonElement>('.tw-cta')!;
  expect(cta.className).toBe('btn ghost block tw-cta');
  expect(text(cta)).toBe('Subir sin premio');
  await click(cta);
  expect(openDialog().getAttribute('aria-label')).toBe('¿Subir sin elegir?');
  expect(text(openDialog().querySelector('p'))).toBe('Todavía tienes un premio por elegir. Si subes ahora, no hay vuelta atrás.');
  await click(buttonWith(openDialog(), 'Subir igual'));
  await settle();
  expect(sent.at(-1)).toMatchObject({ path: '/api/tower/move-on' });
});

test('a reward for one Pokémon picks who gets it and sends the choice', async () => {
  const run = restRun({ picks: 1, rewards: [reward('r1', 'vitamin', { stat: 'atk', fits: ['4'], reasons: { '4': '(+64 Ataque)' }, statsAfter: { '4': { hp: 40, atk: 66, def: 40, satk: 30, sdef: 35, spd: 60 } } })] });
  const sent = climbAt(run, { 'POST /api/tower/reward': () => ({ run: restRun() }) });
  const { main } = await mountTower();
  await click(main.querySelector('.tw-main .tw-reward')!);
  const detail = openDialog();
  expect(detail.getAttribute('aria-label')).toBe('Vitamina · Ataque');
  expect([...detail.querySelectorAll('.nb-label')].map(text)).toEqual(['Stat', 'A quién le sirve']);
  expect(text(detail.querySelector('.tw-natures .ab-on'))).toBe('Ataque');
  expect([...detail.querySelectorAll<HTMLButtonElement>('.tw-fit')].map((fit) => [fit.className, fit.disabled])).toEqual([
    ['tw-fit picked', false],
    ['tw-fit no', true],
  ]);
  expect(text(detail.querySelector('.tw-info-card h3'))).toBe('Así quedan los stats de Charmander');
  expect(text(detail.querySelector('.info-stats .up b'))).toBe('50→66');
  await click(buttonWith(detail, 'Dársela a Charmander'));
  await settle();
  expect(sent.at(-1)).toMatchObject({ path: '/api/tower/reward', body: { reward: 'r1', uid: '4', stat: 'atk' } });
  expect(dialogs()).toEqual([]);
});

test('a mint previews the nature change, a patch picks the hidden ability, and a party reward goes to everyone', async () => {
  const run = restRun({ picks: 3, rewards: [reward('m', 'mint'), reward('p', 'patch', { fits: ['4'] }), reward('f', 'feather', { stat: 'hp' })] });
  const sent = climbAt(run, { 'POST /api/tower/reward': () => ({ run }) });
  const { main } = await mountTower();
  const rows = () => main.querySelectorAll('.tw-main .tw-reward');
  await click(rows()[0]);
  await click(openDialog().querySelector('.tw-fit')!);
  await click(buttonWith(openDialog(), 'Usarla en Charmander'));
  expect(text(openDialog().querySelector('.tw-reward-body h3'))).toBe('Menta para Charmander');
  expect(text(openDialog().querySelector('.tw-reward-body .btn.primary'))).toBe('Elige una naturaleza');
  await click(buttonWith(openDialog().querySelector('.tw-natures')!, 'Firme'));
  expect(text(openDialog().querySelector('.nature-tag'))).toBe('Fuerte → Firme');
  expect(text(openDialog().querySelector('.info-stats .up b'))).toBe('50→55');
  await click(buttonWith(openDialog(), 'Usar Menta Firme'));
  await settle();
  expect(sent.at(-1)?.body).toEqual({ reward: 'm', uid: '4', nature: 'adamant' });

  await click(rows()[1]);
  await click(buttonWith(openDialog(), 'Usarlo en Charmander'));
  expect(text(openDialog().querySelector('.tw-reward-body h3'))).toBe('Habilidad para Charmander');
  await click(openDialog().querySelector('.tw-ability')!);
  await settle();
  expect(sent.at(-1)?.body).toEqual({ reward: 'p', uid: '4', ability: 'solar-power' });

  await click(rows()[2]);
  expect([...openDialog().querySelectorAll('.nb-label')].map(text)).toEqual(['Stat', 'A quiénes les sirve']);
  await click(buttonWith(openDialog().querySelector('.tw-natures')!, 'Velocidad'));
  expect([...openDialog().querySelectorAll<HTMLButtonElement>('.tw-fit')].every((fit) => fit.disabled)).toBe(true);
  await click(buttonWith(openDialog(), 'Usarla en todo el equipo'));
  await settle();
  expect(sent.at(-1)?.body).toEqual({ reward: 'f', uid: '4', stat: 'spd' });
});

test('a move reward for a full moveset asks what to replace, or just learns it', async () => {
  const full = towerMon('4', 'Charmander', { equipped: ['tackle', 'ember', 'growl', 'scratch'] });
  const run = restRun({ party: [full, SQUIRTLE], picks: 1, rewards: [reward('t', 'tm', { fits: ['4'], moveInfo: FLAMETHROWER })] });
  const sent = climbAt(run, { 'POST /api/tower/reward': () => ({ run }) });
  const { main } = await mountTower();
  await click(main.querySelector('.tw-main .tw-reward')!);
  expect(text(openDialog().querySelector('.nb-label'))).toBe('La aprenden todos estos: elige quién la equipa ya');
  expect(text(openDialog().querySelector('.tw-fit small'))).toBe('Reemplaza a Placaje');
  await click(buttonWith(openDialog(), 'Enseñársela a Charmander'));
  expect(openDialog().querySelector('.tw-learn')).not.toBeNull();
  await click(buttonWith(openDialog(), 'Olvidar Placaje'));
  await settle();
  expect(sent.at(-1)?.body).toEqual({ reward: 't', uid: '4', replace: 'tackle' });
});

test('a recruit joins from its sheet, a full party picks who leaves, and «Ahora no» hides the offers until the next floor', async () => {
  const recruit = offer('n1', BULBASAUR);
  const run = restRun({ offers: [{ ...recruit, guide: { key: 'den', title: 'Criadora' } }] });
  const sent = climbAt(run, { 'POST /api/tower/recruit': () => ({ run: restRun() }) });
  const { main } = await mountTower();
  expect(text(main.querySelector('.tw-recruit .tw-say .tw-speaker'))).toBe('Criadora');
  await click(main.querySelector('.tw-recruit .party-cell')!);
  expect(openDialog().getAttribute('aria-label')).toBe('Bulbasaur');
  await click(buttonWith(openDialog(), 'Sumar a Bulbasaur'));
  await settle();
  expect(sent.at(-1)).toMatchObject({ path: '/api/tower/recruit', body: { offer: 'n1' } });
  expect(dialogs()).toEqual([]);
});

test('with a full party the recruit asks who to let go', async () => {
  const party = ['1', '2', '3', '4', '5', '6'].map((uid) => towerMon(uid, `Mon ${uid}`));
  const run = restRun({ party, offers: [offer('n1', BULBASAUR)] });
  const sent = climbAt(run, { 'POST /api/tower/recruit': () => ({ run: restRun() }) });
  const { main } = await mountTower();
  expect(text(main.querySelector('.tw-recruit .tw-say .tw-speaker'))).toBe('Profesor Oak');
  await click(main.querySelector('.tw-recruit .party-cell')!);
  expect(openDialog().getAttribute('aria-label')).toBe('Tu equipo está lleno');
  await click(openDialog().querySelectorAll('.party-cell')[2]);
  await settle();
  expect(sent.at(-1)).toMatchObject({ path: '/api/tower/recruit', body: { offer: 'n1', release: '3' } });
});

test('«Ahora no» skips the recruit for this floor', async () => {
  climbAt(restRun({ offers: [offer('n1', BULBASAUR)] }));
  const { main } = await mountTower();
  await click(buttonWith(main.querySelector('.tw-recruit')!, 'Ahora no'));
  expect(main.querySelector('.tw-recruit')).toBeNull();
  expect(text(main.querySelector('.tw-main h2'))).toBe('Listo para subir');
  expect(sessionStorage.getItem('tw-recruit-skip:run1:4')).toBe('1');
  expect(text(main.querySelector('.tw-cta'))).toBe('Subir al piso 4');
});

test('recruits you do not want turn into one more reward, after confirming', async () => {
  const sent = climbAt(restRun({ offers: [offer('n1', BULBASAUR)] }), { 'POST /api/tower/decline-recruits': () => ({ run: restRun() }) });
  const { main } = await mountTower();
  await click(buttonWith(main.querySelector('.tw-recruit')!, 'Otro premio en su lugar'));
  expect(openDialog().getAttribute('aria-label')).toBe('¿Otro premio en su lugar?');
  await click(buttonWith(openDialog(), 'Elegir otro premio'));
  await settle();
  expect(sent.at(-1)).toMatchObject({ path: '/api/tower/decline-recruits' });
});

test('moving on with nothing pending walks up right away', async () => {
  const sent = climbAt(restRun(), { 'POST /api/tower/move-on': () => ({ run: towerRun({ floor: 4 }) }) });
  const { main } = await mountTower();
  await click(main.querySelector('.tw-cta')!);
  await settle();
  expect(dialogs()).toEqual([]);
  expect(sent.at(-1)).toMatchObject({ path: '/api/tower/move-on' });
  expect(JSON.parse(localStorage.getItem('tower-entries')!).entries).toHaveProperty('4:floor');
});

test('starting an animated fight renders SayBox before scrolling into view and remounts it cleanly on retry', async () => {
  const matchMedia = vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
  let attempts = 0;
  climbAt(towerRun(), {
    'POST /api/tower/fight': () => {
      attempts += 1;
      if (attempts === 1) throw new Error('Error temporal');
      return { challengeId: 'retry99' };
    },
  });
  const scrolledCounts: number[] = [];
  const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function (this: HTMLElement) {
    scrolledCounts.push(this.querySelectorAll('.tw-say').length);
  });
  const { main, elsewhere } = await mountTower();
  vi.useFakeTimers();
  try {
    const cta = main.querySelector<HTMLButtonElement>('.tw-cta')!;
    fireEvent.click(cta);
    await vi.advanceTimersByTimeAsync(4000);
    expect(scrolledCounts).toEqual([1]);
    expect(cta.disabled).toBe(false);
    const firstBox = main.querySelector('.tw-say-slot .tw-say');
    fireEvent.click(cta);
    await vi.advanceTimersByTimeAsync(1500);
    expect(main.querySelector('.tw-say-slot .tw-say')).not.toBe(firstBox);
    await vi.advanceTimersByTimeAsync(4000);
    expect(elsewhere()).toBe('/b/retry99');
    expect(scrolledCounts).toEqual([1, 1]);
  } finally {
    vi.useRealTimers();
    scrollIntoView.mockRestore();
    matchMedia.mockRestore();
  }
});
