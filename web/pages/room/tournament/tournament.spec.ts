import { afterEach, expect, test, vi } from 'vitest';
import { notifier } from '../../../state/audio.ts';
import { setCameFromMatch, takeCameFromMatch } from '../tournament-handoff.ts';
import { createTournamentAlerts } from './alerts.ts';
import { advanceTarget, drawDuration, entryName, entryOf, followDelay, frameKey, isDrawing, lobbyCount, matchAt, matchNumber, playsIn, roundState, runnerUp, secondsLeft, seedOf, skippableBy, upcomingMatch } from './tournament.ts';
import { aiSeat, FOUR, lobby, match, running, seat } from './tournament.setup.tsx';

afterEach(() => vi.restoreAllMocks());

const EIGHT = running({
  size: 8,
  current: null,
  rounds: [
    { name: 'Cuartos', matches: [match(5, 0, { winner: 5 }), match(1, 4, { winner: 4 }), match(2, 7), match(3, 6)] },
    { name: 'Semifinales', matches: [match(5, 4), match(null, null)] },
    { name: 'Final', matches: [match(null, null)] },
  ],
});

test('only the host can skip a live match, and only one between two AIs', () => {
  const hosting = running({ seats: FOUR });
  expect([skippableBy(hosting, match(1, 3)), skippableBy(hosting, match(0, 1)), skippableBy(hosting, match(1, null))]).toEqual([true, false, false]);
  expect(skippableBy({ ...hosting, host: false }, match(1, 3))).toBe(false);
});

test('in a 2 vs 2 tournament each pair plays as its captain seat, named by both partners', () => {
  const duo = running({ seats: FOUR, format: 'duo', you: 1 });
  expect([entryOf(duo, 1), entryOf(duo, 2), entryOf(duo, null)]).toEqual([0, 2, null]);
  expect(entryName(duo, 0)).toBe(`${FOUR[0].name} y ${FOUR[1].name}`);
  expect([playsIn(duo, match(0, 2)), playsIn(duo, match(2, null))]).toEqual([true, false]);
  expect(runnerUp({ ...duo, rounds: [{ name: 'Final', matches: [match(0, 2, { winner: 0 })] }] })).toBe('Misty y nora ai');
  expect(skippableBy({ ...duo, host: true }, match(0, 2))).toBe(false);
});

test('seeds follow the first-round order and matches are numbered across rounds', () => {
  expect([5, 0, 4, 6, 9].map((seatIndex) => seedOf(EIGHT, seatIndex))).toEqual([1, 2, 4, 8, null]);
  expect(seedOf(lobby(), 0)).toBeNull();
  expect([matchNumber(EIGHT, 0, 3), matchNumber(EIGHT, 1, 0), matchNumber(EIGHT, 2, 0)]).toEqual([4, 5, 7]);
});

test('the next match is the first one with both players and no winner, and only when nothing is live', () => {
  expect(upcomingMatch(EIGHT)).toEqual({ round: 0, index: 2 });
  expect(upcomingMatch(running())).toBeNull();
  expect([0, 1, 2].map((round) => roundState(EIGHT, round))).toEqual(['now', 'later', 'later']);
  const quartersDone = { ...EIGHT, rounds: EIGHT.rounds.map((round, i) => (i === 0 ? { ...round, matches: round.matches.map((played) => ({ ...played, winner: played.seatA })) } : round)) };
  expect([0, 1, 2].map((round) => roundState(quartersDone, round))).toEqual(['done', 'now', 'later']);
});

test('the runner-up is the loser of a decided final', () => {
  expect(runnerUp(running())).toBeNull();
  expect(runnerUp(running({ rounds: [{ name: 'Final', matches: [match(0, 2, { winner: 2 })] }] }))).toBe('Ash');
  expect(runnerUp(running({ rounds: [{ name: 'Final', matches: [match(0, 2, { winner: 0 })] }] }))).toBe('Misty');
});

