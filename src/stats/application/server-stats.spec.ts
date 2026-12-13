import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOWNLOADED_CONTRIBUTORS } from '../../trainers/domain/contributors.js';
import { serverStats, rankingOf, leaderboardOf, playersOf, tournamentStats } from './server-stats.js';

const trainer = (id, name, wins, losses, roster, totalTokens = 0) => ({ id, name, wins, losses, roster, totalTokens });
const fighter = (speciesName, sprite) => ({ speciesName, sprite, types: ['normal'] });
const battle = (id, hostId, guestId, winnerSide, extra = {}) => ({
  id, hostId, hostName: hostId, hostTeam: [], guestId, guestName: guestId, guestTeam: [], lineup: { format: 'singles' }, status: 'finished', mode: 'team', turns: 10, createdAt: 1, finishedAt: Number(id.slice(1)),
  winnerId: winnerSide === 0 ? hostId : winnerSide === 1 ? guestId : undefined,
  final: { winner: winnerSide, sides: [{ team: [fighter('Pikachu', '25'), fighter('Eevee', '133')] }, { team: [fighter('Pikachu', '25')] }] },
  ...extra,
});

test('the ranking orders by the Elo replayed from duels between players, not by wins', () => {
  const trainers = [trainer('a', 'Ana', 2, 0, []), trainer('b', 'Beto', 3, 2, [{ shiny: true }, {}]), trainer('c', 'Caro', 0, 3, []), trainer('z', 'Zoe', 0, 0, [])];
  const challenges: any[] = [
    battle('x1', 'b', 'c', 0),
    battle('x2', 'b', 'c', 0),
    battle('x3', 'b', 'c', 0),
    battle('x4', 'a', 'b', 0),
    battle('x5', 'a', 'b', 0),
    battle('x6', 'z', 'a', 0, { ai: 'hard' }),
    battle('x7', 'z', 'a', 0, { tournamentId: 't1' }),
    { ...battle('x8', 'z', 'c', 0), status: 'abandoned' },
  ];
  const ranking = rankingOf(trainers, challenges);
  assert.deepEqual(ranking.map((row) => [row.name, row.elo, row.wins]), [['Ana', 1034, 2], ['Beto', 1009, 3], ['Caro', 956, 0]]);
  assert.equal(ranking[1].winRate, 0.6);
  assert.equal(ranking[1].shinies, 1);
});

test('a doubles or duo match between players never moves the Elo', () => {
  const trainers = [trainer('a', 'Ana', 1, 0, []), trainer('b', 'Beto', 0, 1, []), trainer('c', 'Caro', 0, 0, [])];
  const singles = [battle('x1', 'a', 'b', 0)];
  const duo = { format: 'duo', hostPartner: { id: 'c', name: 'Caro', team: [] }, guestPartner: null };
  const others = [battle('x2', 'b', 'a', 0, { lineup: { format: 'doubles' } }), battle('x3', 'b', 'a', 0, { lineup: duo }), battle('x4', 'c', 'a', 0, { lineup: { format: 'doubles' } })];
  const rated = (challenges: any[]) => rankingOf(trainers, challenges).map((row) => [row.name, row.elo]);
  assert.deepEqual(rated([...singles, ...others]), rated(singles));
  assert.deepEqual(rated(others), []);
  assert.equal(serverStats({ trainers: {}, challenges: Object.fromEntries([...singles, ...others].map((challenge) => [challenge.id, challenge])) } as any).totals.battles, 1);
});

test('a draw rates both players, and who never fought a duel has no place', () => {
  const ranking = rankingOf([trainer('a', 'Ana', 0, 0, []), trainer('b', 'Beto', 0, 0, []), trainer('z', 'Zoe', 0, 0, [])], [battle('x1', 'a', 'b', null) as any]);
  assert.deepEqual(ranking.map((row) => [row.name, row.elo, row.winRate]), [['Ana', 1000, null], ['Beto', 1000, null]]);
});

