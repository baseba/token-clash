import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { RosterEntry } from '../../catalog/domain/roster-entry.js';
import { DomainError } from '../../shared/domain/errors.js';
import { AI_NAMES, aiName, Challenge, type ChallengeState, type Guest, isHumanDuel, isHumanMatch, isQueueMatch, type Lineup, lineupFor, picksFor, ROOM_MAX_AGE_MS, SINGLES, teamBlocker, turnLimitFor } from './challenge.js';

const ana = { id: 'ana', name: 'Ana' };
const beto = { id: 'beto', name: 'Beto' };
const open = () => Challenge.open({ id: 'c1', host: ana, hostTeam: [], mode: 'team', visibility: 'private', at: 1 });
const seated = () => {
  const challenge = open();
  challenge.join(beto, { guestTeam: [] });
  return challenge;
};
const refusal = (run: () => void) => {
  try {
    run();
  } catch (error) {
    if (error instanceof DomainError) return [error.kind, error.message];
    throw error;
  }
  return null;
};
const kindOf = (run: () => void) => refusal(run)?.[0] ?? null;
const entry: RosterEntry = { id: 'r1', finalID: 1, baseID: 1, rarity: 'common', shiny: false, level: 50, ivs: { hp: 0, atk: 0, def: 0, satk: 0, sdef: 0, spd: 0 } };
const result = { winnerId: 'ana', turns: 3, final: { winner: 0, sides: [] }, at: 2 };

test('a rival joins an open room; nobody joins it twice', () => {
  const challenge = seated();
  assert.equal(challenge.status, 'active');
  assert.equal(challenge.guestId, 'beto');
  assert.equal(kindOf(() => challenge.join({ id: 'caro', name: 'Caro' }, { guestTeam: [] })), 'conflict');
  assert.equal(kindOf(() => open().join(ana, { guestTeam: [] })), 'invalid');
});

test('the host closes a waiting room or a ready check, nobody else and never later', () => {
  const waiting = open();
  assert.equal(kindOf(() => waiting.cancel('beto', { readyCheck: false })), 'forbidden');
  assert.equal(kindOf(() => waiting.cancel(undefined, { readyCheck: false })), 'forbidden');
  waiting.cancel('ana', { readyCheck: false });
  assert.equal(waiting.status, 'cancelled');
  assert.equal(kindOf(() => waiting.cancel('ana', { readyCheck: false })), 'forbidden');

  assert.equal(kindOf(() => seated().cancel('ana', { readyCheck: false })), 'forbidden', 'the countdown already started');
  const checking = seated();
  checking.cancel('ana', { readyCheck: true });
  assert.equal(checking.status, 'cancelled');
});

test('a tournament match is never closed by hand', () => {
  const match = Challenge.tournamentMatch({
    id: 'm1',
    host: { ...ana, team: [], ai: null },
    guest: { ...beto, team: [], ai: null },
    mode: 'team',
    tournamentId: 'T1',
    round: 0,
    match: 0,
    at: 1,
  });
  assert.equal(kindOf(() => match.cancel('ana', { readyCheck: true })), 'forbidden');
});

test('a guest who leaves the ready check reopens the room; a random room forgets the rolled team', () => {
  const challenge = Challenge.open({ id: 'c2', host: ana, hostTeam: [], mode: 'random', visibility: 'public', at: 1 });
  challenge.join(beto, { hostTeam: [{ id: 'x' } as any], guestTeam: [] });
  challenge.reopen();
  assert.deepEqual([challenge.status, challenge.guestId, challenge.hostTeam], ['open', undefined, []]);
  assert.equal(kindOf(() => challenge.reopen()), 'conflict');
});

test('only a battle in course finishes or is cut by a restart', () => {
  assert.equal(kindOf(() => open().finish(result)), 'conflict');
  const waiting = open();
  assert.equal(waiting.recoverAfterRestart(), false);
  assert.equal(waiting.status, 'open');
  const finished = seated();
  finished.finish(result);
  assert.deepEqual([finished.status, finished.winnerId, finished.turns], ['finished', 'ana', 3]);
  assert.equal(finished.recoverAfterRestart(), false);
  assert.equal(finished.status, 'finished');
  const cut = seated();
  assert.equal(cut.recoverAfterRestart(), true);
  assert.equal(cut.status, 'abandoned');
  assert.equal(kindOf(() => cut.finish(result)), 'conflict');
});

