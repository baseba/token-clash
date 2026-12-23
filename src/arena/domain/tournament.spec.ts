import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBracket, nextMatch, recordWinner, roundName, matchNumber, totalMatches, tournamentMatchFor, Tournament, type TournamentState } from './tournament.js';
import { aiLevelOf } from '../../combat/domain/ai.js';
import { DomainError } from '../../shared/domain/errors.js';
import { AI_NAMES } from './challenge.js';

const tournament = (size = 4, extra = {}) => Tournament.restore({ id: 't', hostId: 'h', mode: 'team', format: 'singles', size, visibility: 'public', status: 'open', createdAt: 0, seats: [{ id: 'h', name: 'Host', ai: null, ready: false }], ...extra });
const lobby = () => {
  const created = Tournament.create({ id: 't', host: { id: 'h', name: 'Host' }, mode: 'team', size: 4, visibility: 'private', at: 0 });
  created.join({ id: 'p', name: 'Pía' });
  return created;
};
const inSeatOrder = () => 0.99;
const fullOfAis = (size: number, format: 'singles' | 'duo' = 'singles') => {
  const filled = Tournament.create({ id: 't', host: { id: 'h', name: 'Host' }, mode: 'team', format, size, visibility: 'private', at: 0 });
  filled.addAis('h', 'easy', size - 1);
  filled.setReady('h', true);
  return filled;
};
const startNow = (random: () => number = inSeatOrder) => ({ at: 0, firstMatchAt: 0, random });
const refusal = (run: () => void) => {
  try {
    run();
  } catch (error) {
    if (error instanceof DomainError) return [error.kind, error.message];
    throw error;
  }
  return null;
};

test('AIs sit down ready, humans have to press ready, and the room starts only when full', () => {
  const filling = tournament();
  filling.join({ id: 'p', name: 'Pía' });
  filling.addAis('h', 'hard', 2);
  assert.deepEqual(filling.seats.map((s) => [s.id, s.ready]), [['h', false], ['p', false], ['ai:hard#1', true], ['ai:hard#2', true]]);
  assert.throws(() => filling.join({ id: 'x', name: 'X' }), /lleno/);
  filling.setReady('h', true);
  assert.equal(filling.startIfReady(startNow()), false);
  filling.kick('h', 3);
  filling.setReady('p', true);
  assert.equal(filling.startIfReady(startNow()), false);
  assert.throws(() => filling.kick('h', 0), /no se puede quitar/);
  assert.throws(() => filling.join({ id: 'p', name: 'Pía' }), /Ya estás/);
  assert.throws(() => filling.setReady('x', true), /No estás/);
  filling.addAis('h', 'hard', 1);
  assert.equal(filling.seats[3].id, 'ai:hard#2');
  assert.equal(filling.startIfReady(startNow()), true);
  assert.equal(filling.status, 'running');
  assert.equal(filling.startIfReady(startNow()), false);
});

test('several AIs of the same level keep their level but get distinct ids', () => {
  assert.equal(aiLevelOf('ai:veryhard#3'), 'veryhard');
  assert.equal(aiLevelOf('ai:easy'), 'easy');
});