test('the leaderboard lists every trainer with its Elo, the unrated ones last', () => {
  const summary = (id, name, wins, losses) => ({ ...trainer(id, name, wins, losses, [{}]), look: 'lass', equipped: { frame: 'gold' }, shinies: 0 });
  const rows = leaderboardOf([summary('z', 'Zoe', 0, 0), summary('a', 'Ana', 1, 0), summary('b', 'Beto', 0, 1)], [battle('x1', 'a', 'b', 0) as any]);
  assert.deepEqual(rows.map((row) => [row.name, row.elo]), [['Ana', 1016], ['Beto', 984], ['Zoe', null]]);
  assert.deepEqual(rows[0], { id: 'a', name: 'Ana', contributor: false, avatar: 'lass', frame: 'gold', elo: 1016, wins: 1, losses: 0, rosterSize: 1, shinies: 0, totalTokens: 0 });
});

const [contributor] = DOWNLOADED_CONTRIBUTORS;

test('the ranking and the leaderboard mark who contributed code to the game', { skip: !contributor ? 'corre npm run contributors para bajar la lista' : false }, () => {
  const ana = { ...trainer('a', 'Ana', 1, 0, [{}]), github: contributor };
  const beto = { ...trainer('b', 'Beto', 0, 1, [{}]), github: { id: 1, login: 'beto' } };
  const duels = [battle('x1', 'a', 'b', 0) as any];
  assert.deepEqual(rankingOf([ana, beto], duels).map((row) => [row.name, row.contributor]), [['Ana', true], ['Beto', false]]);
  const summary = (row) => ({ ...row, look: 'lass', shinies: 0 });
  assert.deepEqual(leaderboardOf([summary(ana), summary(beto)], duels).map((row) => [row.name, row.contributor]), [['Ana', true], ['Beto', false]]);
});

test('accounts that imported the same save count as one player', () => {
  const groups = playersOf([trainer('a', 'Ana', 0, 0, [{ id: 'p1' }, { id: 'p2' }]), trainer('b', 'Beto', 0, 0, [{ id: 'p3' }]), trainer('c', 'Ana 2', 0, 0, [{ id: 'p2' }, { id: 'p9' }])]);
  assert.deepEqual(groups.map((g) => g.map((t) => t.id)), [['a', 'c'], ['b']]);
});

test('totals count each save once and activity by last visit', () => {
  const now = 10 * 24 * 60 * 60_000;
  const save = [{ id: 'p1', finalID: 25, shiny: true }, { id: 'p2', finalID: 133 }];
  const db: any = {
    trainers: {
      a: { ...trainer('a', 'Ana', 0, 0, save, 900), lastSeen: now - 60_000 },
      b: { ...trainer('b', 'Ana otra vez', 0, 0, [...save, { id: 'p3', finalID: 1 }], 1000), lastSeen: now - 2 * 60 * 60_000 },
      c: { ...trainer('c', 'Caro', 0, 0, [{ id: 'q1', finalID: 25 }], 50), lastSeen: now - 3 * 24 * 60 * 60_000 },
    },
    challenges: {},
  };
  const { totals } = serverStats(db, now);
  assert.equal(totals.trainers, 2);
  assert.equal(totals.accounts, 3);
  assert.equal(totals.pokemon, 4);
  assert.equal(totals.shinies, 1);
  assert.equal(totals.species, 3);
  assert.equal(totals.tokens, 1050);
  assert.equal(totals.activeNow, 1);
  assert.equal(totals.activeToday, 1);
});

