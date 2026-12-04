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
import { matchupOf, togglePick } from './prep/prep.ts';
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
