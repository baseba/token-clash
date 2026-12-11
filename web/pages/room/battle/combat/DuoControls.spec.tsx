import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { music } from '../../../../state/audio.ts';
import { forgetSession } from '../../../../auth/session.ts';
import { toastState } from '../../../../state/toast.ts';
import { FakeResizeObserver } from '../../../profile/profile.setup.tsx';
import { challengeOf, countdownOf, FakeSocket, fighter, frameOf, mountBattle, sideOf, settleTimers, signIn, stateOf, stopFollowingLinks } from '../battle.setup.tsx';
import type { BattleAction, BattleState, DuoView } from '../battle.ts';

const texts = (root: ParentNode, selector: string) => [...root.querySelectorAll(selector)].map((element) => element.textContent);
const button = (root: ParentNode, label: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((element) => element.textContent?.trim() === label)!;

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
  for (const kind of ['sfx', 'cues', 'play', 'victory', 'stop', 'stopCues', 'preload', 'preloadCues'] as const) vi.spyOn(music, kind).mockImplementation(() => undefined);
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.open) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
});
afterEach(() => {
  stopFollowingLinks();
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const duoState = (): BattleState => ({
  ...stateOf(),
  slots: 2,
  sides: [
    sideOf('Ash', [fighter('Pikachu'), fighter('Charizard'), fighter('Blastoise'), fighter('Venusaur')], {
      slots: [
        { fighter: 0, seat: 0, mustSwitch: false },
        { fighter: 2, seat: 2, mustSwitch: false },
      ],
    }),
    sideOf('Misty', [fighter('Starmie'), fighter('Psyduck'), fighter('Onix'), fighter('Eevee')], {
      slots: [
        { fighter: 0, seat: 1, mustSwitch: false },
        { fighter: 2, seat: 3, mustSwitch: false },
      ],
    }),
  ],
});

const moves: BattleAction[] = [
  { type: 'move', move: 0 },
  { type: 'move', move: 1 },
  { type: 'move', move: 2 },
  { type: 'switch', to: 1 },
];

const duoOf = (extra: Partial<DuoView> = {}): DuoView => ({
  seats: [
    { name: 'Ash', side: 0 },
    { name: 'Misty', side: 1 },
    { name: 'Brock', side: 0 },
    { name: 'Gary', side: 1 },
  ],
  owners: [[0, 0, 2, 2], [1, 1, 3, 3]], owing: [0, 1, 2, 3], away: [], autopilot: [], surrenders: [], ...extra });

const duoFrame = (extra: Partial<DuoView> = {}) => frameOf({ state: duoState(), seat: 0, actions: moves, choices: [{ at: { side: 0, slot: 0 }, actions: moves, aims: [] }], duo: duoOf(extra) });

async function openDuo(frame = duoFrame()) {
  signIn();
  const page = await mountBattle(challengeOf({ format: 'duo', visibility: 'private' }));
  page.room().open();
  await page.receive(frame);
  await settleTimers(100);
  return page;
}

test('in a duo battle you command only your slot, and your partner\'s fighters are marked as theirs', async () => {
  const page = await openDuo();
  const controls = page.main.querySelector('.card.battle-controls')!;
  expect(controls.querySelector('.slot-step')).toBeNull();
  expect(controls.querySelector('h2')?.textContent).toBe('¿Qué hace Pikachu?');
  const mine = page.main.querySelector('.team-panel.me')!;
  expect(mine.querySelector('.team-role')?.textContent).toBe('Tú y Brock');
  expect(texts(mine, '.team-mon.partner .team-info b')).toEqual(['Blastoise', 'Venusaur']);
  expect(texts(mine, '.duo-cols b')).toEqual(['Ash', 'Brock']);
  expect(texts(mine, '.team-mon .team-main').length).toBe(4);
  expect([...mine.querySelectorAll('.team-main')].map((main) => main.getAttribute('aria-label'))).toEqual(['Opciones de Pikachu', 'Opciones de Charizard', 'Ver info de Blastoise', 'Ver info de Venusaur']);
  fireEvent.click(mine.querySelectorAll('.team-main')[2]);
  await settleTimers();
  expect(mine.querySelector('.team-choice')).toBeNull();
  expect(texts(page.main.querySelector('.team-panel.foe')!, '.duo-cols b')).toEqual(['Misty', 'Gary']);
});

test('after choosing you wait for your partner by name, then for the rivals', async () => {
  const page = await openDuo();
  const controls = page.main.querySelector('.card.battle-controls')!;
  fireEvent.click(controls.querySelectorAll('.moves .move')[1]);
  await settleTimers();
  await page.receive(duoFrame({ owing: [1, 2, 3] }));
  await settleTimers();
  expect(controls.querySelector('.wait-status')?.textContent).toBe('Esperando a Brock');
  await page.receive(duoFrame({ owing: [1, 3] }));
  await settleTimers();
  expect(controls.querySelector('.wait-status')?.textContent).toBe('Esperando a Misty y Gary');
});

test('a partner on autopilot is announced, and a duo surrender is a vote the partner settles', async () => {
  const page = await openDuo(duoFrame({ autopilot: [2] }));
  const note = () => page.main.querySelector('.duo-note')?.textContent;
  expect(note()).toBe(' Brock se desconectó: la IA juega su parte hasta que vuelva.');
  await page.receive(duoFrame());
  await settleTimers();
  expect(note()).toBeUndefined();
  fireEvent.click(page.bar()!.querySelector('.forfeit-btn')!);
  await settleTimers();
  const dialog = [...document.querySelectorAll<HTMLDialogElement>('dialog')].find((shown) => shown.classList.contains('confirm-dlg'))!;
  expect(texts(dialog, '.forfeit-confirm p')[0]).toBe('Si Brock también se rinde, Misty y Gary ganan esta pelea.');
  fireEvent.click(button(dialog, 'Rendirme'));
  await settleTimers();
  expect(page.room().sent.at(-1)).toEqual({ type: 'surrender' });
  await page.receive(duoFrame({ surrenders: [0] }));
  await settleTimers();
  expect(note()).toBe(' Pediste rendirte: falta que Brock acepte.');
  cleanup();
  const asked = await openDuo(duoFrame({ surrenders: [2] }));
  expect(asked.main.querySelector('.duo-note')?.textContent).toBe(' Brock quiere rendirse. Si tú también te rindes, pierden la pelea.');
});

test('a partner without a connection is announced during the grace, before the autopilot takes over', async () => {
  const page = await openDuo(duoFrame({ away: [2], owing: [2] }));
  expect(page.main.querySelector('.duo-note')?.textContent).toBe(' Brock se desconectó: si no vuelve pronto, la IA juega su parte.');
  await page.receive(duoFrame({ away: [2], autopilot: [2] }));
  await settleTimers();
  expect(page.main.querySelector('.duo-note')?.textContent).toBe(' Brock se desconectó: la IA juega su parte hasta que vuelva.');
});

test('after your surrender vote the flag waits for your partner, and it comes back once a resolved turn clears the vote', async () => {
  const page = await openDuo();
  const flag = () => page.bar()!.querySelector<HTMLButtonElement>('.forfeit-btn')!;
  fireEvent.click(flag());
  await settleTimers();
  const dialog = [...document.querySelectorAll<HTMLDialogElement>('dialog')].find((shown) => shown.classList.contains('confirm-dlg'))!;
  fireEvent.click(button(dialog, 'Rendirme'));
  await page.receive(duoFrame({ surrenders: [0] }));
  await settleTimers();
  expect([flag().disabled, flag().getAttribute('data-tip')]).toEqual([true, 'Ya pediste rendirte: falta Brock']);
  await page.receive(duoFrame());
  await settleTimers();
  expect([flag().disabled, flag().getAttribute('data-tip')]).toEqual([false, 'Abandonar esta pelea']);
});

test('the top bar names each pair, so the partner never sees the leader tagged as themselves', async () => {
  const page = await openDuo(frameOf({ state: duoState(), seat: 2, you: 0, actions: moves, choices: [{ at: { side: 0, slot: 1 }, actions: moves, aims: [] }], duo: duoOf() }));
  const pills = [...page.bar()!.querySelectorAll('.vs-line .who-pill')];
  expect(pills.map((pill) => pill.querySelector('b')?.textContent)).toEqual(['Ash y Brock', 'Misty y Gary']);
  expect(pills.map((pill) => Boolean(pill.querySelector('.match-you')))).toEqual([true, false]);
});

test('the 2 vs 2 countdown shows the four players by pair, and a partner counts as a player instead of a late watcher', async () => {
  signIn();
  const page = await mountBattle(challengeOf({ format: 'duo', visibility: 'private' }));
  page.room().open();
  const [ash, misty] = countdownOf().players;
  const brock = { ...ash, id: 'u3', name: 'Brock' };
  const gary = { ...misty, id: 'u4', name: 'Gary' };
  await page.receive(countdownOf({ you: 0, players: [{ ...ash, partner: brock }, { ...misty, partner: gary }] }));
  const card = page.main.querySelector('section.card.match')!;
  expect(card.querySelector('h1')?.textContent).toBe('¡Pareja rival encontrada!');
  expect(card.querySelector<HTMLElement>('.match-late')?.hidden).toBe(true);
  expect([...card.querySelectorAll('.match-pair')].map((pair) => pair.querySelectorAll('.match-player').length)).toEqual([2, 2]);
  expect([...card.querySelectorAll('.match-pair .match-name')].map((name) => name.textContent)).toEqual(['AshRed', 'BrockRed', 'MistyMisty', 'GaryMisty']);
  expect(texts(card, '.match-chips .chip').at(-1)).toBe(' 2 vs 2');
});

test('after a 2 vs 2 battle the rematch rebuilds the room with the same mode', async () => {
  signIn();
  const finished = challengeOf({ format: 'duo', visibility: 'private', status: 'finished', final: { ...duoState(), status: 'finished', winner: 0, turn: 9 } });
  const page = await mountBattle(finished, { 'POST /api/parties': () => ({ party: { id: 'pty12345', leaderId: 'u1', members: [{ id: 'u1', name: 'Ash' }] } }) });
  await settleTimers(100);
  fireEvent.click(button(page.main, 'Revancha · 2 vs 2'));
  await settleTimers();
  expect(page.sent.filter((request) => request.method === 'POST').map(({ path, body }) => [path, body])).toEqual([['/api/parties', { format: 'duo', mode: 'team', rematchOf: finished.id }]]);
  expect(page.elsewhere()).toBe('/cola/pty12345?formato=duo');
  expect(toastState().message).not.toContain('Te uniste');
});

test('a 2 vs 2 rematch that lands in the room the partner already opened says so', async () => {
  signIn();
  const finished = challengeOf({ format: 'duo', visibility: 'private', status: 'finished', final: { ...duoState(), status: 'finished', winner: 0, turn: 9 } });
  const page = await mountBattle(finished, { 'POST /api/parties': () => ({ party: { id: 'pty67890', leaderId: 'u3', members: [{ id: 'u3', name: 'Brock' }, { id: 'u1', name: 'Ash' }] } }) });
  await settleTimers(100);
  fireEvent.click(button(page.main, 'Revancha · 2 vs 2'));
  await settleTimers();
  expect(toastState().message).toBe('Te uniste a la sala de Brock');
  expect(page.elsewhere()).toBe('/cola/pty67890?formato=duo');
});