test('server stats count only battles between players and the Pokémon they used', () => {
  const db: any = {
    trainers: { a: trainer('a', 'Ana', 1, 1, [{ finalID: 25 }, { finalID: 133, shiny: true }], 100), b: trainer('b', 'Beto', 1, 1, [{ finalID: 25 }], 50) },
    challenges: {
      x1: battle('x1', 'a', 'b', 0),
      x2: battle('x2', 'b', 'a', 1, { mode: 'random', turns: 20 }),
      x3: battle('x3', 'a', 'ai:hard', 0, { ai: 'hard', guestName: 'IA Difícil' }),
      x4: { id: 'x4', hostId: 'a', lineup: { format: 'singles' }, status: 'open', createdAt: 5 },
    },
  };
  db.challenges.x5 = battle('x5', 'a', 'b', null, { turns: 101 });
  const s = serverStats(db);
  assert.deepEqual(s.totals, { trainers: 2, accounts: 2, pokemon: 3, species: 2, shinies: 1, tokens: 150, battles: 3, randomBattles: 1, draws: 1, avgTurns: 43.3, aiBattles: 1, aiWins: 1, activeNow: 0, activeToday: 0 });
  assert.deepEqual(s.recent.map((c) => [c.id, c.winner]), [['x5', null], ['x2', 'guest'], ['x1', 'host']]);
  assert.equal(s.recent[1].host, 'Beto');
  assert.deepEqual(s.topMons.map((m) => [m.name, m.uses, m.wins]), [['Pikachu', 6, 2], ['Eevee', 3, 1]]);
});

test('tournaments count apart from 1v1 and only when at least two people played', () => {
  const seats = (humans) => [...humans.map((id) => ({ id, name: id.toUpperCase() })), ...Array.from({ length: 4 - humans.length }, (_, i) => ({ id: `ai:easy#${i + 1}`, name: `bot ${i}`, ai: 'easy' }))];
  const bracket = (w1, w2, champ) => [[{ seatA: 0, seatB: 1, winner: w1 }, { seatA: 2, seatB: 3, winner: w2 }], [{ seatA: w1, seatB: w2, winner: champ }]];
  const db: any = {
    trainers: { a: trainer('a', 'Ana', 0, 0, []), b: trainer('b', 'Beto', 0, 0, []) },
    challenges: {
      m1: { ...battle('m1', 'a', 'b', 0), tournamentId: 't1' },
    },
    tournaments: {
      t1: { id: 't1', size: 4, format: 'singles', mode: 'team', status: 'finished', createdAt: 1, finishedAt: 5, seats: seats(['a', 'b']), bracket: bracket(0, 2, 0), champion: 0 },
      t2: { id: 't2', size: 4, format: 'singles', mode: 'random', status: 'finished', createdAt: 2, finishedAt: 6, seats: seats(['a']), bracket: bracket(0, 2, 0), champion: 0 },
      t3: { id: 't3', size: 4, format: 'singles', mode: 'team', status: 'running', createdAt: 3, seats: seats(['a', 'b']), bracket: bracket(null, null, null) },
    },
  };
  const t = tournamentStats(db);
  assert.deepEqual(t.totals, { tournaments: 1, matches: 3, aiTitles: 0 });
  assert.deepEqual(t.ranking.map((r) => [r.name, r.titles, r.finals, r.wins, r.losses]), [['Ana', 1, 1, 2, 0], ['Beto', 0, 0, 0, 1]]);
  assert.deepEqual(t.recent.map((r) => [r.id, r.champion, r.humans]), [['t1', 'Ana', 2]]);
  assert.equal(serverStats(db).totals.battles, 0);
});

test('a 2 vs 2 tournament counts its matches between pairs and names both champions, crediting each partner', () => {
  const seats = ['a', 'b', 'ai:easy#1', 'ai:easy#2'].map((id) => (id.startsWith('ai') ? { id, name: id, ai: 'easy' } : { id, name: id.toUpperCase() }));
  const db: any = {
    trainers: { a: trainer('a', 'Ana', 0, 0, []), b: trainer('b', 'Beto', 0, 0, []) },
    challenges: {},
    tournaments: { t1: { id: 't1', size: 4, format: 'duo', mode: 'team', status: 'finished', createdAt: 1, finishedAt: 5, seats, bracket: [[{ seatA: 0, seatB: 2, winner: 0 }]], champion: 0 } },
  };
  const t = tournamentStats(db);
  assert.deepEqual(t.totals, { tournaments: 1, matches: 1, aiTitles: 0 });
  assert.deepEqual(t.ranking.map((r) => [r.name, r.titles, r.finals, r.wins, r.losses]), [['Ana', 1, 1, 1, 0], ['Beto', 1, 1, 1, 0]]);
  assert.deepEqual(t.recent.map((r) => [r.id, r.champion]), [['t1', 'Ana y Beto']]);
});
