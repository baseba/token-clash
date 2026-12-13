import { afterEach, expect, test, vi } from 'vitest';
import { connectLive } from '../live-socket.ts';
import { notifier } from '../../../state/audio.ts';
import { FakeSocket } from '../../home/home.setup.tsx';
import { createRoomAlerts } from './alerts.ts';
import { challengeOf, countdownOf, frameOf, lobbyOf, previewOf, sideOf, fighter, stateOf } from './battle.setup.tsx';
import { sideChips } from './combat/BattleHud.tsx';
import { countdownCaption } from './lobby/CountdownView.tsx';
import { waitingCaption } from './lobby/DuelLobby.tsx';
import { fieldStates } from './combat/FieldPill.tsx';
import { matchupOf, slotNote, togglePick } from './prep/prep.ts';
import { duoColumns, fighterOwner, ownerName, ownerOf, sideTitles, sideTrainers, yourFightersDown } from './combat/duo.ts';
import { resultView } from './combat/engine/result.ts';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('the result names the winner from each seat, with the tournament round, the champion and the Tower guest line', () => {
  const view = stateOf();
  expect(resultView(challengeOf(), view, 0, 0, 0)).toMatchObject({ kind: 'win', title: '¡VICTORIA!', sub: 'Venciste a Misty.', icon: 'trophy', footnote: 'Toca para cerrar', quote: null });
  expect(resultView(challengeOf(), view, 0, 0, 1)).toMatchObject({ kind: 'lose', title: 'DERROTA', sub: 'Misty ganó esta vez.', icon: 'skull' });
  expect(resultView(challengeOf(), view, null, 0, 1)).toMatchObject({ kind: 'watch', title: '¡Gana Misty!', sub: 'Ash vs Misty', icon: 'flag' });
  expect(resultView(challengeOf(), view, 0, 0, null)).toMatchObject({ kind: 'draw', title: 'EMPATE', sub: 'Nadie quedó en pie.', icon: 'draw' });
  const final = { id: 't1', size: 4, round: 'Final', next: null, final: true, number: 3, total: 3 };
  expect(resultView(challengeOf({ tournament: final }), view, 0, 0, 0)).toMatchObject({ title: '¡CAMPEÓN!', sub: '¡Ganaste el torneo!', champion: true, footnote: 'Siguen las llaves del torneo' });
  expect(resultView(challengeOf({ tournament: final }), view, null, 0, 1)).toMatchObject({ sub: 'Misty es campeón del torneo · Ash queda segundo.', icon: 'trophy' });
  const semi = { ...final, round: 'Semifinales', next: 'Final', final: false };
  expect(resultView(challengeOf({ tournament: semi }), view, 0, 0, 1).sub).toBe('Misty sigue en el torneo. Quedaste fuera en Semifinales.');
  const staging = { scene: 'cave', music: 'cave', guestAvatar: 'hiker', returnTo: '/torre', guestSays: { lose: 'Me ganaste.', win: 'Te gané.' } };
  expect(resultView(challengeOf({ staging }), view, 0, 0, 0).quote).toEqual({ avatar: 'hiker', text: '«Me ganaste.»' });
  expect(resultView(challengeOf({ staging }), view, null, 0, 0).quote).toBeNull();
});

test('the field lists weather, terrain and rooms with their details, and a suppressed weather says so', () => {
  expect(fieldStates({})).toEqual([]);
  expect(fieldStates({ weather: 'sun', weatherSuppressed: true, terrain: 'misty', rooms: { trickroom: true, unknown: true } })).toEqual([
    { icon: 'sun', name: 'Sol (sin efecto)', detail: 'Una habilidad anula los efectos del clima.' },
    { icon: 'fog', name: 'Campo de Niebla', detail: 'Quien toca el suelo no sufre problemas de estado ni confusión, y los ataques Dragón contra él pegan la mitad.' },
    { icon: 'repeat', name: 'Espacio Raro', detail: 'Los más lentos atacan primero.' },
  ]);
});

test('side chips show hazards with layers, lasting conditions, toxic spikes and an attack on its way', () => {
  const side = sideOf('Misty', [fighter('Starmie')], { hazards: { spikes: 2, stealthrock: true, stickyweb: false }, conds: { tailwind: 3 }, wish: true, toxicSpikes: 1, future: 'Premonición' });
  expect(sideChips(side).map((chip) => chip.text)).toEqual([' Púas ×2', ' Trampa Rocas', ' Viento Afín 3', ' Deseo', ' Púas Tóxicas ×1', ' Premonición']);
});