test('after a restart an open room keeps one Pokémon per species in its host team', () => {
  const pokemon = (id: string, finalID: number) => ({ id, finalID }) as any;
  const repeated = Challenge.open({ id: 'c3', host: ana, hostTeam: [pokemon('a', 1), pokemon('b', 1), pokemon('c', 2)], mode: 'team', visibility: 'public', at: 1 });
  assert.equal(repeated.recoverAfterRestart(), true);
  assert.deepEqual(repeated.hostTeam.map((entry) => entry.id), ['a', 'c']);
  assert.equal(repeated.recoverAfterRestart(), false);
  const fighting = Challenge.open({ id: 'c4', host: ana, hostTeam: [pokemon('a', 1), pokemon('b', 1)], mode: 'team', visibility: 'public', at: 1 });
  fighting.join(beto, { guestTeam: [] });
  assert.equal(fighting.recoverAfterRestart(), true);
  assert.equal(fighting.status, 'abandoned');
  assert.equal(fighting.hostTeam.length, 2);
});

test('only a 1v1 between people is a human duel', () => {
  assert.equal(isHumanDuel(seated()), true);
  assert.equal(isHumanDuel({ ai: 'hard', lineup: SINGLES }), false);
  assert.equal(isHumanDuel({ ai: null, tournamentId: 'T1', lineup: SINGLES }), false);
});

test('a doubles or duo match between people is a human match but never a ranked duel', () => {
  const duo: Lineup = { format: 'duo', hostPartner: { id: 'caro', name: 'Caro', team: [] }, guestPartner: null };
  for (const lineup of [{ format: 'doubles' } as const, duo]) {
    const match = { ai: null, lineup };
    assert.equal(isHumanMatch(match), true);
    assert.equal(isHumanDuel(match), false);
  }
});

test('every way to create a challenge plays singles', () => {
  const againstAi = Challenge.againstAi({ id: 'c2', host: ana, hostTeam: [], ai: { id: 'ai:hard', level: 'hard' }, aiTeam: [], mode: 'team', lineup: SINGLES, at: 1 });
  const match = Challenge.tournamentMatch({ id: 'm1', host: { ...ana, team: [], ai: null }, guest: { ...beto, team: [], ai: null }, mode: 'team', tournamentId: 'T1', round: 0, match: 0, at: 1 });
  for (const challenge of [open(), seated(), againstAi, match]) assert.deepEqual(challenge.lineup, { format: 'singles' });
});

test('a singles challenge seats the host on side 0 and the guest on side 1, once the guest sits', () => {
  assert.deepEqual(open().seats(), [{ id: 'ana', name: 'Ana', team: [], side: 0 }]);
  assert.deepEqual(seated().seats(), [
    { id: 'ana', name: 'Ana', team: [], side: 0 },
    { id: 'beto', name: 'Beto', team: [], side: 1 },
  ]);
  assert.deepEqual(['ana', 'beto', 'caro', null, undefined].map((id) => seated().sideOf(id)), [0, 1, null, null, null]);
  assert.equal(open().sideOf('beto'), null);
});

test('a duo challenge seats the captains first and each partner on the side of their captain, and partners play it', () => {
  const caro: Guest = { id: 'caro', name: 'Caro', team: [] };
  const dani: Guest = { id: 'dani', name: 'Dani', team: [] };
  const duo = (guestPartner: Guest | null) =>
    Challenge.restore({
      id: 'c1',
      hostId: 'ana',
      hostName: 'Ana',
      hostTeam: [],
      guestId: 'beto',
      guestName: 'Beto',
      guestTeam: [],
      mode: 'team',
      visibility: 'private',
      lineup: { format: 'duo', hostPartner: caro, guestPartner },
      status: 'active',
      createdAt: 1,
    });
  assert.deepEqual(duo(dani).seats().map((seat) => [seat.id, seat.side]), [['ana', 0], ['beto', 1], ['caro', 0], ['dani', 1]]);
  assert.deepEqual(duo(null).seats().map((seat) => [seat.id, seat.side]), [['ana', 0], ['beto', 1], ['caro', 0]]);
  assert.deepEqual(['caro', 'dani'].map((id) => duo(dani).sideOf(id)), [0, 1]);
  assert.equal(duo(null).sideOf('dani'), null);
  assert.equal(duo(dani).isPlayer('caro'), true);
});