test('a played match advances its winner to the matching side of the next round, and the final to the trophy', () => {
  expect(matchAt(EIGHT, 'nope')).toBeNull();
  const withIds = { ...EIGHT, rounds: EIGHT.rounds.map((round, r) => ({ ...round, matches: round.matches.map((played, i) => ({ ...played, challengeId: `m${r}${i}` })) })) };
  expect(matchAt(withIds, 'm03')).toEqual({ round: 0, index: 3 });
  expect(advanceTarget(withIds, { round: 0, index: 3 })).toEqual({ round: 1, index: 1, side: 'seatB' });
  expect(advanceTarget(withIds, { round: 1, index: 0 })).toEqual({ round: 2, index: 0, side: 'seatA' });
  expect(advanceTarget(withIds, { round: 2, index: 0 })).toBe('trophy');
});

test('the lobby counts players while seats are free and ready players once full', () => {
  expect(lobbyCount(lobby())).toBe('1/4 jugadores · Faltan 3 jugadores');
  expect(lobbyCount(lobby({ seats: FOUR.slice(0, 3) }))).toBe('3/4 jugadores · Faltan 1 jugador');
  expect(lobbyCount(lobby({ seats: FOUR }))).toBe('4/4 jugadores · 4 de 4 listos');
});

test('the clock helpers: draw windows, whole seconds left, draw length and the follow wait', () => {
  expect([isDrawing({ drawAt: null }, 10_000, 4000), isDrawing({ drawAt: 7000 }, 10_000, 4000), isDrawing({ drawAt: 6000 }, 10_000, 4000)]).toEqual([false, true, false]);
  expect([secondsLeft(10_001, 5000), secondsLeft(10_000, 5000), secondsLeft(4000, 5000)]).toEqual([6, 5, 0]);
  expect(drawDuration(8)).toBe(1200 + 8 * 220 + 400);
  expect([followDelay(1000, 0, 0), followDelay(1000, 5000, 2000), followDelay(1000, 0, 3000)]).toEqual([0, 4000, 2000]);
});

test('the frame key ignores the server clock, so a frame that only moves it repaints nothing', () => {
  expect(frameKey(lobby({ serverNow: 1 }))).toBe(frameKey(lobby({ serverNow: 2 })));
  expect(frameKey(lobby())).not.toBe(frameKey(lobby({ seats: [seat('Ash', { ready: true })] })));
});

test('alerts fire for the seated player only: once when the room fills and once each time only they are missing', () => {
  const notify = vi.spyOn(notifier, 'notify').mockImplementation(() => undefined);
  const missingYou = FOUR.map((taken, i) => (i === 0 ? { ...taken, ready: false } : taken));
  const alerts = createTournamentAlerts(lobby({ seats: FOUR.slice(0, 3) }));
  alerts.check(lobby({ seats: FOUR.slice(0, 3) }));
  alerts.check(lobby({ seats: missingYou }));
  alerts.check(lobby({ seats: missingYou }));
  alerts.check(lobby({ seats: FOUR }));
  alerts.check(lobby({ seats: missingYou }));
  expect(notify.mock.calls).toEqual([
    ['tour-full:tour1234:1', '¡Tu torneo se llenó!', 'Los 4 asientos están ocupados. Aprieta «¡Estoy listo!» para empezar.'],
    ['tour-ready:tour1234:2', 'Solo faltas tú', 'Todos en el torneo están listos. Aprieta «¡Estoy listo!» para que parta.'],
    ['tour-ready:tour1234:3', 'Solo faltas tú', 'Todos en el torneo están listos. Aprieta «¡Estoy listo!» para que parta.'],
  ]);
  const watcher = createTournamentAlerts(lobby({ you: null, seats: FOUR.slice(0, 3) }));
  watcher.check(lobby({ you: null, seats: [...FOUR.slice(0, 3), aiSeat('nora ai - fácil')] }));
  expect(notify).toHaveBeenCalledTimes(3);
});

test('the handoff from a finished tournament match is taken once, and only by its own tournament', () => {
  setCameFromMatch({ tournamentId: 'tour1234', challengeId: 'semi0001' });
  expect(takeCameFromMatch('other999')).toBeNull();
  expect(takeCameFromMatch('tour1234')).toBeNull();
  setCameFromMatch({ tournamentId: 'tour1234', challengeId: 'semi0001' });
  expect(takeCameFromMatch('tour1234')).toBe('semi0001');
  expect(takeCameFromMatch('tour1234')).toBeNull();
});