test('the bracket plays round by round and the last winner is the champion', () => {
  const seq = [0.1, 0.7, 0.3, 0.9, 0.5, 0.2, 0.8];
  const drawn = fullOfAis(8);
  drawn.startIfReady({ at: 5, firstMatchAt: 9, random: () => seq.shift()! });
  const order = drawn.bracket![0].flatMap((m) => [m.seatA, m.seatB]);
  assert.deepEqual([...order].sort(), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(order, [3, 5, 7, 2, 6, 1, 4, 0]);
  assert.deepEqual([drawn.startedAt, drawn.drawAt, drawn.nextAt], [5, 5, 9]);
  const bracket = createBracket([0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(bracket.map((r) => r.length), [4, 2, 1]);
  assert.equal(totalMatches(bracket), 7);
  assert.deepEqual([0, 1, 2].map((r) => roundName(8, r)), ['Cuartos de final', 'Semifinal', 'Final']);
  assert.equal(roundName(16, 0), 'Octavos de final');
  const winners = [1, 2, 5, 7, 1, 7, 7];
  let champion = null;
  winners.forEach((w, i) => {
    const at = nextMatch(bracket);
    assert.equal(matchNumber(bracket, at), i + 1);
    champion = recordWinner(bracket, at, w);
  });
  assert.equal(champion, 7);
  assert.equal(nextMatch(bracket), null);
  assert.deepEqual(bracket[1].map((m) => [m.seatA, m.seatB]), [[1, 2], [5, 7]]);
  assert.throws(() => recordWinner(createBracket([0, 1, 2, 3]), { round: 0, index: 0 }, 3), /no jugó/);
});

test('a public tournament search joins one with the same settings and free seats', () => {
  const seats = (...ids: string[]) => ids.map((id) => ({ id, name: id, ai: null, ready: false }));
  const full = tournament(4, { id: 'full', hostId: 'a', seats: seats('s1', 's2', 's3', 's4') });
  const other = tournament(8, { id: 'eight', hostId: 'b', seats: seats('b') });
  const fit = tournament(4, { id: 'fit', hostId: 'c', seats: seats('c') });
  const mine = tournament(4, { id: 'mine', hostId: 'me', seats: seats('me') });
  const found = tournamentMatchFor([full, other, fit, mine], { trainerId: 'me', mode: 'team', size: 4 });
  assert.equal(found.rival?.id, 'fit');
  assert.equal(found.own?.id, 'mine');
  assert.equal(found.seated, null);
});

test('how far each seat got in the bracket, and how many matches are played', () => {
  const fourAis = fullOfAis(4);
  assert.equal(fourAis.reachedBy('h'), null);
  assert.deepEqual(fourAis.progress(), { played: 0, total: 3 });
  fourAis.startIfReady(startNow());
  fourAis.matchFinished({ round: 0, index: 0 }, 'ai:easy#1', { now: 0, nextMatchAt: 0 });
  fourAis.matchFinished({ round: 0, index: 1 }, 'ai:easy#2', { now: 0, nextMatchAt: 0 });
  assert.equal(fourAis.reachedBy('h'), 'Semifinal');
  assert.equal(fourAis.reachedBy('ai:easy#2'), 'Final');
  assert.equal(fourAis.reachedBy('nobody'), null);
  assert.deepEqual(fourAis.progress(), { played: 2, total: 3 });
});

test('a seated trainer still plays until they lose a match, and nobody does once the tournament ends', () => {
  const fourAis = fullOfAis(4);
  assert.deepEqual([fourAis.stillPlaying('h'), fourAis.stillPlaying('nobody')], [true, false]);
  fourAis.startIfReady(startNow());
  assert.equal(fourAis.stillPlaying('h'), true, 'nobody has lost yet');
  fourAis.matchFinished({ round: 0, index: 0 }, 'h', { now: 0, nextMatchAt: 0 });
  assert.deepEqual([fourAis.stillPlaying('h'), fourAis.stillPlaying('ai:easy#1'), fourAis.stillPlaying('ai:easy#2')], [true, false, true]);
  fourAis.matchFinished({ round: 0, index: 1 }, 'ai:easy#2', { now: 0, nextMatchAt: 0 });
  fourAis.matchFinished({ round: 1, index: 0 }, 'h', { now: 0, nextMatchAt: 0 });
  assert.deepEqual([fourAis.status, fourAis.stillPlaying('h')], ['finished', false]);
  const lostByTheHost = fullOfAis(4);
  lostByTheHost.startIfReady(startNow());
  lostByTheHost.matchFinished({ round: 0, index: 0 }, 'ai:easy#1', { now: 0, nextMatchAt: 0 });
  assert.deepEqual([lostByTheHost.stillPlaying('h'), lostByTheHost.stillPlaying('ai:easy#1')], [false, true]);
});

test('a match waits for its players and for everyone following the tournament to reach the room', async () => {
  const { pendingArrivals } = await import('./tournament.js');
  assert.deepEqual(pendingArrivals({ players: ['ana'], followers: ['ana', 'beto', 'caro'], present: ['beto'] }), ['ana', 'caro']);
  assert.deepEqual(pendingArrivals({ players: ['ana'], followers: [], present: ['ana'] }), []);
  assert.deepEqual(pendingArrivals({ players: [], followers: ['beto'], present: [] }), ['beto']);
});

test('an AI-only battle waits for viewers still playing the previous turn', async () => {
  const { viewersBehind } = await import('./tournament.js');
  assert.equal(viewersBehind([3, 2], 3), true);
  assert.equal(viewersBehind([3, undefined], 3), true);
  assert.equal(viewersBehind([3, 4], 3), false);
  assert.equal(viewersBehind([], 3), false);
});

test('the match being played is named by its place in the bracket and its room, without the seats', () => {
  const started = fullOfAis(4);
  started.startIfReady(startNow());
  const next = started.startNextMatch('room1')!;
  assert.equal(next.teamA[0].id, 'h');
  assert.deepEqual(started.current, { round: 0, index: 0, challengeId: 'room1' });
  assert.equal(started.bracket![0][0].challengeId, 'room1');
  assert.equal(started.nextAt, null);
});

test('no match starts while the tournament is not running or once every match has a winner', () => {
  const lobbyOnly = fullOfAis(4);
  assert.equal(lobbyOnly.startNextMatch('room1'), null);
  assert.equal(lobbyOnly.current, undefined);
  const abandoned = fullOfAis(4);
  abandoned.startIfReady(startNow());
  abandoned.startNextMatch('room1');
  abandoned.recoverAfterRestart();
  assert.equal(abandoned.startNextMatch('room2'), null);
  assert.deepEqual(abandoned.current, { round: 0, index: 0, challengeId: 'room1' });
  assert.equal(abandoned.bracket![0][1].challengeId, null);
  const decided = fullOfAis(4);
  decided.startIfReady(startNow());
  decided.startNextMatch('room1');
  recordWinner(decided.bracket!, { round: 0, index: 0 }, 0);
  recordWinner(decided.bracket!, { round: 0, index: 1 }, 2);
  recordWinner(decided.bracket!, { round: 1, index: 0 }, 0);
  assert.equal(decided.status, 'running');
  assert.equal(decided.startNextMatch('room2'), null);
  assert.deepEqual(decided.current, { round: 0, index: 0, challengeId: 'room1' });
});

test('only the host skips the match being played, and only when both seats are AIs', () => {
  const ais = fullOfAis(4);
  assert.deepEqual(refusal(() => ais.skippableMatch('h')), ['conflict', 'No hay ninguna pelea en curso.']);
  ais.startIfReady(startNow());
  ais.startNextMatch('room1');
  assert.deepEqual(refusal(() => ais.skippableMatch('h')), ['conflict', 'Solo se pueden simular las peleas entre IAs.']);
  ais.matchFinished({ round: 0, index: 0 }, 'h', { now: 0, nextMatchAt: 0 });
  ais.startNextMatch('room2');
  assert.deepEqual(refusal(() => ais.skippableMatch('ai:easy#2')), ['forbidden', 'Solo el dueño puede simular peleas.']);
  assert.equal(ais.skippableMatch('h'), 'room2');
});

test('only a running tournament is cut by a restart', () => {
  const waiting = lobby();
  const cancelled = lobby();
  cancelled.close('h');
  const finished = tournament(4, { status: 'finished' });
  const restarted = [waiting, cancelled, finished].map((tournament) => [tournament.recoverAfterRestart(), tournament.status]);
  assert.deepEqual(restarted, [[false, 'open'], [false, 'cancelled'], [false, 'finished']]);
  const running = fullOfAis(4);
  running.startIfReady(startNow());
  assert.equal(running.recoverAfterRestart(), true);
  assert.equal(running.status, 'abandoned');
  assert.equal(running.recoverAfterRestart(), false);
});

test('a cancelled lobby never starts, even with every seat full and ready', () => {
  const cancelled = lobby();
  cancelled.addAis('h', 'easy', 2);
  cancelled.setReady('h', true);
  cancelled.setReady('p', true);
  cancelled.close('h');
  assert.equal(cancelled.startIfReady(startNow()), false);
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancelled.bracket, undefined);
});

test('only the host closes the tournament, kicks a seat or adds AIs', () => {
  const open = lobby();
  assert.deepEqual(refusal(() => open.close('p')), ['forbidden', 'Solo el dueño puede cerrar el torneo.']);
  assert.deepEqual(refusal(() => open.kick('p', 1)), ['forbidden', 'Solo el dueño puede quitar jugadores.']);
  assert.deepEqual(refusal(() => open.addAis('p', 'easy', 1)), ['forbidden', 'Solo el dueño puede agregar IAs.']);
  assert.equal(open.seats.length, 2);
  assert.equal(open.status, 'open');
  open.kick('h', 1);
  open.addAis('h', 'easy', 1);
  assert.deepEqual(open.seats.map((seat) => seat.id), ['h', 'ai:easy#1']);
  open.close('h');
  assert.equal(open.status, 'cancelled');
});

test('seats change only while the lobby is open', () => {
  const closed = lobby();
  closed.close('h');
  const lobbyActions = (target: Tournament) => [
    refusal(() => target.leave('p')),
    refusal(() => target.setReady('p', true)),
    refusal(() => target.kick('h', 1)),
    refusal(() => target.addAis('h', 'easy', 1)),
    refusal(() => target.close('h')),
  ];
  assert.deepEqual(lobbyActions(closed), Array(5).fill(['conflict', 'Este torneo se cerró.']));
  const running = lobby();
  running.addAis('h', 'easy', 2);
  running.setReady('h', true);
  running.setReady('p', true);
  running.startIfReady(startNow());
  assert.deepEqual(lobbyActions(running), Array(5).fill(['conflict', 'El torneo ya partió.']));
  assert.equal(running.seats.length, 4);
});

test('someone who is not the host hears that first, even after the tournament started or closed', () => {
  const running = lobby();
  running.addAis('h', 'easy', 2);
  running.setReady('h', true);
  running.setReady('p', true);
  running.startIfReady(startNow());
  assert.equal(refusal(() => running.close('p'))?.[0], 'forbidden');
  assert.equal(refusal(() => running.kick('p', 1))?.[0], 'forbidden');
  assert.equal(refusal(() => running.addAis('p', 'easy', 1))?.[0], 'forbidden');
  const closed = lobby();
  closed.close('h');
  assert.deepEqual([refusal(() => closed.close('p')), refusal(() => closed.kick('p', 1)), refusal(() => closed.addAis('p', 'easy', 1))].map((refused) => refused?.[0]), ['forbidden', 'forbidden', 'forbidden']);
});

test('restore keeps every field of the state, the optional ones included', () => {
  const state: TournamentState = {
    id: 't',
    hostId: 'h',
    mode: 'team',
    format: 'duo',
    size: 4,
    visibility: 'public',
    status: 'finished',
    createdAt: 0,
    seats: [],
    startedAt: 1,
    bracket: [],
    drawAt: 2,
    nextAt: null,
    current: null,
    champion: 0,
    finishedAt: 4,
  };
  assert.deepEqual(Tournament.restore(state).state, state);
  assert.deepEqual(JSON.parse(JSON.stringify(Tournament.restore(state))), state);
});

test('a round with no name of its own is numbered', () => {
  assert.equal(roundName(32, 0), 'Ronda 1');
  assert.equal(roundName(64, 1), 'Ronda 2');
  assert.equal(roundName(32, 1), 'Octavos de final');
});

test('a match label names its round and the next one, its number and the total', () => {
  const fourAis = fullOfAis(4);
  assert.equal(fourAis.label({ round: 0, index: 0 }), null, 'no bracket before it starts');
  fourAis.startIfReady(startNow());
  assert.deepEqual(fourAis.label({ round: 0, index: 1 }), { id: 't', size: 4, round: 'Semifinal', next: 'Final', final: false, number: 2, total: 3 });
  assert.deepEqual(fourAis.label({ round: 1, index: 0 }), { id: 't', size: 4, round: 'Final', next: null, final: true, number: 3, total: 3 });
});

test('only a running tournament records results, and a coin flip needs both seats of the match', () => {
  const fourAis = fullOfAis(4);
  assert.deepEqual(refusal(() => fourAis.matchFinished({ round: 0, index: 0 }, 'h', { now: 0, nextMatchAt: 0 })), ['conflict', 'El torneo no está en curso.']);
  fourAis.startIfReady(startNow());
  assert.deepEqual(refusal(() => fourAis.matchFinished({ round: 1, index: 0 }, null, { now: 0, nextMatchAt: 0 })), ['conflict', 'Esa pelea todavía no tiene a sus dos asientos.']);
});

test('a player who arrives late or to a closed tournament is told which one it is', () => {
  const late = (status: TournamentState['status']) => refusal(() => tournament(4, { status }).join({ id: 'p', name: 'Pía' }));
  assert.deepEqual(late('running'), ['conflict', 'Llegaste tarde: este torneo ya partió.']);
  assert.deepEqual(late('finished'), ['conflict', 'Llegaste tarde: este torneo ya partió.']);
  assert.deepEqual(late('cancelled'), ['conflict', 'Este torneo se cerró.']);
  assert.deepEqual(late('abandoned'), ['conflict', 'Este torneo se cerró.']);
});

test('a player who leaves the lobby gives the seat back', () => {
  const left = lobby();
  assert.equal(left.leave('p'), true);
  assert.deepEqual(left.seats.map((seat) => seat.id), ['h']);
  left.join({ id: 'p', name: 'Pía' });
  assert.equal(left.seatOf('p'), 1);
});

test('a full tournament takes no more AIs', () => {
  const full = fullOfAis(4);
  assert.deepEqual(refusal(() => full.addAis('h', 'easy', 1)), ['conflict', 'El torneo ya está lleno.']);
  assert.equal(full.seats.length, 4);
});

test('every AI of a tournament gets a name of its own while the names last', () => {
  const names = fullOfAis(AI_NAMES.length + 1).seats.filter((seat) => seat.ai).map((seat) => seat.aiBase);
  assert.equal(new Set(names).size, AI_NAMES.length);
});

test('a tournament search only offers tournaments of the same mode, and tells a seated player where they sit', () => {
  const seats = (...ids: string[]) => ids.map((id) => ({ id, name: id, ai: null, ready: false }));
  const randomMode = tournament(4, { id: 'random', hostId: 'r', mode: 'random', seats: seats('r') });
  const joined = tournament(4, { id: 'joined', hostId: 'd', seats: seats('d', 'me') });
  const fit = tournament(4, { id: 'fit', hostId: 'c', seats: seats('c') });
  const found = tournamentMatchFor([randomMode, joined, fit], { trainerId: 'me', mode: 'team', size: 4 });
  assert.deepEqual([found.own, found.rival?.id, found.seated?.id], [null, 'fit', 'joined']);
});

test('the next match is the first one with both players and no winner', () => {
  const open = (seatA: number | null, seatB: number | null) => ({ seatA, seatB, winner: null, challengeId: null });
  assert.deepEqual(nextMatch([[open(null, 1), open(2, 3)]]), { round: 0, index: 1, seatA: 2, seatB: 3 });
  assert.deepEqual(nextMatch([[open(0, null), open(2, 3)]]), { round: 0, index: 1, seatA: 2, seatB: 3 });
  assert.equal(nextMatch([[open(0, null)]]), null);
});

test('a match without a known winner is decided by a coin flip between its two seats, and a known winner needs none', () => {
  const flipped = (roll: number) => {
    const started = fullOfAis(4);
    started.startIfReady(startNow());
    started.matchFinished({ round: 0, index: 0 }, null, { now: 0, nextMatchAt: 0, random: () => roll });
    return started.bracket![0][0];
  };
  assert.deepEqual([flipped(0.49).winner, flipped(0.49).coinFlip], [0, true]);
  assert.deepEqual([flipped(0.5).winner, flipped(0.5).coinFlip], [1, true]);
  const known = fullOfAis(4);
  known.startIfReady(startNow());
  known.matchFinished({ round: 0, index: 0 }, 'ai:easy#1', { now: 0, nextMatchAt: 0, random: () => 0 });
  assert.deepEqual([known.bracket![0][0].winner, known.bracket![0][0].coinFlip], [1, undefined]);
});

test('a final with only one finalist cannot be decided by a coin flip', () => {
  const halfway = fullOfAis(4);
  halfway.startIfReady(startNow());
  halfway.matchFinished({ round: 0, index: 0 }, 'h', { now: 0, nextMatchAt: 0 });
  assert.deepEqual(refusal(() => halfway.matchFinished({ round: 1, index: 0 }, null, { now: 0, nextMatchAt: 0 })), ['conflict', 'Esa pelea todavía no tiene a sus dos asientos.']);
  const otherHalf = fullOfAis(4);
  otherHalf.startIfReady(startNow());
  otherHalf.matchFinished({ round: 0, index: 1 }, 'ai:easy#3', { now: 0, nextMatchAt: 0 });
  assert.deepEqual(refusal(() => otherHalf.matchFinished({ round: 1, index: 0 }, null, { now: 0, nextMatchAt: 0 })), ['conflict', 'Esa pelea todavía no tiene a sus dos asientos.']);
});

test('a 2 vs 2 tournament draws the pairs at the start and plays the bracket between pairs', () => {
  const duo = fullOfAis(8, 'duo');
  assert.equal(duo.startIfReady(startNow()), true);
  assert.deepEqual(duo.bracket!.map((round) => round.map((match) => [match.seatA, match.seatB])), [[[0, 2], [4, 6]], [[null, null]]]);
  assert.deepEqual(duo.progress(), { played: 0, total: 3 });
  assert.equal(duo.label({ round: 0, index: 0 })?.round, 'Semifinal');
  const first = duo.startNextMatch('room1')!;
  assert.deepEqual([first.teamA, first.teamB].map((team) => team.map((seat) => seat.id)), [['h', 'ai:easy#1'], ['ai:easy#2', 'ai:easy#3']]);
  duo.matchFinished({ round: 0, index: 0 }, 'ai:easy#1', { now: 0, nextMatchAt: 0 });
  assert.equal(duo.bracket![0][0].winner, 0, 'the partner of the captain wins for the pair');
  assert.equal(duo.reachedBy('h'), 'Final');
});

test('the pairs of a 2 vs 2 tournament are drawn, so friends may land on opposite sides', () => {
  const duo = fullOfAis(4, 'duo');
  duo.startIfReady(startNow(() => 0));
  assert.deepEqual(new Set(duo.seats.map((seat) => seat.id)), new Set(['h', 'ai:easy#1', 'ai:easy#2', 'ai:easy#3']));
  assert.notDeepEqual(duo.seats.map((seat) => seat.id), ['h', 'ai:easy#1', 'ai:easy#2', 'ai:easy#3']);
  assert.deepEqual(duo.bracket!.map((round) => round.map((match) => [match.seatA, match.seatB])), [[[0, 2]]]);
});

test('the host skips a 2 vs 2 match only when all four seats are AIs', () => {
  const duo = fullOfAis(8, 'duo');
  duo.startIfReady(startNow());
  duo.startNextMatch('room1');
  assert.deepEqual(refusal(() => duo.skippableMatch('h')), ['conflict', 'Solo se pueden simular las peleas entre IAs.']);
  duo.matchFinished({ round: 0, index: 0 }, 'h', { now: 0, nextMatchAt: 0 });
  duo.startNextMatch('room2');
  assert.equal(duo.skippableMatch('h'), 'room2');
});