test('a finished match is won by every player on the winning side, lost by the rest and won by nobody outside it', () => {
  const caro: Guest = { id: 'caro', name: 'Caro', team: [] };
  const dani: Guest = { id: 'dani', name: 'Dani', team: [] };
  const finishedDuo = (winnerId: string | null) =>
    Challenge.restore({
      id: 'c1',
      hostId: 'ana',
      hostName: 'Ana',
      hostTeam: [],
      guestId: 'beto',
      guestName: 'Beto',
      guestTeam: [],
      mode: 'team',
      visibility: 'private',
      lineup: { format: 'duo', hostPartner: caro, guestPartner: dani },
      status: 'finished',
      winnerId,
      turns: 3,
      final: { winner: 0, sides: [] },
      finishedAt: 2,
      createdAt: 1,
    });
  assert.deepEqual(['ana', 'caro', 'beto', 'dani', 'eva'].map((id) => finishedDuo('ana').wonBy(id)), [true, true, false, false, false]);
  assert.deepEqual(['ana', 'beto', 'eva'].map((id) => finishedDuo(null).wonBy(id)), [false, false, false]);
  assert.equal(seated().wonBy('ana'), null);
});

test('a room that never started its battle closes itself after 20 minutes', () => {
  const waiting = open();
  assert.equal(waiting.expire(ROOM_MAX_AGE_MS, { readyCheck: false }), false);
  assert.equal(waiting.expire(1 + ROOM_MAX_AGE_MS, { readyCheck: false }), true);
  assert.equal(waiting.status, 'expired');
  assert.equal(kindOf(() => waiting.join(beto, { guestTeam: [] })), 'gone');
  const checking = seated();
  assert.equal(checking.expire(1 + ROOM_MAX_AGE_MS, { readyCheck: true }), true);
});

test('a room already fighting, finished or of a tournament never expires', () => {
  const fighting = seated();
  assert.equal(fighting.expire(10 * ROOM_MAX_AGE_MS, { readyCheck: false }), false);
  assert.equal(fighting.status, 'active');
  const done = seated();
  done.finish(result);
  assert.equal(done.expire(10 * ROOM_MAX_AGE_MS, { readyCheck: false }), false);
});

test('a battle against the AI names its AI unless it already has a name', () => {
  const againstAi = (name?: string) =>
    Challenge.againstAi({ id: 'c2', host: ana, hostTeam: [], ai: { id: 'ai:hard', level: 'hard', ...(name ? { name } : {}) }, aiTeam: [], mode: 'team', lineup: SINGLES, at: 1 });
  assert.match(againstAi().guestName!, / ai - difícil$/);
  assert.equal(againstAi('Líder Brock').guestName, 'Líder Brock');
  assert.equal(againstAi().ai, 'hard');
});

test('AI names come from the list, carry the difficulty and never repeat a name already taken', () => {
  const taken = [];
  for (let i = 0; i < AI_NAMES.length; i++) {
    const { base, name } = aiName('veryhard', taken);
    assert.ok(AI_NAMES.includes(base));
    assert.ok(!taken.includes(base));
    assert.equal(name, `${base} - muy difícil`);
    taken.push(base);
  }
  assert.equal(new Set(taken).size, AI_NAMES.length);
  assert.equal(aiName('easy', [], () => 0).name, 'crubio ai - fácil');
});