test('lobby and countdown captions say who is missing', () => {
  expect(waitingCaption(lobbyOf())).toBe('Falta que tú aprietes «¡Estoy listo!».');
  expect(waitingCaption(lobbyOf({ players: lobbyOf().players.map((player) => ({ ...player, ready: true })) }))).toBeNull();
  expect(countdownCaption(countdownOf({ waiting: ['Misty'] }))).toBe('Esperando a Misty…');
  expect(countdownCaption(countdownOf({ tournament: { id: 't1', size: 8, round: 'Cuartos', next: 'Semifinales', final: false, number: 2, total: 7 } }))).toBe('Pelea 2 de 7 · parte en…');
});

test('picks toggle in order and stop at the needed count, and a matchup reads moves before types', () => {
  expect(togglePick([], 2, 3)).toEqual([2]);
  expect(togglePick([2, 0], 2, 3)).toEqual([0]);
  expect(togglePick([1, 2, 3], 4, 3)).toBe('full');
  const watery = [{ name: 'Starmie', types: ['water'] }];
  expect(matchupOf({ types: ['fire'], moves: undefined }, watery)).toEqual({ strong: [], weak: watery, byMoves: false });
  expect(matchupOf({ types: ['fire'], moves: fighter('Pikachu', { moves: [{ ...fighter('Pikachu').moves[0], type: 'electric' }] }).moves }, watery)).toEqual({ strong: watery, weak: watery, byMoves: true });
});

test('room alerts ask to pick once per prep and to play once per turn, but not on a forced turn', () => {
  const notify = vi.spyOn(notifier, 'notify').mockImplementation(() => undefined);
  const alerts = createRoomAlerts(challengeOf());
  alerts.check(previewOf());
  alerts.check(frameOf({ state: stateOf({ turn: 4 }) }));
  alerts.check(frameOf({ forced: true }));
  alerts.check(frameOf({ you: null }));
  const switching = stateOf({ turn: 5, phase: 'replace' });
  switching.sides[0].mustSwitch = true;
  alerts.check(frameOf({ state: switching }));
  expect(notify.mock.calls).toEqual([
    ['pick:duel1234', '¡Elige tu equipo!', 'Tu pelea contra Misty está por empezar.'],
    ['turn:duel1234:4:false', '¡Te toca!', 'Turno 4 contra Misty.'],
    ['turn:duel1234:5:true', '¡Elige quién entra!', 'Turno 5 contra Misty.'],
  ]);
});

test('a live socket says hello on open, backs off when it drops, reconnects on demand and stops for good', () => {
  vi.useFakeTimers();
  FakeSocket.opened = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  const received: unknown[] = [];
  const live = connectLive(() => ({ type: 'hello', room: 'r1' }), (message) => received.push(message));
  FakeSocket.opened[0].open();
  expect(FakeSocket.opened[0].sent).toEqual([{ type: 'hello', room: 'r1' }]);
  FakeSocket.opened[0].receive({ type: 'lobby' });
  expect(received).toEqual([{ type: 'lobby' }]);
  FakeSocket.opened[0].drop();
  vi.advanceTimersByTime(999);
  expect(FakeSocket.opened).toHaveLength(1);
  vi.advanceTimersByTime(1);
  expect(FakeSocket.opened).toHaveLength(2);
  live.reconnect();
  expect(FakeSocket.opened[1].closed).toBe(true);
  expect(FakeSocket.opened).toHaveLength(3);
  expect(live.send({ type: 'x' })).toBe(false);
  FakeSocket.opened[2].open();
  expect(live.send({ type: 'x' })).toBe(true);
  live.stop();
  FakeSocket.opened[2].drop();
  vi.advanceTimersByTime(10_000);
  expect(FakeSocket.opened).toHaveLength(3);
});

const duoOf = (you: number | null, seat: number | null, hp: number[] = [10, 10, 10, 10]) => ({
  you,
  seat,
  state: { sides: [{ name: 'Ash', team: hp.map((left) => ({ hp: left })) }, { name: 'Misty', team: [] }] },
  duo: {
    seats: [
      { name: 'Ash', side: 0 },
      { name: 'Misty', side: 1 },
      { name: 'Brock', side: 0 },
      { name: 'Gary', side: 1 },
    ],
    owners: [[0, 0, 2, 2], [1, 1, 3, 3]],
    owing: [],
    away: [],
    autopilot: [],
    surrenders: [],
  },
});

