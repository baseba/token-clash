import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { music } from '../../../../state/audio.ts';
import { forgetSession } from '../../../../auth/session.ts';
import { FakeResizeObserver } from '../../../profile/profile.setup.tsx';
import { challengeOf, FakeSocket, fighter, frameOf, mountBattle, sideOf, settleTimers, signIn, stateOf, stopFollowingLinks } from '../battle.setup.tsx';
import type { BattleAction, BattleState, SlotChoice } from '../battle.ts';

const texts = (root: ParentNode, selector: string) => [...root.querySelectorAll(selector)].map((element) => element.textContent);
const button = (root: ParentNode, label: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((element) => element.textContent?.trim() === label)!;
const acts = (page: { room: () => FakeSocket }) => page.room().sent.filter((message) => (message as { type: string }).type === 'act');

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
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
});
afterEach(() => {
  stopFollowingLinks();
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const doublesState = (): BattleState => ({
  ...stateOf(),
  slots: 2,
  sides: [
    sideOf('Ash', [fighter('Pikachu'), fighter('Charizard'), fighter('Blastoise')], {
      slots: [
        { fighter: 0, seat: 0, mustSwitch: false },
        { fighter: 2, seat: 0, mustSwitch: false },
      ],
    }),
    sideOf('Misty', [fighter('Starmie'), fighter('Psyduck')], {
      slots: [
        { fighter: 1, seat: 1, mustSwitch: false },
        { fighter: 0, seat: 1, mustSwitch: false },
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

const doublesChoices = (): SlotChoice[] => [
  {
    at: { side: 0, slot: 0 },
    actions: moves,
    aims: [
      {
        move: 0,
        options: [
          { side: 1, slot: 0 },
          { side: 1, slot: 1 },
        ],
      },
    ],
  },
  { at: { side: 0, slot: 1 }, actions: moves, aims: [] },
];

async function openDoubles(state = doublesState(), choices = doublesChoices()) {
  signIn();
  const challenge = challengeOf({ ai: 'easy' });
  const page = await mountBattle(challenge);
  page.room().open();
  await page.receive(frameOf({ state, seat: 0, actions: moves, choices }));
  await settleTimers(100);
  return page;
}

test('a doubles battle shows four fighters on the field, each with its own HUD, and both of yours active in the team panel', async () => {
  const page = await openDoubles();
  expect(page.main.querySelector<HTMLElement>('.arena')?.dataset.slots).toBe('2');
  expect(texts(page.main, '.hud .nm > span:first-child')).toEqual(['Psyduck', 'Starmie', 'Pikachu', 'Blastoise']);
  expect(page.main.querySelectorAll('.hud-stack.foe .hud.foe')).toHaveLength(2);
  expect(page.main.querySelector<HTMLElement>('.spot.foe.second')?.hidden).toBe(false);
  expect(page.main.querySelector('.spot.me.second .creature img')).not.toBeNull();
  expect(texts(page.main, '.team-panel.me .team-mon.active .team-info b')).toEqual(['Pikachu', 'Blastoise']);
});

test('choosing in doubles goes slot by slot: aim a move on the field or in the list, go back, then send both as one order', async () => {
  const page = await openDoubles();
  const controls = page.main.querySelector('.card.battle-controls')!;
  expect(controls.querySelector('.slot-step')?.textContent).toBe('1 de 2 · Pikachu');
  expect(controls.querySelector('h2')?.textContent).toBe('¿Qué hace Pikachu?');
  expect(controls.querySelector('.slot-back')).toBeNull();

  fireEvent.click(controls.querySelectorAll('.moves .move')[0]);
  await settleTimers();
  expect(controls.querySelector('h2')?.textContent).toBe('¿A quién apunta Pikachu con Placaje?');
  expect(texts(controls, '.aim-options .move')).toEqual(['PsyduckRival', 'StarmieRival']);
  expect(page.main.querySelectorAll('.spot.foe.aim-option')).toHaveLength(2);
  fireEvent.click(button(controls, 'Volver'));
  await settleTimers();
  expect(controls.querySelector('h2')?.textContent).toBe('¿Qué hace Pikachu?');
  expect(page.main.querySelectorAll('.spot.aim-option')).toHaveLength(0);

  fireEvent.click(controls.querySelectorAll('.moves .move')[0]);
  await settleTimers();
  fireEvent.click(page.main.querySelector('.spot.foe.second')!);
  await settleTimers();
  expect(controls.querySelector('.slot-step')?.textContent).toBe('2 de 2 · Blastoise');
  expect(controls.querySelector('h2')?.textContent).toBe('¿Qué hace Blastoise?');
  expect(controls.querySelector('.slot-back')?.textContent).toBe('← Atrás · Pikachu: Placaje → Starmie');
  expect(acts(page)).toEqual([]);

  fireEvent.click(controls.querySelector('.slot-back')!);
  await settleTimers();
  expect(controls.querySelector('.slot-step')?.textContent).toBe('1 de 2 · Pikachu');
  fireEvent.click(controls.querySelectorAll('.moves .move')[0]);
  await settleTimers();
  fireEvent.click(button(controls, 'PsyduckRival'));
  await settleTimers();
  fireEvent.click(controls.querySelectorAll('.moves .move')[1]);
  await settleTimers();
  expect(acts(page)).toEqual([
    {
      type: 'act',
      actions: [
        { type: 'move', move: 0, aim: { side: 1, slot: 0 } },
        { type: 'move', move: 1 },
      ],
    },
  ]);
  expect(texts(controls, '.wait-choice .wait-move')).toEqual(['Pikachu: Placaje → Psyduck', 'Blastoise: Ascuas']);
  expect(controls.querySelector('.wait-status')?.textContent).toBe('Esperando a Misty');
});

test('a fighter sent in for the first slot cannot be sent in again for the second', async () => {
  const page = await openDoubles();
  const panel = page.main.querySelector('.team-panel.me')!;
  const charizard = () => panel.querySelectorAll<HTMLElement>('.team-mon')[1];
  fireEvent.click(charizard().querySelector('.team-main')!);
  await settleTimers(1);
  fireEvent.click(button(charizard(), '⇄ Cambiar'));
  await settleTimers();
  expect(page.main.querySelector('.card.battle-controls .slot-step')?.textContent).toBe('2 de 2 · Blastoise');
  expect(charizard().classList.contains('can-switch')).toBe(false);
  fireEvent.click(charizard().querySelector('.team-main')!);
  await settleTimers(1);
  expect(charizard().querySelector('.team-choice button.is-disabled')?.getAttribute('data-tip')).toBe('Charizard ya entra por tu otro Pokémon.');
  expect(acts(page)).toEqual([]);
});

test('a doubles turn plays each event on the slot it names', async () => {
  const page = await openDoubles();
  const after = doublesState();
  after.turn = 3;
  after.sides[1].team[1].hp = 150;
  await page.receive({
    ...frameOf({ state: after, seat: 0, actions: moves, choices: doublesChoices() }),
    type: 'events',
    events: [
      { type: 'move', side: 0, slot: 1, name: 'Blastoise', move: 'Placaje', key: 'placaje', kind: 'attack', moveType: 'normal', category: 'physical', target: 'normal', flags: [], targets: [{ side: 1, slot: 0 }] },
      { type: 'damage', side: 1, slot: 0, amount: 50, hp: 150, max: 200, eff: 1 },
    ],
  });
  await settleTimers(15_000);
  expect(texts(page.main, '.card.log p').slice(-2)).toEqual(['Tu Blastoise usa Placaje Normal', '↳ Psyduck de Misty pierde 50 PV (200 → 150)']);
  expect(texts(page.main, '.hud-stack.foe .hpnum')).toEqual(['150 / 200 PV', '200 / 200 PV']);
  expect(page.main.querySelector('.card.battle-controls .slot-step')?.textContent).toBe('1 de 2 · Pikachu');
});

test('a rematch after a finished battle against the AI keeps its format', async () => {
  signIn();
  const rematch = () => ({ challenge: challengeOf({ id: 'next1234', ai: 'easy' }), joined: false });
  const doubles = await mountBattle(challengeOf({ ai: 'easy', format: 'doubles', status: 'finished', final: { ...doublesState(), status: 'finished', winner: 0, turn: 6 } }), { 'POST /api/challenges': rematch });
  await settleTimers(100);
  fireEvent.click(button(doubles.main, 'Revancha'));
  await settleTimers();
  expect(doubles.sent.filter((request) => request.method === 'POST').map(({ path, body }) => [path, body])).toEqual([['/api/challenges', { mode: 'team', ai: 'easy', format: 'doubles' }]]);
  cleanup();
  const singles = await mountBattle(challengeOf({ ai: 'easy', status: 'finished', final: stateOf({ status: 'finished', winner: 0, turn: 6 }) }), { 'POST /api/challenges': rematch });
  await settleTimers(100);
  fireEvent.click(button(singles.main, 'Revancha'));
  await settleTimers();
  expect(singles.sent.filter((request) => request.method === 'POST').map(({ path, body }) => [path, body])).toEqual([['/api/challenges', { mode: 'team', ai: 'easy' }]]);
});

test('after a solo queue battle the rematch looks for another rival in the queue', async () => {
  signIn();
  const queued = challengeOf({ format: 'doubles', visibility: 'private', status: 'finished', final: { ...doublesState(), status: 'finished', winner: 1, turn: 9 } });
  const page = await mountBattle(queued, { 'POST /api/parties': () => ({ party: { id: 'pty12345', leaderId: 'u1', members: [{ id: 'u1', name: 'Ash' }] } }) });
  await settleTimers(100);
  expect(page.main.querySelector('.pb-actions button.btn.primary')?.textContent).toBe(' Buscar otra · Solocola');
  fireEvent.click(button(page.main, 'Buscar otra · Solocola'));
  await settleTimers();
  expect(page.sent.filter((request) => request.method === 'POST').map(({ path, body }) => [path, body])).toEqual([['/api/parties', { format: 'doubles', mode: 'team' }]]);
  expect(page.elsewhere()).toBe('/cola/pty12345');
});

const nextTurnFrame = (choices: SlotChoice[]) => {
  const state = doublesState();
  state.turn = 3;
  return frameOf({ state, seat: 0, actions: moves, choices });
};

test('a frame for a later turn with no events drops the picks of the turn it replaced', async () => {
  const page = await openDoubles();
  const controls = page.main.querySelector('.card.battle-controls')!;
  fireEvent.click(controls.querySelectorAll('.moves .move')[1]);
  await settleTimers();
  expect(controls.querySelector('.slot-step')?.textContent).toBe('2 de 2 · Blastoise');

  await page.receive(nextTurnFrame(doublesChoices()));
  await settleTimers();
  expect(controls.querySelector('.slot-step')?.textContent).toBe('1 de 2 · Pikachu');
  expect(controls.querySelector('.slot-back')).toBeNull();
  fireEvent.click(controls.querySelectorAll('.moves .move')[2]);
  await settleTimers();
  fireEvent.click(controls.querySelectorAll('.moves .move')[1]);
  await settleTimers();
  expect(acts(page)).toEqual([
    {
      type: 'act',
      actions: [
        { type: 'move', move: 2 },
        { type: 'move', move: 1 },
      ],
    },
  ]);
});

test('a frame for a later turn that leaves one slot to choose asks for that slot instead of waiting', async () => {
  const page = await openDoubles();
  const controls = page.main.querySelector('.card.battle-controls')!;
  fireEvent.click(controls.querySelectorAll('.moves .move')[1]);
  await settleTimers();

  await page.receive(nextTurnFrame([doublesChoices()[1]]));
  await settleTimers();
  expect(controls.querySelector('.wait-status')).toBeNull();
  expect(controls.querySelector('h2')?.textContent).toBe('¿Qué hace Blastoise?');
  expect(controls.querySelector('.slot-steps')).toBeNull();
  fireEvent.click(controls.querySelectorAll('.moves .move')[2]);
  await settleTimers();
  expect(acts(page)).toEqual([{ type: 'act', actions: [{ type: 'move', move: 2 }] }]);
});

const replacementState = (fainted: number[]): BattleState => {
  const state = doublesState();
  state.phase = 'replace';
  state.sides[0].team.push(fighter('Venusaur'));
  for (const slot of fainted) {
    const own = state.sides[0];
    own.team[own.slots?.[slot]?.fighter ?? 0].hp = 0;
    own.slots = own.slots?.map((view, index) => (index === slot ? { ...view, mustSwitch: true } : view));
  }
  return state;
};

const replacing = (slot: number, bench: number[]): SlotChoice => ({ at: { side: 0, slot }, actions: bench.map((to) => ({ type: 'switch' as const, to })), aims: [] });

async function sendIn(page: Awaited<ReturnType<typeof openDoubles>>, index: number) {
  const member = () => page.main.querySelectorAll<HTMLElement>('.team-panel.me .team-mon')[index];
  fireEvent.click(member().querySelector('.team-main')!);
  await settleTimers(1);
  fireEvent.click(button(member(), '⇄ Cambiar'));
  await settleTimers();
}

test('a doubles replacement with one fainted slot asks only for that slot and sends its switch alone', async () => {
  const page = await openDoubles(replacementState([1]), [replacing(1, [1])]);
  const controls = page.main.querySelector('.card.battle-controls')!;
  expect(controls.querySelector('.slot-steps')).toBeNull();
  expect(controls.querySelector('h2')?.textContent).toBe('Blastoise no puede seguir. ¿Quién entra?');
  expect(controls.querySelector('.switch-hint')).not.toBeNull();
  await sendIn(page, 1);
  expect(acts(page)).toEqual([{ type: 'act', actions: [{ type: 'switch', to: 1 }] }]);
});

test('a doubles replacement with both slots fainted goes slot by slot, can go back, and sends both switches as one order', async () => {
  const page = await openDoubles(replacementState([0, 1]), [replacing(0, [1, 3]), replacing(1, [1, 3])]);
  const controls = page.main.querySelector('.card.battle-controls')!;
  expect(controls.querySelector('.slot-step')?.textContent).toBe('1 de 2 · Pikachu');
  expect(controls.querySelector('h2')?.textContent).toBe('Pikachu no puede seguir. ¿Quién entra?');
  await sendIn(page, 1);
  expect(controls.querySelector('.slot-step')?.textContent).toBe('2 de 2 · Blastoise');
  expect(controls.querySelector('.slot-back')?.textContent).toBe('← Atrás · cambiar a Charizard');

  fireEvent.click(controls.querySelector('.slot-back')!);
  await settleTimers();
  expect(controls.querySelector('.slot-step')?.textContent).toBe('1 de 2 · Pikachu');
  await sendIn(page, 3);
  await sendIn(page, 1);
  expect(acts(page)).toEqual([
    {
      type: 'act',
      actions: [
        { type: 'switch', to: 3 },
        { type: 'switch', to: 1 },
      ],
    },
  ]);
});

test('a timed-out turn arriving mid-choice plays out and starts the next choice from the first slot', async () => {
  const page = await openDoubles();
  const controls = page.main.querySelector('.card.battle-controls')!;
  fireEvent.click(controls.querySelectorAll('.moves .move')[1]);
  await settleTimers();
  expect(controls.querySelector('.slot-step')?.textContent).toBe('2 de 2 · Blastoise');

  const after = doublesState();
  after.turn = 3;
  await page.receive({
    ...frameOf({ state: after, seat: 0, actions: moves, choices: doublesChoices() }),
    type: 'events',
    timedOut: true,
    events: [{ type: 'move', side: 1, slot: 0, name: 'Psyduck', move: 'Placaje', key: 'placaje', kind: 'attack', moveType: 'normal', category: 'physical', target: 'normal', flags: [], targets: [{ side: 0, slot: 0 }] }],
  });
  await settleTimers(15_000);
  expect(texts(page.main, '.card.log p').some((line) => line?.includes('Se acabó el tiempo'))).toBe(true);
  expect(controls.querySelector('.slot-step')?.textContent).toBe('1 de 2 · Pikachu');
  expect(controls.querySelector('.slot-back')).toBeNull();
  expect(acts(page)).toEqual([]);
});

test('a replacement turn that becomes a choosing turn with the same slots drops the switch already picked', async () => {
  const page = await openDoubles(replacementState([0, 1]), [replacing(0, [1, 3]), replacing(1, [1, 3])]);
  const controls = page.main.querySelector('.card.battle-controls')!;
  await sendIn(page, 1);
  expect(controls.querySelector('.slot-step')?.textContent).toBe('2 de 2 · Blastoise');

  await page.receive(frameOf({ state: doublesState(), seat: 0, actions: moves, choices: doublesChoices() }));
  await settleTimers();
  expect(controls.querySelector('.slot-step')?.textContent).toBe('1 de 2 · Pikachu');
  fireEvent.click(controls.querySelectorAll('.moves .move')[2]);
  await settleTimers();
  fireEvent.click(controls.querySelectorAll('.moves .move')[1]);
  await settleTimers();
  expect(acts(page)).toEqual([
    {
      type: 'act',
      actions: [
        { type: 'move', move: 2 },
        { type: 'move', move: 1 },
      ],
    },
  ]);
});

test('a frame that offers the same slots with a smaller bench drops the switch already picked', async () => {
  const page = await openDoubles(replacementState([0, 1]), [replacing(0, [1, 3]), replacing(1, [1, 3])]);
  const controls = page.main.querySelector('.card.battle-controls')!;
  await sendIn(page, 1);
  expect(controls.querySelector('.slot-step')?.textContent).toBe('2 de 2 · Blastoise');

  await page.receive(frameOf({ state: replacementState([0, 1]), seat: 0, actions: moves, choices: [replacing(0, [3]), replacing(1, [3])] }));
  await settleTimers();
  expect(controls.querySelector('.slot-step')?.textContent).toBe('1 de 2 · Pikachu');
  expect(acts(page)).toEqual([]);
});

test('a single doubles pick waits with its move tint and type, and a single switch with the switch look', async () => {
  const page = await openDoubles(doublesState(), [doublesChoices()[1]]);
  const controls = page.main.querySelector('.card.battle-controls')!;
  fireEvent.click(controls.querySelectorAll('.moves .move')[1]);
  await settleTimers();
  expect(controls.querySelector('.wait-choice .wait-move b')?.textContent).toBe('Blastoise: Ascuas');
  expect(controls.querySelector('.wait-choice')?.classList.contains('switch')).toBe(false);
  expect(controls.querySelector('.wait-choice .type-badge')?.textContent).toBe('Fuego');
  cleanup();

  const replacement = await openDoubles(replacementState([1]), [replacing(1, [1])]);
  await sendIn(replacement, 1);
  const waiting = replacement.main.querySelector('.card.battle-controls .wait-choice')!;
  expect(waiting.classList.contains('switch')).toBe(true);
  expect(waiting.querySelector('.type-badge')).toBeNull();
});