test('restore keeps every field of the state, the optional ones included', () => {
  const state: ChallengeState = {
    id: 'c1',
    hostId: 'ana',
    hostName: 'Ana',
    hostTeam: [],
    status: 'finished',
    createdAt: 1,
    mode: 'team',
    visibility: 'public',
    lineup: { format: 'duo', hostPartner: { id: 'caro', name: 'Caro', team: [] }, guestPartner: { id: 'dani', name: 'Dani', team: [] } },
    ai: 'hard',
    aiOnly: true,
    guestId: 'beto',
    guestName: 'Beto',
    guestTeam: [],
    tournamentId: 't1',
    round: 2,
    match: 3,
    winnerId: 'ana',
    turns: 4,
    final: { winner: 0, sides: [] },
    finishedAt: 5,
    staging: { scene: 'gym', music: 'gym', guestAvatar: 'beto', returnTo: '/' },
  };
  assert.deepEqual(Challenge.restore(state).state, state);
  assert.deepEqual(JSON.parse(JSON.stringify(Challenge.restore(state))), state);
});

test('only a tournament match knows its place in the bracket', () => {
  assert.equal(seated().bracketSpot, null);
  const match = Challenge.tournamentMatch({ id: 'm2', host: { ...ana, team: [], ai: null }, guest: { ...beto, team: [], ai: null }, mode: 'team', tournamentId: 'T1', round: 1, match: 0, at: 1 });
  assert.deepEqual(match.bracketSpot, { tournamentId: 'T1', round: 1, index: 0 });
});

test('doubles open against the AI and in the queue, never in a room', () => {
  assert.deepEqual(lineupFor('singles', { opponent: 'room' }), SINGLES);
  assert.deepEqual(lineupFor('doubles', { opponent: 'ai' }), { format: 'doubles' });
  assert.deepEqual(lineupFor('doubles', { opponent: 'queue' }), { format: 'doubles' });
  assert.equal(kindOf(() => lineupFor('doubles', { opponent: 'room' })), 'invalid');
});

test('a 2 vs 2 lineup comes only from a full room: four seats, never a room or the AI shortcut', () => {
  const caro: Guest = { id: 'caro', name: 'Caro', team: [entry, entry] };
  const dani: Guest = { id: 'dani', name: 'Dani', team: [entry, entry] };
  assert.deepEqual(lineupFor('duo', { opponent: 'queue', partners: { host: caro, guest: dani } }), { format: 'duo', hostPartner: caro, guestPartner: dani });
  assert.equal(kindOf(() => lineupFor('duo', { opponent: 'ai', partners: { host: caro, guest: dani } })), 'invalid');
  assert.equal(kindOf(() => lineupFor('duo', { opponent: 'queue', partners: { host: caro, guest: null } })), 'invalid');
  assert.equal(kindOf(() => lineupFor('duo', { opponent: 'room', partners: { host: caro, guest: dani } })), 'invalid');
});

test('a 2 vs 2 player picks three, and a seat alone on its side in an old duo battle picks four', () => {
  assert.deepEqual([picksFor('singles', { partnered: false }), picksFor('doubles', { partnered: false })], [3, 4]);
  assert.deepEqual([picksFor('duo', { partnered: true }), picksFor('duo', { partnered: false })], [3, 4]);
});

test('every partner in a duo match needs two Pokémon too', () => {
  const short: Guest = { id: 'caro', name: 'Caro', team: [entry] };
  const full: Guest = { id: 'dani', name: 'Dani', team: [entry, entry] };
  const queued = (hostPartner: Guest, guestPartner: Guest) => Challenge.queued({ id: 'q2', home: { ...ana, team: [entry, entry] }, away: { ...beto, team: [entry, entry] }, lineup: { format: 'duo', hostPartner, guestPartner }, at: 1 });
  assert.equal(kindOf(() => queued(short, full)), 'invalid');
  assert.equal(kindOf(() => queued(full, short)), 'invalid');
  assert.equal(queued(full, { ...full, id: 'eli' }).seats().length, 4);
  assert.equal(kindOf(() => Challenge.againstAi({ id: 'a2', host: ana, hostTeam: [entry, entry], ai: { id: 'ai:easy', level: 'easy' }, aiTeam: [], mode: 'team', lineup: { format: 'duo', hostPartner: short, guestPartner: null }, at: 1 })), 'invalid');
});