test('a 2 vs 2 names each side by its pair and each fighter by the player who owns it', () => {
  expect(sideTitles(duoOf(0, 0))).toEqual(['Ash y Brock', 'Misty y Gary']);
  expect([ownerName(duoOf(0, 0), 0, 2), ownerName(duoOf(0, 0), 1, 0)]).toEqual(['Brock', 'Misty']);
  expect(ownerName({ you: 0, seat: 0 }, 0, 0)).toBeNull();
  expect([fighterOwner(duoOf(0, 0), 0, 0), fighterOwner(duoOf(0, 0), 0, 2), fighterOwner(duoOf(0, 0), 1, 0)]).toEqual([{ you: true, name: 'Ash' }, { you: false, name: 'Brock' }, { you: false, name: 'Misty' }]);
});

test('a 2 vs 2 brings both trainers of a side on stage, and each fighter comes out of its own trainer\'s ball', () => {
  const seats = [
    { name: 'Ash', side: 0, avatar: 'red', ball: 'gb' },
    { name: 'Misty', side: 1, avatar: 'misty', ball: 'pb' },
    { name: 'Brock', side: 0, avatar: null, ball: 'ub' },
    { name: 'Gary', side: 1, avatar: 'blue', ball: 'mb' },
  ];
  const base = duoOf(0, 0);
  const duo = { duo: { ...base.duo, seats }, state: { sides: [{ name: 'Ash', avatar: 'red' }, { name: 'Misty', avatar: 'misty' }] } };
  expect(sideTrainers(duo, 0)).toEqual([seats[0], seats[2]]);
  expect(sideTrainers({ state: duo.state }, 1)).toEqual([{ name: 'Misty', avatar: 'misty' }]);
  expect([ownerOf(duo, 0, 0), ownerOf(duo, 0, 2), ownerOf(duo, 1, 3)]).toEqual([{ ball: 'gb', partner: false }, { ball: 'ub', partner: true }, { ball: 'mb', partner: true }]);
  expect(ownerOf({}, 0, 0)).toEqual({ ball: null, partner: false });
});

test('a 2 vs 2 team panel keeps three rows: one column per player, yours first', () => {
  const brock = duoColumns(duoOf(0, 2), 0);
  expect(brock?.names).toEqual(['Brock', 'Ash']);
  expect(brock?.order).toEqual([2, 3, 0, 1]);
  expect(brock?.places[3]).toEqual({ 'grid-column': '1', 'grid-row': '3' });
  expect(brock?.places[0]).toEqual({ 'grid-column': '2', 'grid-row': '2' });
  expect(duoColumns(duoOf(0, 0), 1)?.names).toEqual(['Misty', 'Gary']);
  expect(duoColumns({ you: 0, seat: 0 }, 0)).toBeNull();
});

test('a 2 vs 2 player is down once every fighter they own fainted, whatever the partner has left', () => {
  expect(yourFightersDown(duoOf(0, 0, [0, 0, 10, 10]))).toBe(true);
  expect(yourFightersDown(duoOf(0, 2, [0, 0, 10, 10]))).toBe(false);
  expect(yourFightersDown(duoOf(0, 0, [0, 5, 0, 0]))).toBe(false);
  expect(yourFightersDown(duoOf(null, null, [0, 0, 0, 0]))).toBe(false);
});

test('the 2 vs 2 result speaks of pairs, in plural', () => {
  const view = stateOf();
  expect(resultView(challengeOf(), view, 0, 0, 0, ['Ash y Brock', 'Misty y Gary'])).toMatchObject({ sub: 'Le ganaron a Misty y Gary.', pairs: ['Ash y Brock', 'Misty y Gary'] });
  expect(resultView(challengeOf(), view, 0, 0, 1, ['Ash y Brock', 'Misty y Gary']).sub).toBe('Misty y Gary ganaron esta vez.');
  expect(resultView(challengeOf(), view, null, 0, 1, ['Ash y Brock', 'Misty y Gary'])).toMatchObject({ title: '¡Ganan Misty y Gary!', sub: 'Ash y Brock vs Misty y Gary' });
});

test('the 2 vs 2 prep tells each player which slot they command, and a side alone gets no note', () => {
  const side = (name: string, team: number) => ({ name, side: team, party: [], needed: 3, ready: false });
  const preview = { sides: [side('Ash', 0), side('Misty', 1), side('Brock', 0), side('Gary', 1)] };
  expect(slotNote(preview, 0)).toBe('En 2 vs 2 cada uno elige 3 y manda a uno de los dos Pokémon de su lado: tú, al de la izquierda; Brock, al de la derecha. Solo cambias entre los tuyos.');
  expect(slotNote(preview, 2)).toBe('En 2 vs 2 cada uno elige 3 y manda a uno de los dos Pokémon de su lado: tú, al de la derecha; Ash, al de la izquierda. Solo cambias entre los tuyos.');
  expect(slotNote({ sides: [side('Ash', 0), side('Misty', 1)] }, 0)).toBeNull();
});
