import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { music } from '../../../../state/audio.ts';
import { forgetSession } from '../../../../auth/session.ts';
import { toastState } from '../../../../state/toast.ts';
import { takeCameFromMatch } from '../../tournament-handoff.ts';
import { FakeResizeObserver } from '../../../profile/profile.setup.tsx';
import { running, TOUR_ID } from '../../tournament/tournament.setup.tsx';
import { challengeOf, FakeSocket, fighter, frameOf, mountBattle, sideOf, settleTimers, signIn, stateOf, stopFollowingLinks } from '../battle.setup.tsx';
import type { BattleEventOf } from '../battle.ts';

const texts = (root: ParentNode, selector: string) => [...root.querySelectorAll(selector)].map((element) => element.textContent);
const button = (root: ParentNode, label: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((element) => element.textContent?.trim() === label)!;
const dialogs = () => [...document.querySelectorAll<HTMLDialogElement>('dialog')];
const sfxKinds = () => vi.mocked(music.sfx).mock.calls.map(([kind]) => kind);
const TOURNAMENT = { id: TOUR_ID, size: 4, round: 'Semifinales', next: 'Final', final: false, number: 1, total: 3 };

beforeEach(() => {
  forgetSession();
  FakeSocket.opened = [];
  FakeResizeObserver.made = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }));
  vi.stubGlobal('requestAnimationFrame', (step: FrameRequestCallback) => setTimeout(() => step(performance.now()), 16));
  vi.stubGlobal('cancelAnimationFrame', (frame: number) => clearTimeout(frame));
  Element.prototype.animate = vi.fn(() => ({ finished: Promise.resolve(), cancel: () => undefined })) as unknown as Element['animate'];
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.open) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
  for (const kind of ['sfx', 'cues', 'play', 'victory', 'stop', 'stopCues', 'preload', 'preloadCues'] as const) vi.spyOn(music, kind).mockImplementation(() => undefined);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
});
afterEach(() => {
  stopFollowingLinks();
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openCombat(frame = frameOf(), challenge = challengeOf()) {
  signIn();
  const page = await mountBattle(challenge, challenge.tournament ? { [`GET /api/tournaments/${challenge.tournament.id}`]: () => ({}) } : {});
  page.room().open();
  await page.receive(frame);
  await settleTimers(100);
  return page;
}

const attack = (side: number, name: string, move: string, extra: Partial<BattleEventOf<'move'>> = {}): BattleEventOf<'move'> => ({ type: 'move', side, name, move, key: move.toLowerCase(), kind: 'attack', moveType: 'normal', category: 'physical', target: 'normal', flags: [], ...extra });
const damage = (side: number, amount: number, hp: number): BattleEventOf<'damage'> => ({ type: 'damage', side, amount, hp, max: 200, eff: 1 });

test('a live turn shows both fighters, the moves with type advantage and PP, the room bar status, and acknowledges the frame', async () => {
  const page = await openCombat();
  expect(page.main.querySelector('.battle-screen > .stage.battle-stage > .arena .battle-field .arena-bg')).not.toBeNull();
  expect(texts(page.main, '.hud .nm > span:first-child')).toEqual(['Starmie', 'Pikachu']);
  expect(texts(page.main, '.hud .hpnum')).toEqual(['200 / 200 PV', '200 / 200 PV']);
  expect(page.main.querySelector<HTMLElement>('.hud.me .hp i')?.style.width).toBe('100%');
  expect(page.main.querySelector('.spot.me .creature img')).not.toBeNull();
  expect(page.main.querySelector('.spot.foe .sub-doll')).not.toBeNull();
  expect(texts(page.main, '.team-panel.me .team-panel-head .team-role')).toEqual(['Tú']);
  expect(texts(page.main, '.team-panel.foe .team-panel-head .team-role')).toEqual(['Rival']);
  expect(page.main.querySelector('.team-panel.me .team-mon.can-switch .switch-chip')?.textContent).toBe('⇄ Puede entrar');
  const controls = page.main.querySelector('.card.battle-controls')!;
  expect(controls.querySelector('h2')?.textContent).toBe('¿Qué hace Pikachu?');
  expect(texts(controls, '.moves .move .mv')).toEqual(['PlacajePP 35/35', 'AscuasPP 35/35', 'Danza EspadaPP 35/35']);
  expect(controls.querySelector('.moves .move:nth-child(2) .tag-weak')?.textContent).toBe('Débil ×0.5');
  expect(controls.querySelector('.moves .move:nth-child(3) .mv-power')?.textContent).toBe(' Estado');
  expect(controls.querySelector('.controls-foot')?.textContent).toBe(' Qué hace cada movimiento');
  const bar = page.bar()!;
  expect(bar.className).toBe('room-bar is-playing is-battle');
  expect(bar.querySelector('.room-bar-turn')?.textContent).toBe('Turno 2');
  expect(texts(bar, '.vs-line .who-pill')).toEqual(['AshRedTú', 'MistyMisty']);
  expect(bar.querySelector('.timer')?.textContent).toBe(' 60s');
  expect(bar.querySelector<HTMLButtonElement>('.forfeit-btn')?.hidden).toBe(false);
  expect(page.main.querySelector('.card.log')?.textContent).toBe('Ash vs Misty. ¡A pelear!');
  expect(page.main.querySelector('.say')?.textContent).toBe('¡A pelear! Elige tu jugada.');
  expect(page.room().sent).toContainEqual({ type: 'seen', turn: 2 });
  expect(music.play).toHaveBeenCalledWith(expect.stringMatching(/^scene:/));
  fireEvent.click(controls.querySelectorAll('.moves .move')[0]);
  await settleTimers();
  expect(page.room().sent.at(-1)).toEqual({ type: 'act', action: { type: 'move', move: 0 } });
  expect(controls.querySelector('.wait-choice')?.textContent).toBe('Tu elecciónPlacajeNormal');
  expect(controls.querySelector('.wait-status')?.textContent).toBe('Esperando a Misty');
});

test('a double click on a move sends one action for the turn', async () => {
  const page = await openCombat();
  const move = page.main.querySelectorAll<HTMLButtonElement>('.card.battle-controls .moves .move')[0];
  fireEvent.click(move);
  fireEvent.click(move);
  await settleTimers();
  expect(page.room().sent.filter((message) => (message as { type: string }).type === 'act')).toEqual([{ type: 'act', action: { type: 'move', move: 0 } }]);
});

test('a turn of events plays in order: the log, the say box, HP tweens, the weather pill and its sheet, then the next choice', async () => {
  const page = await openCombat();
  const after = stateOf({ turn: 3, field: { weather: 'rain' } });
  after.sides[1].team[0].hp = 150;
  after.sides[0].team[0].hp = 170;
  await page.receive({ ...frameOf({ state: after }), type: 'events', events: [{ type: 'turn', side: 0, turn: 3 }, attack(0, 'Pikachu', 'Placaje'), damage(1, 50, 150), attack(1, 'Starmie', 'Pistola Agua', { moveType: 'water' }), damage(0, 30, 170), { type: 'weather', side: 0, weather: 'rain' }] });
  expect(page.main.querySelector('.card.battle-controls')?.textContent).toBe('Mirando el turno…');
  await settleTimers(15_000);
  const log = texts(page.main, '.card.log p');
  expect(log).toEqual([
    'Ash vs Misty. ¡A pelear!',
    'Turno 3',
    'Tu Pikachu usa Placaje Normal',
    '↳ Starmie de Misty pierde 50 PV (200 → 150)',
    'Starmie de Misty usa Pistola Agua Agua',
    '↳ Tu Pikachu pierde 30 PV (200 → 170)',
    'Empieza a llover.',
  ]);
  expect(page.main.querySelector('.card.log p.by-foe:not(.sub)')?.textContent).toBe('Starmie de Misty usa Pistola Agua Agua');
  expect(texts(page.main, '.hud .hpnum')).toEqual(['150 / 200 PV', '170 / 200 PV']);
  expect(page.main.querySelector<HTMLElement>('.hud.foe .hp i')?.style.width).toBe('75%');
  expect(page.main.querySelector('.sky')?.className).toBe('sky rain');
  expect(page.main.querySelector('.say')?.textContent).toBe('¿Qué haces ahora?');
  expect(page.room().sent).toContainEqual({ type: 'seen', turn: 3 });
  expect(sfxKinds()).toEqual(expect.arrayContaining(['move', 'hit', 'weather']));
  const pill = page.bar()!.querySelector<HTMLButtonElement>('.field-pill')!;
  expect(pill.hidden).toBe(false);
  expect(pill.getAttribute('aria-label')).toBe('Estado del campo: Lluvia. Toca para ver el detalle.');
  fireEvent.click(pill);
  await settleTimers();
  const sheet = dialogs().find((dialog) => dialog.classList.contains('tw-dlg'))!;
  expect(sheet.open).toBe(true);
  expect(sheet.querySelector('.field-row')?.textContent).toBe('LluviaLos ataques de Agua pegan más fuerte y los de Fuego más débil.');
  fireEvent.click(sheet.querySelector('.info-close')!);
  await settleTimers();
  expect(document.querySelector('dialog.tw-dlg')).toBeNull();
  expect(page.main.querySelector('.card.battle-controls h2')?.textContent).toBe('¿Qué hace Pikachu?');
});

test('the team panel offers switching to a benched fighter and explains why the active one cannot', async () => {
  const page = await openCombat();
  const panel = page.main.querySelector('.team-panel.me')!;
  const [active, benched] = [...panel.querySelectorAll<HTMLElement>('.team-mon')];
  fireEvent.click(active.querySelector('.team-main')!);
  await settleTimers(1);
  const blocked = active.querySelector('.team-choice button.is-disabled')!;
  expect(blocked.getAttribute('data-tip')).toBe('Pikachu ya está en combate.');
  fireEvent.click(blocked);
  await settleTimers();
  expect(toastState().message).toBe('Pikachu ya está en combate.');
  fireEvent.click(benched.querySelector('.team-main')!);
  await settleTimers(1);
  expect(active.querySelector('.team-choice')).toBeNull();
  fireEvent.click(button(benched, '⇄ Cambiar'));
  await settleTimers();
  expect(page.room().sent.at(-1)).toEqual({ type: 'act', action: { type: 'switch', to: 1 } });
  expect(page.main.querySelector('.wait-choice.switch b')?.textContent).toBe('Cambiar a Charizard');
});

test('a move that picks a target asks on whom, going back returns to the moves, and the wait shows the move and its type', async () => {
  const state = stateOf();
  Object.assign(state.sides[0].team[0].moves[2], { aimable: true });
  const page = await openCombat(frameOf({ state }));
  fireEvent.click(page.main.querySelectorAll('.battle-controls .moves .move')[2]);
  await settleTimers();
  expect(page.main.querySelector('.battle-controls h2')?.textContent).toBe('¿Sobre quién usa Pikachu Danza Espada?');
  expect(page.main.querySelector('.battle-controls .controls-foot')).toBeNull();
  fireEvent.click(button(page.main, 'Volver'));
  await settleTimers();
  fireEvent.click(page.main.querySelectorAll('.battle-controls .moves .move')[2]);
  await settleTimers();
  fireEvent.click(button(page.main, 'StarmieRival'));
  expect(page.room().sent.at(-1)).toEqual({ type: 'act', action: { type: 'move', move: 2, target: 'foe' } });
  await settleTimers();
  const waiting = page.main.querySelector('.wait-choice');
  expect(waiting?.classList.contains('switch')).toBe(false);
  expect(waiting?.textContent).toBe('Tu elecciónDanza Espada sobre StarmieNormal');
});

test('surrendering asks first with the consequence, then tells the server and locks the button', async () => {
  const page = await openCombat();
  fireEvent.click(page.bar()!.querySelector('.forfeit-btn')!);
  await settleTimers();
  const dialog = dialogs().find((shown) => shown.classList.contains('confirm-dlg'))!;
  expect(dialog.open).toBe(true);
  expect(texts(dialog, '.forfeit-confirm p')).toEqual(['Misty gana esta pelea.', 'Cuenta como derrota en el ranking.']);
  fireEvent.click(button(dialog, 'Seguir peleando'));
  await settleTimers();
  expect(dialog.open).toBe(false);
  fireEvent.click(page.bar()!.querySelector('.forfeit-btn')!);
  await settleTimers();
  fireEvent.click(button(dialog, 'Rendirme'));
  await settleTimers();
  expect(page.room().sent.at(-1)).toEqual({ type: 'surrender' });
  expect(page.bar()!.querySelector<HTMLButtonElement>('.forfeit-btn')?.disabled).toBe(true);
  expect(dialog.open).toBe(false);
});

test('tapping a fighter opens its info card, own with stats and the rival with seen moves only', async () => {
  const page = await openCombat();
  fireEvent.click(page.main.querySelector('.spot.foe')!);
  await settleTimers();
  const dialog = dialogs().find((shown) => shown.classList.contains('info-dlg') && !shown.classList.contains('confirm-dlg'))!;
  expect(dialog.open).toBe(true);
  expect(dialog.querySelector('.info-card p.muted.small')?.textContent).toBe('Nv 100 · de Misty');
  expect(texts(dialog, '.info-card h3')).toContain('Movimientos vistos');
  fireEvent.click(dialog.querySelector('.info-close')!);
  await settleTimers();
  fireEvent.click(page.main.querySelector('.hud.me .info-btn')!);
  await settleTimers();
  expect(texts(dialog, '.info-card h3')).toContain('Características');
});

test('the first turn plays the versus splash, slides the trainers in and throws both balls before choosing', async () => {
  const page = await openCombat(frameOf({ state: stateOf({ turn: 1 }) }));
  const splash = page.main.querySelector('.arena .vs-splash')!;
  expect(texts(splash, '.vs-who .trainer-name b, .vs-who > b')).toEqual(['Ash', 'Misty']);
  expect(page.main.querySelector('.card.battle-controls')?.textContent).toBe('Mirando el turno…');
  await settleTimers(1700);
  expect(page.main.querySelector('.arena .vs-splash')).toBeNull();
  await settleTimers(5000);
  expect(sfxKinds().filter((kind) => kind === 'throw')).toHaveLength(2);
  expect(page.main.querySelector('.field-trainer.foe img')?.getAttribute('src')).toBe('/trainers/misty.png?v=test');
  expect(page.main.querySelector('.card.battle-controls h2')?.textContent).toBe('¿Qué hace Pikachu?');
});

test('arriving at a finished battle shows the result with no socket, confetti and the victory tune, then the post-battle actions', async () => {
  signIn();
  const final = stateOf({ status: 'finished', winner: 0, turn: 7 });
  const page = await mountBattle(challengeOf({ status: 'finished', final }));
  await settleTimers(100);
  expect(FakeSocket.opened).toEqual([]);
  const result = page.main.querySelector<HTMLElement>('.arena .result.win')!;
  expect(result.querySelector('h2')?.textContent).toBe('¡VICTORIA!');
  expect(result.querySelector('.result-card > p')?.textContent).toBe('Venciste a Misty.');
  expect(texts(result, '.result-side')).toEqual([' AshRedTú', 'MistyMisty']);
  expect(result.querySelectorAll('.confetti').length).toBeGreaterThan(0);
  expect(music.victory).toHaveBeenCalledWith('win');
  expect(page.main.querySelector('.card.log p.win')?.textContent).toBe('¡Ganaste esta batalla!');
  const post = page.main.querySelector('.battle-controls .post-battle.win')!;
  expect(post.querySelector('.pb-title')?.textContent).toBe('¡Ganaste!');
  expect(post.querySelector('.pb-sub')?.textContent).toBe('Ash vs Misty · 7 turnos');
  expect(texts(post, '.pb-actions > *')).toEqual([' Buscar otra pelea', ' Ajustar equipo', ' Inicio']);
  expect(page.bar()?.querySelector<HTMLButtonElement>('.forfeit-btn')?.hidden).toBe(true);
  fireEvent.click(result);
  await settleTimers();
  expect(page.main.querySelector('.arena .result')).toBeNull();
});

test('a watcher sees the watching card instead of moves, and both teams as players one and two', async () => {
  const page = await openCombat(frameOf({ you: null, actions: [] }));
  expect(page.main.querySelector('.battle-controls .watch-card .watch-tag')?.textContent).toBe(' Estás mirando');
  expect(page.main.querySelector('.battle-controls .watch-note')?.textContent).toBe('Para pelear tú, busca rival desde el inicio.');
  expect(texts(page.main, '.team-panel .team-role')).toEqual(['Jugador 1', 'Jugador 2']);
  expect(page.bar()?.className).toBe('room-bar is-watching is-battle');
  expect(page.bar()?.querySelector<HTMLButtonElement>('.forfeit-btn')?.hidden).toBe(true);
  expect(page.main.querySelector('.say')?.textContent).toBe('Ash vs Misty');
});

test('a tournament battle that ends shows the bracket result, waits for it, holds, and hands over to the bracket', async () => {
  const page = await openCombat(frameOf(), challengeOf({ id: 'semi0001', tournament: TOURNAMENT }));
  const feed = FakeSocket.opened[0];
  feed.open();
  feed.receive({ type: 'tour', tournament: running() });
  feed.receive({ type: 'tour', tournament: running({ current: null }) });
  const final = stateOf({ status: 'finished', winner: 0, turn: 3 });
  final.sides[1].team = final.sides[1].team.map((member) => ({ ...member, hp: 0 }));
  await page.receive({ ...frameOf({ state: final, actions: [] }), type: 'events', events: [attack(0, 'Pikachu', 'Placaje'), damage(1, 200, 0), { type: 'faint', side: 1 }, { type: 'end', side: 0, winner: 0 }] });
  await settleTimers(8000);
  const result = page.main.querySelector('.arena .result.win')!;
  expect(result.querySelector('.result-card > p')?.textContent).toBe('Avanzas a la Final.');
  expect(result.querySelector('.result-card > small')?.textContent).toBe('Siguen las llaves del torneo');
  expect(page.main.querySelector('.post-battle .muted.pulse')?.textContent).toBe('Volviendo a las llaves del torneo…');
  expect(page.elsewhere()).toBeNull();
  await settleTimers(4500);
  expect(page.elsewhere()).toBe(`/t/${TOUR_ID}`);
  expect(takeCameFromMatch(TOUR_ID)).toBe('semi0001');
});

test('leaving in the middle of a turn stops the playback, its sounds, timers and observers, and clears the room', async () => {
  const page = await openCombat();
  const long = stateOf({ turn: 3 });
  await page.receive({ ...frameOf({ state: long }), type: 'events', events: Array.from({ length: 6 }, (_, i) => [attack(i % 2, i % 2 ? 'Starmie' : 'Pikachu', 'Placaje'), damage(1 - (i % 2), 10, 190 - i * 10)]).flat() });
  await settleTimers(1200);
  fireEvent.click(page.main.querySelector('.spot.foe')!);
  await settleTimers();
  page.navigate('/');
  await settleTimers();
  expect(music.stopCues).toHaveBeenCalled();
  expect(FakeResizeObserver.made[0].disconnected).toBe(true);
  expect(page.room().closed).toBe(true);
  expect(page.view.container.querySelector('.room-bar')).toBeNull();
  expect(document.body.classList.contains('in-room')).toBe(false);
  expect(dialogs()).toEqual([]);
  vi.mocked(music.sfx).mockClear();
  const sent = page.room().sent.length;
  await settleTimers(30_000);
  expect(music.sfx).not.toHaveBeenCalled();
  expect(page.room().sent).toHaveLength(sent);
});

test('leaving during the opening splash aborts the intro without sending out sprites or playing sounds later', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  signIn();
  const page = await mountBattle(challengeOf());
  page.room().open();
  await page.receive(frameOf({ state: stateOf({ turn: 1 }) }));
  await settleTimers(200);
  expect(page.main.querySelector('.vs-splash')).not.toBeNull();
  const arena = page.main.querySelector('.arena')!;
  page.navigate('/');
  await settleTimers();
  vi.mocked(music.sfx).mockClear();
  vi.mocked(music.cues).mockClear();
  await settleTimers(10_000);
  expect(music.sfx).not.toHaveBeenCalled();
  expect(music.cues).not.toHaveBeenCalled();
  expect(arena.querySelector('.trainer-sprite.shown')).toBeNull();
});

test('a forced switch phase asks who comes in and points at the team panel', async () => {
  const state = stateOf({ phase: 'replace' });
  state.sides[0].team[0].hp = 0;
  state.sides[0].mustSwitch = true;
  const page = await openCombat(frameOf({ state, actions: [{ type: 'switch', to: 1 }] }));
  expect(page.main.querySelector('.battle-controls h2')?.textContent).toBe('Pikachu no puede seguir. ¿Quién entra?');
  expect(page.main.querySelector('.battle-controls .switch-hint.forced')?.textContent).toBe(' Elige en el panel de tu equipo quién entra.');
  expect(page.main.querySelector('.team-panel.me')?.classList.contains('must-pick')).toBe(true);
  expect(page.main.querySelector('.spot.me')?.classList.contains('faint')).toBe(true);
});

test('the rival team hides fighters not seen yet', async () => {
  const state = stateOf();
  state.sides[1] = sideOf('Misty', [fighter('Starmie'), { ...fighter('Psyduck'), hidden: true }]);
  const page = await openCombat(frameOf({ state }));
  expect(page.main.querySelector('.team-panel.foe .team-mon.unknown')?.textContent).toBe('????Sin ver');
});