test('a queued doubles match seats two humans with their teams, private and out of the ranking', () => {
  const queued = (lineup: Lineup, awayTeam: RosterEntry[] = [entry, entry]) => Challenge.queued({ id: 'q1', home: { ...ana, team: [entry, entry] }, away: { ...beto, team: awayTeam }, lineup, at: 7 });
  const match = queued({ format: 'doubles' });
  assert.deepEqual(
    [match.status, match.mode, match.visibility, match.ai, match.hostId, match.guestId, match.createdAt],
    ['active', 'team', 'private', undefined, 'ana', 'beto', 7],
  );
  assert.deepEqual(match.seats().map((seat) => [seat.id, seat.side, seat.team.length]), [['ana', 0, 2], ['beto', 1, 2]]);
  assert.equal(isQueueMatch(match), true);
  assert.equal(isHumanDuel(match), false);
  assert.equal(isQueueMatch(seated()), false);
  assert.equal(kindOf(() => queued({ format: 'doubles' }, [entry])), 'invalid');
  assert.equal(kindOf(() => queued(SINGLES)), 'invalid');
});

test('a team fits a format when it can fill every slot of its side', () => {
  assert.equal(teamBlocker('singles', []), null);
  assert.equal(teamBlocker('doubles', [entry])?.message, 'Para pelear dobles necesitas al menos 2 Pokémon.');
  assert.equal(teamBlocker('doubles', [entry, entry]), null);
});

test('a doubles battle against the AI needs two Pokémon to fill both slots', () => {
  const doubles = (hostTeam: RosterEntry[]) => Challenge.againstAi({ id: 'd1', host: ana, hostTeam, ai: { id: 'ai:easy', level: 'easy' }, aiTeam: [], mode: 'team', lineup: { format: 'doubles' }, at: 1 });
  assert.throws(() => doubles([entry]), DomainError);
  assert.equal(doubles([entry, entry]).lineup.format, 'doubles');
});

test('a seat that commands both slots of its side gets half again as long to choose', () => {
  assert.equal(turnLimitFor('singles', 60_000), 60_000);
  assert.equal(turnLimitFor('doubles', 60_000), 90_000);
  assert.equal(turnLimitFor('duo', 60_000), 60_000);
  assert.equal(turnLimitFor('doubles', 1_001), 1_502);
  assert.equal(turnLimitFor('doubles', 333), 500);
});

test('a battle against the AI keeps how it is staged, and one without staging has none', () => {
  const staging = { scene: 'cave-2', music: 'tower', guestAvatar: 'brock', returnTo: '/torre', label: 'Torre · Piso 3', aiPicks: [0, 2, 1] };
  const versusAi = (extra = {}) => Challenge.againstAi({ id: 'c2', host: ana, hostTeam: [], ai: { id: 'ai:hard', level: 'hard' }, aiTeam: [], mode: 'team', lineup: SINGLES, at: 1, ...extra });
  assert.deepEqual(versusAi({ staging }).staging, staging);
  assert.ok(!('staging' in versusAi().state));
});

test('an AI name says its difficulty in Spanish, and a level without a translation keeps its key', () => {
  const named = (level: string) => aiName(level, [], () => 0.99).name;
  assert.deepEqual(['easy', 'mid', 'hard', 'veryhard', 'skynet', 'legend'].map(named), ['alvaro ai - fácil', 'alvaro ai - media', 'alvaro ai - difícil', 'alvaro ai - muy difícil', 'alvaro ai - skynet', 'alvaro ai - legend']);
  assert.equal(aiName('easy', [], () => 0.5).base, AI_NAMES[7]);
  assert.equal(aiName('easy', undefined, () => 0).base, AI_NAMES[0]);
});

test('a 2 vs 2 lineup without partners is refused, and every lineup refusal says why', () => {
  assert.deepEqual(refusal(() => lineupFor('duo', { opponent: 'queue' })), ['invalid', 'Faltan jugadores en la sala 2 vs 2.']);
  assert.deepEqual(refusal(() => lineupFor('duo', { opponent: 'ai' })), ['invalid', 'El 2 vs 2 se arma en su sala: invita a tus amigos, busca jugadores o siéntate con IAs.']);
  assert.deepEqual(refusal(() => lineupFor('doubles', { opponent: 'room' })), ['invalid', 'Por ahora los dobles se juegan contra la IA o en la solocola.']);
  const singles = () => Challenge.queued({ id: 'q1', home: { ...ana, team: [entry, entry] }, away: { ...beto, team: [entry, entry] }, lineup: SINGLES, at: 7 });
  assert.deepEqual(refusal(singles), ['invalid', 'La cola es solo de dobles.']);
});

test('a tournament match against an AI is an AI battle, and one between two AIs is played by nobody', () => {
  const match = (hostAi: string | null, guestAi: string | null) =>
    Challenge.tournamentMatch({ id: 'm1', host: { ...ana, team: [], ai: hostAi }, guest: { ...beto, team: [], ai: guestAi }, mode: 'team', tournamentId: 'T1', round: 0, match: 0, at: 1 });
  assert.deepEqual([match('hard', null).ai, match('hard', null).aiOnly], ['hard', false]);
  assert.deepEqual([match(null, 'easy').ai, match(null, 'easy').aiOnly], ['easy', false]);
  assert.deepEqual([match('hard', 'easy').ai, match('hard', 'easy').aiOnly], ['easy', true]);
  assert.deepEqual([match(null, null).ai, match(null, null).aiOnly], [null, false]);
});

test('a challenge that does not know its whole place in the bracket has none', () => {
  const restored = (spot: Partial<ChallengeState>) => Challenge.restore({ ...open().state, ...spot } as ChallengeState).bracketSpot;
  assert.equal(restored({ tournamentId: 'T1', round: 1 }), null);
  assert.equal(restored({ tournamentId: 'T1', match: 0 }), null);
  assert.equal(restored({ round: 1, match: 0 }), null);
  assert.deepEqual(restored({ tournamentId: 'T1', round: 0, match: 0 }), { tournamentId: 'T1', round: 0, index: 0 });
});

test('only someone seated in the battle is one of its players', () => {
  const challenge = seated();
  assert.deepEqual([challenge.isPlayer('ana'), challenge.isPlayer('beto'), challenge.isPlayer('caro'), challenge.isPlayer(null)], [true, true, false, false]);
});

test('an open room lets a rival in, and every room that cannot be joined says why', () => {
  assert.equal(open().joinBlocker('beto'), null);
  const versusAi = Challenge.againstAi({ id: 'c2', host: ana, hostTeam: [], ai: { id: 'ai:hard', level: 'hard' }, aiTeam: [], mode: 'team', lineup: SINGLES, at: 1 });
  assert.deepEqual([versusAi.joinBlocker('beto')?.kind, versusAi.joinBlocker('beto')?.message], ['conflict', 'Esa pelea es contra la IA: no se puede entrar.']);
  const expired = open();
  expired.expire(1 + ROOM_MAX_AGE_MS, { readyCheck: false });
  assert.deepEqual([expired.joinBlocker('beto')?.kind, expired.joinBlocker('beto')?.message], ['gone', 'Esta sala se cerró sola: pasaron 20 minutos sin que empezara la pelea.']);
});

test('a team room that reopens keeps the host team', () => {
  const team = Challenge.open({ id: 'c1', host: ana, hostTeam: [entry], mode: 'team', visibility: 'private', at: 1 });
  team.join(beto, { guestTeam: [] });
  team.reopen();
  assert.deepEqual([team.status, team.hostTeam], ['open', [entry]]);
});

test('a finished battle is neither closed nor expired, even during a ready check', () => {
  const done = seated();
  done.finish(result);
  assert.deepEqual(refusal(() => done.cancel('ana', { readyCheck: true })), ['forbidden', 'No puedes cerrar esta sala.']);
  assert.equal(done.expire(10 * ROOM_MAX_AGE_MS, { readyCheck: true }), false);
  assert.equal(done.status, 'finished');
  assert.deepEqual(refusal(() => open().finish(result)), ['conflict', 'Esta pelea no está en curso.']);
});

test('a restart leaves the host team of a finished battle as it was', () => {
  const twin: RosterEntry = { ...entry, id: 'r2' };
  const done = Challenge.open({ id: 'c1', host: ana, hostTeam: [entry, twin], mode: 'team', visibility: 'private', at: 1 });
  done.join(beto, { guestTeam: [] });
  done.finish(result);
  assert.equal(done.recoverAfterRestart(), false);
  assert.deepEqual(done.hostTeam, [entry, twin]);
});
