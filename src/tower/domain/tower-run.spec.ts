import { test } from 'node:test';
import assert from 'node:assert/strict';
import { speciesIdByName } from '../../catalog/domain/creatures.js';
import { rng, type Random } from '../../shared/domain/random.js';
import type { RosterEntry } from '../../catalog/domain/roster-entry.js';
import { DomainError } from '../../shared/domain/errors.js';
import { PARTY_LIMIT, RECRUIT_LINE, START_LEVEL, TWIST_KEYS, type RoomKind, type TwistKey } from '../../catalog/domain/tower-cast.js';
import { labOffers } from './lab.js';
import { DETOURS, levelCap } from './floors.js';
import { evolutionPath, expForLevel } from './growth.js';
import { FEATHER_EVS, lockedAbilities, offeredAt, REWARDS_PER_REST, type OfferedReward, VITAMIN_EVS, type Reward, type RewardTier } from './rewards.js';
import type { FloorScore } from './score.js';
import { TowerRun, type RewardChoice, type TowerMon } from './tower-run.js';
import { BATTLE_SIZE } from '../../combat/domain/battle.js';

const entry = (name: string, index: number): RosterEntry => {
  const finalID = speciesIdByName(name) as number;
  return { id: `e${index}`, finalID, baseID: finalID, rarity: 'common', shiny: false, level: 50, ivs: { hp: 31, atk: 31, def: 31, satk: 31, sdef: 31, spd: 31 } };
};
const roster = ['Charizard', 'Blastoise', 'Venusaur', 'Golem', 'Gengar', 'Dragonite', 'Lapras', 'Butterfree', 'Pidgeot', 'Snorlax', 'Onix', 'Alakazam', 'Arcanine', 'Raichu'].map(entry);

function climbing(length: number | null = 25, id = 'r1', seed = 1) {
  const run = TowerRun.start({ id, trainerId: 't1', difficulty: 'mid', length, roster, at: 0, random: rng(seed) });
  run.draft(run.offers.slice(0, run.starters).map((offer) => offer.id), 1);
  return run;
}

function win(run: TowerRun) {
  if (run.mustChooseRoom) run.chooseRoom('trainer', { at: 2, roster });
  run.enterBattle(`c${run.floor}`, 2);
  assert.ok(run.battleFinished(`c${run.floor}`, true, { at: 3, roster }));
}

test('a climb starts in the lab and takes exactly the starters offered', () => {
  const run = TowerRun.start({ id: 'r1', trainerId: 't1', difficulty: 'mid', length: 25, roster, at: 0, random: rng(1) });
  assert.equal(run.status, 'drafting');
  assert.throws(() => run.draft([run.offers[0].id], 1), DomainError);
  assert.throws(() => run.draft([run.offers[0].id, run.offers[0].id, run.offers[1].id], 1), DomainError);
  run.draft(run.offers.slice(0, 3).map((offer) => offer.id), 1);
  assert.equal(run.status, 'climbing');
  assert.equal(run.party.length, 3);
  assert.ok(run.party.every((mon) => mon.level === 5 && mon.moves.length && mon.moves.every((move) => mon.known.includes(move))));
});

test('without Pokémon there is no climb', () => {
  assert.throws(() => TowerRun.start({ id: 'r', trainerId: 't', difficulty: 'mid', length: 10, roster: [], at: 0 }), DomainError);
});

test('the battle team fights at the climb level, in its form, with its moves', () => {
  const run = climbing();
  const team = run.battleTeam();
  assert.deepEqual(team.map((mon) => mon.battleLevel), [5, 5, 5]);
  assert.deepEqual(team.map((mon) => mon.finalID), run.party.map((mon) => mon.speciesId));
  assert.deepEqual(team.map((mon) => mon.moveset), run.party.map((mon) => mon.moves));
});

test('a win gives experience, moves up a floor and opens a rest with rewards', () => {
  const run = climbing();
  win(run);
  assert.equal(run.status, 'resting');
  assert.equal(run.floor, 2);
  assert.equal(run.cleared, 1);
  assert.ok(run.rewards.length);
  assert.ok(run.party.every((mon) => mon.exp > expForLevel(5)));
  assert.ok(run.lastResult?.won);
  run.moveOn(4);
  assert.equal(run.status, 'climbing');
});

test('only the battle of this floor counts', () => {
  const run = climbing();
  run.chooseRoom('trainer', { at: 2, roster });
  run.enterBattle('c1', 2);
  assert.equal(run.battleFinished('other', true, { at: 3, roster }), false);
  assert.equal(run.floor, 1);
});

test('a lost battle ends the climb, keeping the floors cleared', () => {
  const run = climbing();
  win(run);
  run.moveOn(4);
  run.chooseRoom('trainer', { at: 5, roster });
  run.enterBattle('c2', 5);
  run.battleFinished('c2', false, { at: 6, roster });
  assert.equal(run.status, 'lost');
  assert.equal(run.cleared, 1);
  assert.equal(run.open, false);
});

test('beating a gym leader also offers Pokémon of your collection to recruit', () => {
  const run = climbing();
  for (let floor = 1; floor < 5; floor++) {
    win(run);
    run.moveOn(4);
  }
  win(run);
  assert.ok(run.offers.length);
  const inParty = new Set(run.party.map((mon) => mon.uid));
  assert.ok(run.offers.every((offer) => !inParty.has(offer.entry.id)));
  run.recruit(run.offers[0].id, null, 5);
  assert.equal(run.party.length, 4);
  assert.throws(() => run.recruit('x', null, 6), DomainError);
});

test('the last floor of a climb with an end clears it', () => {
  const run = climbing(10);
  for (let floor = 1; floor < 10; floor++) {
    win(run);
    if (run.offers.length) run.recruit(run.offers[0].id, run.party[0].uid, 4);
    run.moveOn(4);
  }
  win(run);
  assert.equal(run.status, 'cleared');
  assert.equal(run.cleared, 10);
});

test('a Rare Candy raises levels up to the level cap of the next floor, and can evolve', () => {
  const run = TowerRun.start({ id: 'r1', trainerId: 't1', difficulty: 'mid', length: 25, roster: [entry('Charizard', 1)], at: 0, random: rng(1) });
  run.draft([run.offers[0].id], 1);
  const charmander = run.party[0];
  win(run);
  run.floor = 7;
  charmander.exp = expForLevel(14);
  charmander.level = 14;
  run.rewards = [{ id: 'candy', kind: 'candy', tier: 'common', levels: 3, fits: [charmander.uid], reasons: {} }];
  run.takeReward('candy', { uid: charmander.uid }, { at: 5, roster });
  assert.equal(charmander.level, levelCap(7));
  assert.equal(charmander.speciesId, speciesIdByName('Charmeleon'));
  assert.deepEqual(run.rewards, []);
});

test('a win never takes the party past the level of the next floor', () => {
  const run = climbing();
  for (let floor = 1; floor <= 6; floor++) {
    win(run);
    assert.ok(run.party.every((mon) => mon.level <= levelCap(run.floor)), `${floor}`);
    run.moveOn(4);
  }
});

test('a machine teaches its move, replacing the one you say when the four slots are full', () => {
  const run = climbing();
  win(run);
  const mon = run.party[0];
  mon.moves = mon.known.slice(0, 4);
  while (mon.moves.length < 4) mon.moves.push(`filler-${mon.moves.length}`);
  run.rewards = [{ id: 'tm', kind: 'tm', tier: 'rare', move: 'protect', fits: [mon.uid], reasons: {} }];
  const replaced = mon.moves[1];
  run.takeReward('tm', { uid: mon.uid, replace: replaced }, { at: 5, roster });
  assert.ok(mon.known.includes('protect'));
  assert.ok(mon.moves.includes('protect') && !mon.moves.includes(replaced));
});

test('a move reward joins the list of everyone it fits, and only the one you choose equips it', () => {
  const run = climbing();
  win(run);
  const [chosen, other, left] = run.party;
  assert.ok(left, 'the climb starts with three');
  run.rewards = [{ id: 'tm', kind: 'tm', tier: 'rare', move: 'aeroblast', fits: [chosen.uid, other.uid], reasons: {} }];
  const otherMoves = [...other.moves];
  run.takeReward('tm', { uid: chosen.uid }, { at: 5, roster });
  assert.ok(chosen.known.includes('aeroblast') && other.known.includes('aeroblast'));
  assert.ok(!left.known.includes('aeroblast'));
  assert.deepEqual(other.moves, otherMoves);
});

test('a vitamin goes to the stat you choose, and one already full is refused', () => {
  const run = climbing();
  win(run);
  const mon = run.party[0];
  mon.evs = { ...mon.evs, atk: 252 };
  run.rewards = [{ id: 'v', kind: 'vitamin', tier: 'common', stat: 'spd', fits: [mon.uid], reasons: {} }];
  assert.throws(() => run.takeReward('v', { uid: mon.uid, stat: 'atk' }, { at: 5, roster }), DomainError);
  run.takeReward('v', { uid: mon.uid, stat: 'hp' }, { at: 5, roster });
  assert.equal(mon.evs.hp, VITAMIN_EVS);
  assert.equal(mon.evs.spd, 0);
});

test('a reward only goes to a Pokémon it fits, and a Mint needs a real nature', () => {
  const run = climbing();
  win(run);
  const [first, second] = run.party;
  run.rewards = [{ id: 'mint', kind: 'mint', tier: 'rare', fits: [first.uid], reasons: {} }];
  const offered = JSON.stringify(run);
  assert.throws(() => run.takeReward('mint', { uid: second.uid, nature: 'jolly' }, { at: 5, roster }), DomainError);
  assert.throws(() => run.takeReward('mint', { uid: first.uid, nature: 'grumpy' }, { at: 5, roster }), DomainError);
  assert.equal(JSON.stringify(run), offered, 'a refused Mint leaves the run as it was');
  run.takeReward('mint', { uid: first.uid, nature: 'jolly' }, { at: 5, roster });
  assert.equal(first.nature, 'jolly');
  assert.equal(run.battleTeam()[0].natureChoice, 'jolly');
});

test('an Ability Capsule only unlocks an ability the species has, and a refused one leaves the run as it was', () => {
  const run = climbing();
  win(run);
  const mon = run.party.find((candidate) => lockedAbilities(candidate, false).length) ?? assert.fail('some Pokémon of the party has an ability to unlock');
  const [unlocked] = lockedAbilities(mon, false);
  run.rewards = [{ id: 'capsule', kind: 'capsule', tier: 'rare', fits: [mon.uid], reasons: {} }];
  const offered = JSON.stringify(run);
  for (const ability of ['not-an-ability', null]) assert.throws(() => run.takeReward('capsule', { uid: mon.uid, ability }, { at: 5, roster }), DomainError);
  assert.equal(JSON.stringify(run), offered);
  run.takeReward('capsule', { uid: mon.uid, ability: unlocked }, { at: 5, roster });
  assert.ok(mon.abilities.includes(unlocked) && mon.ability === unlocked);
});

test('between battles you pick moves among the ones it knows and abilities it unlocked', () => {
  const run = climbing();
  const mon = run.party[0];
  run.edit(mon.uid, { moves: [mon.known[0]] }, 2);
  assert.deepEqual(mon.moves, [mon.known[0]]);
  assert.throws(() => run.edit(mon.uid, { moves: ['hyper-beam'] }, 2), DomainError);
  assert.throws(() => run.edit(mon.uid, { ability: 'wonder-guard' }, 2), DomainError);
});

test('an edit with a locked ability is refused whole: the moves it brought stay as they were', () => {
  const run = climbing();
  const mon = run.party[0];
  const moves = [...mon.moves];
  const ability = mon.ability;
  assert.throws(() => run.edit(mon.uid, { moves: [mon.known[0]], ability: 'wonder-guard' }, 2), DomainError);
  assert.deepEqual([mon.moves, mon.ability, run.updatedAt], [moves, ability, 1]);
});

test('you can let a Pokémon go for good, but never the last one', () => {
  const run = climbing();
  run.release(run.party[0].uid, 2);
  run.release(run.party[0].uid, 2);
  assert.equal(run.party.length, 1);
  assert.throws(() => run.release(run.party[0].uid, 2), DomainError);
});

test('an abandoned climb is closed and cannot be abandoned twice', () => {
  const run = climbing();
  run.abandon(2);
  assert.equal(run.status, 'abandoned');
  assert.throws(() => run.abandon(3), DomainError);
});

test('a plain floor offers a choice of ways, and you fight only after choosing one', () => {
  const run = climbing();
  assert.ok(run.rooms().includes('trainer') && run.rooms().length >= 2);
  assert.throws(() => run.enterBattle('c1', 2), DomainError);
  assert.throws(() => run.chooseRoom('deal', { at: 2, roster, releaseUid: null }), DomainError);
  run.chooseRoom('trainer', { at: 2, roster });
  assert.deepEqual(run.rooms(), []);
  assert.equal(run.currentFloor().room, 'trainer');
});

test('a rest stop has no battle: the floor is passed and you take two of its rewards', () => {
  const run = climbing();
  const floor = 1;
  for (let draw = 0; !run.rooms().includes('rest'); draw++) run.rolls = { ...run.rolls, [run.floor]: `draw${draw}` };
  run.chooseRoom('rest', { at: 5, roster });
  assert.equal(run.status, 'resting');
  assert.equal(run.cleared, floor);
  assert.equal(run.picks, 2);
  const first = run.rewards.find((reward) => reward.fits.length);
  if (first) {
    run.takeReward(first.id, { uid: first.fits[0], nature: 'jolly', ability: run.party.find((mon) => mon.uid === first.fits[0])?.abilities[0] ?? null }, { at: 6, roster });
    assert.equal(run.picks, 1);
  }
});

test('a dark deal takes one of your party', () => {
  const run = climbing(null);
  win(run);
  run.moveOn(4);
  win(run);
  run.moveOn(5);
  for (let draw = 0; !run.rooms().includes('deal'); draw++) run.rolls = { ...run.rolls, [run.floor]: `draw${draw}` };
  const given = run.party[0].uid;
  const size = run.party.length;
  run.chooseRoom('deal', { at: 5, roster, releaseUid: given });
  assert.equal(run.party.length, size - 1);
  assert.ok(!run.party.some((mon) => mon.uid === given));
  assert.ok(run.rewards.some((reward) => reward.tier === 'epic'));
});

test('a dark deal refuses a Pokémon you do not have and never takes your last one, leaving the run as it was', () => {
  const run = climbing(null);
  win(run);
  run.moveOn(4);
  win(run);
  run.moveOn(5);
  for (let draw = 0; draw < 500 && !run.rooms().includes('deal'); draw++) run.rolls = { ...run.rolls, [run.floor]: `draw${draw}` };
  assert.ok(run.rooms().includes('deal'), 'some roll of this floor offers the deal');
  assert.ok(run.party.length > 1);
  const withParty = JSON.stringify(run);
  assert.throws(() => run.chooseRoom('deal', { at: 6, roster, releaseUid: 'ghost' }), DomainError);
  assert.equal(JSON.stringify(run), withParty);
  while (run.party.length > 1) run.release(run.party[0].uid, 5);
  const alone = JSON.stringify(run);
  assert.throws(() => run.chooseRoom('deal', { at: 6, roster, releaseUid: run.party[0].uid }), DomainError);
  assert.equal(JSON.stringify(run), alone);
});

test('a full party recruits only by letting one go', () => {
  const run = climbing();
  for (let draw = 0; draw < 500 && !run.rooms().includes('den'); draw++) run.rolls = { ...run.rolls, [run.floor]: `draw${draw}` };
  run.chooseRoom('den', { at: 2, roster });
  const [first] = run.party;
  const copies = ['copy1', 'copy2', 'copy3'].map((uid) => ({ ...structuredClone(first), uid, entry: { ...first.entry, id: uid } }));
  const full = TowerRun.restore({ ...structuredClone({ ...run }), party: [...run.party, ...copies] });
  const offer = full.offers[0];
  assert.equal(full.party.length, PARTY_LIMIT);
  assert.throws(() => full.recruit(offer.id, null, 3), DomainError);
  assert.deepEqual([full.party.length, full.offers.length], [PARTY_LIMIT, run.offers.length]);
  full.recruit(offer.id, 'copy1', 3);
  assert.equal(full.party.length, PARTY_LIMIT);
  assert.ok(!full.party.some((mon) => mon.uid === 'copy1') && full.party.some((mon) => mon.uid === offer.entry.id));
});

test('the rewards of a rest can be changed once', () => {
  const run = climbing();
  win(run);
  const before = run.rewards.map((reward) => reward.id);
  run.reroll(5);
  assert.notDeepEqual(run.rewards.map((reward) => reward.id), before);
  assert.throws(() => run.reroll(6), DomainError);
});

test('a vitamin adds EVs that the battle team carries', () => {
  const run = climbing();
  win(run);
  const mon = run.party[0];
  run.rewards = [{ id: 'v', kind: 'vitamin', tier: 'common', stat: 'spd', fits: [mon.uid], reasons: {} }];
  run.takeReward('v', { uid: mon.uid }, { at: 5, roster });
  assert.equal(mon.evs.spd, VITAMIN_EVS);
  assert.equal(run.battleTeam()[0].evs?.spd, VITAMIN_EVS);
});

test('the IVs your party earns on the climb are yours: rivals only match the ones it brought', () => {
  const plain = roster.map((mon) => ({ ...mon, ivs: { hp: 10, atk: 10, def: 10, satk: 10, sdef: 10, spd: 10 } }));
  const run = TowerRun.start({ id: 'r1', trainerId: 't1', difficulty: 'hard', length: 25, roster: plain, at: 0, random: rng(1) });
  run.draft(run.offers.slice(0, run.starters).map((offer) => offer.id), 1);
  win(run);
  const before = run.foeTeam().map((mon) => mon.ivs);
  const [capped] = run.party;
  run.rewards = [{ id: 'cap', kind: 'goldCap', tier: 'epic', fits: [capped.uid], reasons: {} }];
  run.takeReward('cap', { uid: capped.uid }, { at: 5, roster: plain });
  assert.deepEqual([capped.entry.ivs.spd, capped.broughtIvs.spd], [31, 10]);
  assert.deepEqual(run.foeTeam().map((mon) => mon.ivs), before);
});

test('an evolution stone evolves now a Pokémon whose evolution has no level, and levels never undo it', () => {
  const run = TowerRun.start({ id: 'r1', trainerId: 't1', difficulty: 'mid', length: 50, roster: [entry('Alakazam', 1)], at: 0, random: rng(1) });
  run.draft([run.offers[0].id], 1);
  const abra = run.party[0];
  win(run);
  run.floor = 20;
  abra.speciesId = speciesIdByName('Kadabra') as number;
  abra.level = 30;
  abra.exp = expForLevel(30);
  run.rewards = [{ id: 's', kind: 'stone', tier: 'epic', fits: [abra.uid], reasons: {} }];
  run.picks = 1;
  run.takeReward('s', { uid: abra.uid }, { at: 5, roster });
  assert.equal(abra.speciesId, speciesIdByName('Alakazam'));
  run.rewards = [{ id: 'c', kind: 'candy', tier: 'common', levels: 1, fits: [abra.uid], reasons: {} }];
  run.picks = 1;
  run.takeReward('c', { uid: abra.uid }, { at: 6, roster });
  assert.equal(abra.speciesId, speciesIdByName('Alakazam'));
});

test('stopping an evolution keeps the old form for good, until you let it evolve', () => {
  const run = TowerRun.start({ id: 'r1', trainerId: 't1', difficulty: 'mid', length: 25, roster: [entry('Charizard', 1)], at: 0, random: rng(1) });
  run.draft([run.offers[0].id], 1);
  const mon = run.party[0];
  win(run);
  run.floor = 8;
  mon.level = 15;
  mon.exp = expForLevel(15);
  run.rewards = [{ id: 'c', kind: 'candy', tier: 'common', levels: 1, fits: [mon.uid], reasons: {} }];
  run.picks = 1;
  run.takeReward('c', { uid: mon.uid }, { at: 5, roster });
  assert.equal(mon.speciesId, speciesIdByName('Charmeleon'));
  run.holdEvolution(mon.uid, 6);
  assert.equal(mon.speciesId, speciesIdByName('Charmander'));
  run.moveOn(8);
  win(run);
  assert.ok(mon.level > 16);
  assert.equal(mon.speciesId, speciesIdByName('Charmander'), 'levels do not undo the stop');
  assert.equal(run.allowEvolution(mon.uid, 9).toSpecies, speciesIdByName('Charmeleon'));
  assert.equal(mon.speciesId, speciesIdByName('Charmeleon'));
  assert.throws(() => run.allowEvolution(mon.uid, 10), DomainError);
});

test('a Pokémon can be kept from evolving before it does, but not one that no longer evolves', () => {
  const run = TowerRun.start({ id: 'r1', trainerId: 't1', difficulty: 'mid', length: 25, roster: [entry('Charizard', 1), entry('Tauros', 2)], at: 0, random: rng(1) });
  run.draft(run.offers.slice(0, 2).map((offer) => offer.id), 1);
  const charmander = run.party.find((mon) => mon.entry.finalID === speciesIdByName('Charizard')) as TowerMon;
  const tauros = run.party.find((mon) => mon.entry.finalID === speciesIdByName('Tauros')) as TowerMon;
  run.holdEvolution(charmander.uid, 2);
  assert.throws(() => run.holdEvolution(tauros.uid, 2), DomainError);
  run.floor = 8;
  win(run);
  run.rewards = [{ id: 'c', kind: 'candy', tier: 'common', levels: 3, fits: [charmander.uid], reasons: {} }];
  run.picks = 1;
  run.takeReward('c', { uid: charmander.uid }, { at: 5, roster });
  assert.ok(charmander.level >= 16);
  assert.equal(charmander.speciesId, speciesIdByName('Charmander'));
});

test('recruits you do not want can be traded for one more reward', () => {
  const run = climbing();
  for (let floor = 1; floor < 5; floor++) {
    win(run);
    run.moveOn(4);
  }
  win(run);
  assert.ok(run.offers.length);
  while (run.picks > 0) run.takeReward(run.rewards[0].id, { uid: run.rewards[0].fits[0] ?? run.party[0].uid }, { at: 5, roster });
  assert.deepEqual(run.rewards, []);
  run.declineRecruits(6);
  assert.deepEqual(run.offers, []);
  assert.equal(run.picks, 1);
  assert.ok(run.rewards.length > 0);
  assert.ok(run.rewards.every((reward) => reward.kind !== 'egg' && reward.kind !== 'goldenEgg'));
  assert.throws(() => run.declineRecruits(7), DomainError);
});

test('a floor is drawn when you reach it: before that its ways and rivals are unknown', () => {
  const run = climbing();
  assert.ok(run.rolls[1]);
  win(run);
  assert.equal(run.rolls[2], undefined, 'resting before floor 2, it is not drawn yet');
  run.moveOn(10);
  assert.ok(run.rolls[2]);
  const other = climbing();
  win(other);
  other.moveOn(99);
  assert.notEqual(other.rolls[2], run.rolls[2], 'reaching it at another moment draws it again');
});

test('every floor won is scored and the climb adds them up', () => {
  const run = climbing();
  win(run);
  assert.equal(run.log.length, 1);
  assert.equal(run.log[0].floor, 1);
  assert.equal(run.points, run.log[0].points);
  run.moveOn(4);
  win(run);
  assert.equal(run.log.length, 2);
  assert.ok(run.points > run.log[0].points);
});

test('a floor without a battle gives no experience: levels come from battles and the rewards you take', () => {
  const run = climbing();
  for (let draw = 0; !run.rooms().includes('rest'); draw++) run.rolls = { ...run.rolls, [run.floor]: `draw${draw}` };
  const before = run.party.map((mon) => [mon.level, mon.exp]);
  run.chooseRoom('rest', { at: 5, roster });
  assert.deepEqual(run.party.map((mon) => [mon.level, mon.exp]), before);
  assert.deepEqual(run.lastResult?.growth, []);
});

const offersDetour = (run: TowerRun) =>
  Array.from({ length: 40 }, (_, draw) => draw).some((draw) => {
    run.rolls = { ...run.rolls, [run.floor]: `draw${draw}` };
    return run.rooms().some((room) => DETOURS.includes(room));
  });

test('after a rest stop, the next two plain floors offer only routes, whatever their draw', () => {
  const run = climbing();
  for (let draw = 0; !run.rooms().includes('rest'); draw++) run.rolls = { ...run.rolls, [run.floor]: `draw${draw}` };
  run.chooseRoom('rest', { at: 5, roster });
  assert.equal(run.detourAt, 1);
  for (const floor of [2, 3]) {
    run.moveOn(6);
    assert.equal(run.floor, floor);
    assert.ok(!offersDetour(run), `no detour on floor ${floor}`);
    assert.ok(run.rooms().every((room) => ['trainer', 'tough', 'calm'].includes(room)));
    win(run);
  }
  run.moveOn(7);
  assert.ok(offersDetour(run), 'the third plain floor may offer one again');
});

test('a villain hideout is a detour too: the next two plain floors have none, a gym in between not counting', () => {
  const run = climbing();
  for (const floor of [2, 3]) {
    win(run);
    run.moveOn(3);
    assert.equal(run.floor, floor);
  }
  for (let draw = 0; !run.rooms().includes('hideout'); draw++) run.rolls = { ...run.rolls, [run.floor]: `draw${draw}` };
  run.chooseRoom('hideout', { at: 4, roster });
  assert.equal(run.detourAt, 3);
  run.enterBattle('c3', 4);
  assert.ok(run.battleFinished('c3', true, { at: 5, roster }));
  for (const floor of [4, 5, 6]) {
    run.moveOn(6);
    assert.equal(run.floor, floor);
    if (floor !== 5) assert.ok(!offersDetour(run), `no detour on floor ${floor}`);
    win(run);
  }
  run.moveOn(7);
  assert.ok(offersDetour(run), 'floor 7 may offer one again');
});

test('a Pokémon far below the cap catches up faster than one near it', () => {
  const run = climbing();
  run.party[0].level = 2;
  run.party[0].exp = expForLevel(2);
  win(run);
  const [behind, , other] = run.party;
  assert.ok(behind.level - 2 > other.level - 5, `${behind.level} ${other.level}`);
});

test('your party fights with its own IVs, and the rival is measured against them', () => {
  const run = climbing();
  assert.deepEqual(run.battleTeam().map((mon) => mon.battleIvs), run.party.map((mon) => mon.entry.ivs));
  run.chooseRoom('trainer', { at: 2, roster });
  assert.ok(run.foeTeam().every((mon) => Object.values(mon.battleIvs ?? {}).every((iv) => iv >= 31 - 3 - 3)));
});

test('the levels shown for a way are the ones its rival fights at', () => {
  const run = climbing();
  for (let floor = 1; floor <= 8; floor++) {
    for (const way of run.roomFloors()) {
      const team = run.foeTeamAt(way);
      if (!way.foe) continue;
      assert.ok(team.every((mon) => mon.battleLevel === way.level || mon.battleLevel === way.level + 1), `${floor} ${way.room}`);
    }
    win(run);
    run.offers = [];
    run.moveOn(10 + floor);
  }
});

test('after a boss you take two rewards', () => {
  const run = climbing();
  for (let floor = 1; floor < 5; floor++) {
    win(run);
    run.moveOn(10 + floor);
  }
  win(run);
  assert.equal(run.picks, 2);
});

test('party rewards work on everyone whoever is picked: an Exp. Share, a Rare Candy and a Candy Jar level up all they fit, a Wing gives EVs to all in the stat you choose', () => {
  const run = climbing();
  win(run);
  run.floor = 10;
  for (const mon of run.party) {
    mon.level = 5;
    mon.exp = expForLevel(5);
  }
  const [picked, ...others] = run.party.map((mon) => mon.uid);
  run.rewards = [
    { id: 'x', kind: 'expShare', tier: 'common', levels: 1, fits: others, reasons: {} },
    { id: 'j', kind: 'candyJar', tier: 'epic', levels: 1, fits: others, reasons: {} },
    { id: 'c', kind: 'candy', tier: 'common', levels: 1, fits: others, reasons: {} },
    { id: 'w', kind: 'feather', tier: 'common', stat: 'def', fits: [], reasons: {} },
  ];
  run.picks = 4;
  assert.equal(run.takeReward('x', { uid: picked }, { at: 5, roster }).length, others.length);
  run.takeReward('j', { uid: picked }, { at: 6, roster });
  assert.equal(run.takeReward('c', { uid: picked }, { at: 7, roster }).length, others.length);
  assert.deepEqual(run.party.map((mon) => mon.level), [5, ...others.map(() => 8)]);
  assert.deepEqual(run.takeReward('w', { uid: picked, stat: 'spd' }, { at: 8, roster }), []);
  assert.ok(run.party.every((mon) => mon.evs.spd === FEATHER_EVS && mon.evs.def === 0));
});

test('a Golden Egg brings recruits at your best level, and a Shiny Charm makes the one you choose shiny', () => {
  const run = TowerRun.start({ id: 'r1', trainerId: 't1', difficulty: 'mid', length: 50, roster, at: 0, random: rng(1) });
  run.draft(run.offers.slice(0, run.starters).map((offer) => offer.id), 1);
  win(run);
  run.floor = 10;
  const [first] = run.party;
  first.level = 12;
  first.exp = expForLevel(12);
  run.rewards = [{ id: 'g', kind: 'goldenEgg', tier: 'epic', fits: [], reasons: {} }];
  run.picks = 1;
  run.takeReward('g', { uid: first.uid }, { at: 5, roster });
  assert.ok(run.offers.length && run.offers.every((offer) => offer.level === 12));
  run.rewards = [{ id: 's', kind: 'shinyCharm', tier: 'rare', fits: [first.uid], reasons: {} }];
  run.picks = 1;
  run.takeReward('s', { uid: first.uid }, { at: 6, roster });
  assert.equal(first.entry.shiny, true);
  assert.equal(run.battleTeam()[0].shiny, true);
});

test('a held item goes to the one you choose, replaces the one it had, and goes with it to battle', () => {
  const run = climbing();
  win(run);
  const mon = run.party[0];
  run.rewards = [{ id: 'i', kind: 'rareItem', tier: 'rare', item: 'leftovers', fits: [mon.uid], reasons: {} }, { id: 'j', kind: 'epicItem', tier: 'epic', item: 'life-orb', fits: [mon.uid], reasons: {} }];
  run.picks = 2;
  run.takeReward('i', { uid: mon.uid }, { at: 5, roster });
  assert.equal(run.battleTeam()[0].heldItem, 'leftovers');
  run.takeReward('j', { uid: mon.uid }, { at: 6, roster });
  assert.equal(mon.item, 'life-orb');
});

test('in a breeze a calm route may reward a rare offer; otherwise it only gives common ones', () => {
  const tiers = (twist: TowerRun['twist']) => {
    const seen = new Set<string>();
    for (let climb = 0; climb < 30; climb++) {
      const run = TowerRun.start({ id: `calm${climb}`, trainerId: 't1', difficulty: 'mid', length: 25, roster, at: 0, random: rng(climb) });
      run.draft(run.offers.slice(0, run.starters).map((offer) => offer.id), 1);
      run.twist = twist;
      for (let draw = 0; draw < 40 && !run.rooms().includes('calm'); draw++) run.rolls = { ...run.rolls, [run.floor]: `draw${draw}` };
      if (!run.rooms().includes('calm')) continue;
      run.chooseRoom('calm', { at: 2, roster });
      run.enterBattle('c1', 2);
      run.battleFinished('c1', true, { at: 3, roster });
      for (const reward of run.rewards) seen.add(reward.tier);
    }
    return seen;
  };
  assert.deepEqual([...tiers(null)], ['common']);
  assert.ok(tiers('breeze').has('rare'));
});

test('a rival picks its battle three from its team, the same three each time it is asked, also in a climb saved before rivals remembered their lines', () => {
  const run = climbing();
  win(run);
  run.moveOn(4);
  run.log = run.log.map(({ lines: _, ...score }) => score);
  if (run.mustChooseRoom) run.chooseRoom('trainer', { at: 5, roster });
  const team = run.foeTeam();
  const picks = run.foePicks();
  assert.equal(picks.length, Math.min(BATTLE_SIZE, team.length));
  assert.equal(new Set(picks).size, picks.length);
  assert.ok(picks.every((index) => index >= 0 && index < team.length));
  assert.deepEqual(run.foePicks(), picks);
});

test('an Egg brings recruits a bit below the party\'s average level and grows no one', () => {
  const run = TowerRun.start({ id: 'r1', trainerId: 't1', difficulty: 'mid', length: 50, roster, at: 0, random: rng(1) });
  run.draft(run.offers.slice(0, run.starters).map((offer) => offer.id), 1);
  win(run);
  run.floor = 10;
  run.party.forEach((mon, index) => {
    mon.level = [12, 8, 4][index];
    mon.exp = expForLevel(mon.level);
  });
  run.rewards = [{ id: 'e', kind: 'egg', tier: 'common', fits: [], reasons: {} }];
  run.picks = 1;
  assert.deepEqual(run.takeReward('e', { uid: run.party[0].uid }, { at: 5, roster }), []);
  assert.ok(run.offers.length && run.offers.every((offer) => offer.level === 6));
});

test('a Linking Cord evolves now a Pokémon a few levels short of its evolution', () => {
  const run = TowerRun.start({ id: 'r1', trainerId: 't1', difficulty: 'mid', length: 25, roster: [entry('Charizard', 1)], at: 0, random: rng(1) });
  run.draft([run.offers[0].id], 1);
  const mon = run.party[0];
  win(run);
  mon.level = 12;
  mon.exp = expForLevel(12);
  run.rewards = [{ id: 'l', kind: 'linkingCord', tier: 'rare', fits: [mon.uid], reasons: {} }];
  run.picks = 1;
  const [growth] = run.takeReward('l', { uid: mon.uid }, { at: 5, roster });
  assert.equal(mon.speciesId, speciesIdByName('Charmeleon'));
  assert.deepEqual([growth.fromSpecies, growth.toSpecies, growth.toLevel], [speciesIdByName('Charmander'), speciesIdByName('Charmeleon'), 12]);
});

test('an evolution stone does nothing for a Pokémon that evolves by level', () => {
  const run = TowerRun.start({ id: 'r1', trainerId: 't1', difficulty: 'mid', length: 25, roster: [entry('Charizard', 1)], at: 0, random: rng(1) });
  run.draft([run.offers[0].id], 1);
  const mon = run.party[0];
  win(run);
  run.rewards = [{ id: 's', kind: 'stone', tier: 'epic', fits: [mon.uid], reasons: {} }];
  run.picks = 1;
  assert.throws(() => run.takeReward('s', { uid: mon.uid }, { at: 5, roster }), /no puede evolucionar con esto ahora/);
  assert.equal(mon.speciesId, speciesIdByName('Charmander'));
});

test('a Pokémon none of whose abilities work in Token Clash climbs without one, also after it evolves into such a form', () => {
  const dedenne = TowerRun.start({ id: 'r1', trainerId: 't1', difficulty: 'mid', length: 25, roster: [entry('Dedenne', 1)], at: 0, random: rng(1) });
  dedenne.draft([dedenne.offers[0].id], 1);
  assert.deepEqual([dedenne.party[0].ability, dedenne.party[0].abilities], [null, []]);
  const run = TowerRun.start({ id: 'r2', trainerId: 't1', difficulty: 'mid', length: 50, roster: [entry('Vikavolt', 1)], at: 0, random: rng(1) });
  run.draft([run.offers[0].id], 1);
  const grubbin = run.party[0];
  assert.equal(grubbin.speciesId, speciesIdByName('Grubbin'));
  assert.ok(grubbin.ability);
  win(run);
  run.floor = 10;
  grubbin.level = 19;
  grubbin.exp = expForLevel(19);
  run.rewards = [{ id: 'c', kind: 'candy', tier: 'common', levels: 1, fits: [grubbin.uid], reasons: {} }];
  run.picks = 1;
  run.takeReward('c', { uid: grubbin.uid }, { at: 5, roster });
  assert.equal(grubbin.speciesId, speciesIdByName('Charjabug'));
  assert.deepEqual([grubbin.ability, grubbin.abilities], [null, []]);
});

test('an evolution that changed since cannot be stopped', () => {
  const run = TowerRun.start({ id: 'r1', trainerId: 't1', difficulty: 'mid', length: 25, roster: [entry('Charizard', 1)], at: 0, random: rng(1) });
  run.draft([run.offers[0].id], 1);
  const mon = run.party[0];
  win(run);
  run.floor = 8;
  mon.level = 15;
  mon.exp = expForLevel(15);
  run.rewards = [{ id: 'c', kind: 'candy', tier: 'common', levels: 1, fits: [mon.uid], reasons: {} }];
  run.picks = 1;
  run.takeReward('c', { uid: mon.uid }, { at: 5, roster });
  mon.speciesId = speciesIdByName('Charizard') as number;
  assert.throws(() => run.holdEvolution(mon.uid, 6), /Su evolución ya cambió/);
  assert.equal(mon.speciesId, speciesIdByName('Charizard'));
});

const refuses = (action: () => unknown, message: string) => assert.throws(action, { message });
const rollUntil = (run: TowerRun, room: RoomKind) => {
  for (let draw = 0; draw < 500 && !run.rooms().includes(room); draw++) run.rolls = { ...run.rolls, [run.floor]: `draw${draw}` };
  assert.ok(run.rooms().includes(room), `some roll of floor ${run.floor} offers ${room}`);
};

const fullyEvolved = (mon: TowerMon): TowerMon => {
  mon.speciesId = mon.entry.finalID;
  return mon;
};

test('every refusal of a climb tells the player why', () => {
  refuses(() => TowerRun.start({ id: 'r', trainerId: 't', difficulty: 'mid', length: 10, roster: [], at: 0 }), 'Necesitas Pokémon en tu colección para subir a la torre.');
  const drafting = TowerRun.start({ id: 'r1', trainerId: 't1', difficulty: 'mid', length: 25, roster, at: 0, random: rng(1) });
  refuses(() => drafting.draft([drafting.offers[0].id], 1), 'Elige 3 Pokémon de las ofertas.');
  const run = climbing();
  const [first, second] = run.party;
  refuses(() => run.draft([], 2), 'Ya elegiste a tu equipo.');
  refuses(() => run.enterBattle('c1', 2), 'Primero elige tu camino en este piso.');
  refuses(() => run.moveOn(2), 'Ya estás listo para subir.');
  refuses(() => run.reroll(2), 'No hay premios que cambiar.');
  refuses(() => run.recruit('x', null, 2), 'No hay nadie que reclutar ahora.');
  refuses(() => run.allowEvolution(first.uid, 2), 'Ese Pokémon no tiene su evolución detenida.');
  refuses(() => run.edit('ghost', {}, 2), 'Ese Pokémon no está en tu equipo.');
  refuses(() => run.edit(first.uid, { moves: ['hyper-beam'] }, 2), 'Elige entre 1 y 4 movimientos que conozca.');
  refuses(() => run.edit(first.uid, { ability: 'wonder-guard' }, 2), 'Esa habilidad no la tiene desbloqueada.');
  const room = run.rooms().find((candidate) => candidate !== 'deal') as RoomKind;
  refuses(() => run.chooseRoom('nowhere' as RoomKind, { at: 2, roster }), 'Ese camino no está en este piso.');
  win(run);
  assert.ok(room);
  refuses(() => run.chooseRoom(room, { at: 2, roster }), 'Ese camino no está en este piso.');
  refuses(() => run.enterBattle('c2', 4), 'Ahora no hay nada que pelear.');
  refuses(() => run.takeReward('nope', { uid: first.uid }, { at: 4, roster }), 'Ese premio no existe.');
  run.rewards = [
    { id: 'mint', kind: 'mint', tier: 'rare', fits: [first.uid], reasons: {} },
    { id: 'capsule', kind: 'capsule', tier: 'rare', fits: [first.uid], reasons: {} },
  ];
  refuses(() => run.takeReward('mint', { uid: second.uid, nature: 'jolly' }, { at: 4, roster }), 'Ese Pokémon no puede usar este premio.');
  refuses(() => run.takeReward('mint', { uid: first.uid, nature: 'grumpy' }, { at: 4, roster }), 'Elige una naturaleza.');
  refuses(() => run.takeReward('capsule', { uid: first.uid, ability: 'not-an-ability' }, { at: 4, roster }), 'Elige una habilidad que aún no tenga.');
  refuses(() => run.holdEvolution(fullyEvolved(second).uid, 4), 'Ese Pokémon ya no evoluciona.');
  refuses(() => run.declineRecruits(4), 'No hay nadie que reclutar ahora.');
  run.offers = [{ id: 'den:e99', guide: { key: 'den', title: 'Madriguera', line: '' }, entry: roster[0], speciesId: roster[0].finalID, level: 5 }];
  refuses(() => run.recruit('nope', null, 4), 'Esa oferta no existe.');
  const full = TowerRun.restore({ ...structuredClone({ ...run }), party: ['a', 'b', 'c', 'd', 'e', 'f'].map((uid) => ({ ...structuredClone(first), uid })) });
  refuses(() => full.recruit('den:e99', null, 4), 'Tu equipo está lleno: elige a quién dejar ir.');
  run.reroll(4);
  refuses(() => run.reroll(4), 'Ya cambiaste los premios de esta parada.');
  run.rewards = [{ id: 'mint', kind: 'mint', tier: 'rare', fits: [first.uid], reasons: {} }];
  run.picks = 0;
  refuses(() => run.takeReward('mint', { uid: first.uid, nature: 'jolly' }, { at: 4, roster }), 'No hay premios que tomar ahora.');
  while (run.party.length > 1) run.release(run.party[0].uid, 4);
  refuses(() => run.release(run.party[0].uid, 4), 'Tu equipo no puede quedar vacío.');
  run.abandon(5);
  refuses(() => run.release(run.party[0].uid, 5), 'Ahora no puedes cambiar tu equipo.');
  refuses(() => run.abandon(6), 'Esta subida ya terminó.');
});

test('a dark deal that would take a Pokémon you do not have says so', () => {
  const run = climbing(null);
  win(run);
  run.moveOn(4);
  win(run);
  run.moveOn(5);
  rollUntil(run, 'deal');
  refuses(() => run.chooseRoom('deal', { at: 6, roster, releaseUid: 'ghost' }), 'El pacto pide a uno de tu equipo, y no puedes quedarte sin Pokémon.');
});

test('a drafted Pokémon starts with no EVs, and fights with the ability it has', () => {
  const run = climbing();
  for (const mon of run.party) assert.deepEqual(mon.evs, { hp: 0, atk: 0, def: 0, satk: 0, sdef: 0, spd: 0 });
  run.party[0].ability = run.party[0].abilities[0];
  assert.equal(run.battleTeam()[0].abilityChoice, run.party[0].ability);
});

test('a lost battle grows no one', () => {
  const run = climbing();
  run.chooseRoom('trainer', { at: 2, roster });
  run.enterBattle('c1', 2);
  run.battleFinished('c1', false, { at: 3, roster });
  assert.deepEqual(run.lastResult, { floor: 1, won: false, growth: [] });
  assert.equal(run.room, 'trainer');
});

test('each climb draws its own lab and twist from its id, unless the lab is given its draw', () => {
  const start = (id: string, random?: Random) => TowerRun.start({ id, trainerId: 't1', difficulty: 'mid', length: 25, roster, at: 0, random });
  const offered = (run: TowerRun) => run.offers.map((offer) => offer.id);
  assert.deepEqual(offered(start('a')), offered(start('a')));
  assert.notDeepEqual(offered(start('a')), offered(start('b')));
  assert.deepEqual(offered(start('a', rng(7))), labOffers(roster, START_LEVEL, rng(7)).map((offer) => offer.id));
  const twists = Array.from({ length: 30 }, (_, index) => start(`r${index}`, rng(1)).twist);
  assert.ok(twists.every((twist) => TWIST_KEYS.includes(twist as TwistKey)), `${twists}`);
  assert.ok(new Set(twists).size > 5, `${twists}`);
});

test('the floor you are on is fitted to your party\'s levels; the others are not', () => {
  const run = climbing();
  run.floor = 20;
  const top = Math.max(...run.party.map((mon) => mon.level));
  assert.ok(run.floorAt(20).level <= top + 1, `${run.floorAt(20).level}`);
  assert.ok(run.floorAt(21).level > top + 1, `${run.floorAt(21).level}`);
});

test('the targets of a reward carry the item each Pokémon holds', () => {
  const run = climbing();
  run.party[0].item = 'leftovers';
  assert.deepEqual(run.rewardTargets().map((target) => target.item), ['leftovers', null, null]);
});

const kindsOf = (run: TowerRun) => run.rewards.map((reward) => `${reward.kind}:${reward.tier}`);

test('each climb draws its own rest rewards and rerolls: two climbs with the same party and twist get different ones', () => {
  const [first, second] = ['r1', 'r5'].map((id) => climbing(25, id));
  assert.equal(first.twist, second.twist);
  for (const run of [first, second]) {
    rollUntil(run, 'rest');
    run.chooseRoom('rest', { at: 5, roster });
  }
  assert.notDeepEqual(kindsOf(first), kindsOf(second));
  const [third, fourth] = ['r1', 'r5'].map((id) => climbing(25, id));
  for (const run of [third, fourth]) win(run);
  assert.notDeepEqual(kindsOf(third), kindsOf(fourth));
  for (const run of [third, fourth]) {
    run.rewards = [{ id: 'mint', kind: 'mint', tier: 'rare', fits: [run.party[0].uid], reasons: {} }];
    run.reroll(5);
    assert.ok(run.rewards.every((reward) => reward.id.endsWith(':r0')), `${run.rewards.map((reward) => reward.id)}`);
  }
  assert.notDeepEqual(kindsOf(third), kindsOf(fourth));
});

test('a rest stop promises a rare reward but no epic one, and gives two picks', () => {
  const rests = Array.from({ length: 40 }, (_, index) => {
    const run = climbing(25, `rest${index}`);
    rollUntil(run, 'rest');
    run.chooseRoom('rest', { at: 5, roster });
    assert.equal(run.picks, 2);
    return run.rewards.map((reward) => reward.tier);
  });
  assert.ok(rests.every((tiers) => tiers.some((tier) => tier !== 'common')), `${rests}`);
  assert.ok(rests.some((tiers) => !tiers.includes('epic')), `${rests}`);
});

const restAfter = (index: number, room: RoomKind | 'boss') => {
  const run = climbing(null, `${room}${index}`);
  for (let floor = 1; floor < (room === 'boss' ? 5 : room === 'hideout' ? 6 : 1); floor++) {
    win(run);
    run.moveOn(4);
  }
  if (room !== 'boss') {
    rollUntil(run, room);
    run.chooseRoom(room, { at: 2, roster });
  }
  if (room !== 'rest') {
    run.enterBattle('c', 2);
    run.battleFinished('c', true, { at: 3, roster });
  }
  return run;
};
const tiersOf = (run: TowerRun) => run.rewards.map((reward) => reward.tier);

test('a hideout promises an epic reward, a tough room or a boss a rare one; a plain rival promises nothing', () => {
  const rests = (room: RoomKind | 'boss') => Array.from({ length: 30 }, (_, index) => tiersOf(restAfter(index, room)));
  assert.ok(rests('hideout').every((tiers) => tiers.includes('epic')));
  for (const room of ['tough', 'boss'] as const) assert.ok(rests(room).every((tiers) => tiers.some((tier) => tier !== 'common')), room);
  assert.ok(rests('trainer').some((tiers) => tiers.every((tier) => tier === 'common')));
});

test('a room without a battle offers five rewards, one of them rare at least, and a deal an epic one', () => {
  for (let index = 0; index < 200; index++) {
    const rested = restAfter(index, 'rest');
    const extra = rested.twist === 'market' ? 1 : 0;
    assert.equal(rested.rewards.length, 5 + extra, `${index}`);
    assert.ok(tiersOf(rested).some((tier) => tier !== 'common'), `${index}`);
  }
  for (let index = 0; index < 30; index++) {
    const dealt = climbing(null, `deal${index}`);
    for (let floor = 1; floor < 3; floor++) {
      win(dealt);
      dealt.moveOn(4);
    }
    rollUntil(dealt, 'deal');
    dealt.chooseRoom('deal', { at: 2, roster, releaseUid: dealt.party[0].uid });
    assert.ok(tiersOf(dealt).includes('epic'), `${index}`);
  }
});

test('a climb remembers what its last eight floors offered, and starts with nothing offered nor taught', () => {
  const run = climbing();
  assert.deepEqual([run.offered, run.taught], [[], []]);
  run.floor = 12;
  const past = (floor: number): OfferedReward => ({ floor, kind: 'mint', detail: null });
  run.offered = [past(3), past(4), past(11)];
  win(run);
  assert.deepEqual(run.offered, [past(4), past(11), ...offeredAt(12, run.rewards)]);
});

test('declining the recruits adds rewards of other kinds than the ones still on offer', () => {
  const declined = (index: number, left: Reward[]) => {
    const run = restAfter(index, 'boss');
    run.rewards = left;
    run.offered = [];
    run.picks = 1;
    run.declineRecruits(6);
    return run.rewards;
  };
  for (let index = 0; index < 5; index++) {
    const fresh = declined(index, []);
    assert.ok(fresh.length > 1 && fresh.every((reward) => /^5:.+:i$/.test(reward.id)), `${index}`);
    const kept = { ...fresh[0], id: 'kept' };
    assert.deepEqual(declined(index, [kept]), [kept, ...fresh.slice(1)], `${index}`);
  }
});

test('in a market twist a rest offers one reward more', () => {
  const market = climbing(25, 'r13');
  assert.equal(market.twist, 'market');
  win(market);
  assert.equal(market.rewards.length, REWARDS_PER_REST + 1);
  const plain = climbing();
  win(plain);
  assert.equal(plain.rewards.length, REWARDS_PER_REST);
});

const soloClimb = (name: string) => {
  const run = TowerRun.start({ id: 'r1', trainerId: 't1', difficulty: 'mid', length: 50, roster: [entry(name, 1)], at: 0, random: rng(1) });
  run.draft([run.offers[0].id], 1);
  win(run);
  return run;
};
const give = (run: TowerRun, reward: Reward, choice: Omit<RewardChoice, 'uid'> = {}, uid = run.party[0].uid) => {
  run.rewards = [reward];
  run.picks = 1;
  return run.takeReward(reward.id, { uid, ...choice }, { at: 5, roster });
};
const candy = (levels: number, uid: string): Reward => ({ id: 'c', kind: 'candy', tier: 'common', levels, fits: [uid], reasons: {} });

test('a Pokémon far below the cap gains many levels in one win, short of the cap', () => {
  const run = climbing(null);
  run.floor = 40;
  run.party[0].level = 5;
  run.party[0].exp = expForLevel(5);
  win(run);
  assert.equal(run.party[0].level, 56);
  assert.ok(run.party[0].level < levelCap(41));
});

test('a level-up teaches the moves of the new level, into a free slot', () => {
  const run = climbing(25, 'r1', 15);
  const squirtle = run.party.find((mon) => mon.speciesId === speciesIdByName('Squirtle')) ?? assert.fail('Squirtle is drafted');
  const munchlax = run.party.find((mon) => mon.speciesId === speciesIdByName('Munchlax')) ?? assert.fail('Munchlax is drafted');
  const fourMoves = [...munchlax.moves];
  win(run);
  assert.ok(squirtle.known.includes('bubble') && squirtle.moves.includes('bubble'), `${squirtle.moves}`);
  assert.deepEqual(run.lastResult?.growth.find((growth) => growth.uid === squirtle.uid)?.learned, ['bubble']);
  assert.deepEqual(munchlax.moves, fourMoves, 'a full Pokémon keeps its four');
});

test('a held evolution stays held as it levels up, until you let it evolve', () => {
  const run = soloClimb('Charizard');
  const mon = run.party[0];
  run.floor = 8;
  mon.level = 15;
  mon.exp = expForLevel(15);
  give(run, candy(1, mon.uid));
  run.holdEvolution(mon.uid, 6);
  assert.equal(mon.heldAt, 16);
  give(run, candy(1, mon.uid));
  assert.equal(mon.speciesId, speciesIdByName('Charmander'), 'a level gained, still held');
  run.allowEvolution(mon.uid, 7);
  assert.equal(mon.speciesId, speciesIdByName('Charmeleon'));
  assert.equal(mon.heldAt, null);
});

test('an evolution keeps the abilities the new form also has and swaps the rest, and holding it swaps them back', () => {
  const charmander = soloClimb('Charizard');
  const mon = charmander.party[0];
  assert.deepEqual(give(charmander, { id: 'p', kind: 'patch', tier: 'epic', fits: [mon.uid], reasons: {} }, { ability: 'solar-power' }), []);
  assert.deepEqual([mon.ability, mon.abilities], ['solar-power', ['blaze', 'solar-power']]);
  charmander.floor = 8;
  mon.level = 15;
  mon.exp = expForLevel(15);
  give(charmander, candy(1, mon.uid));
  assert.equal(mon.speciesId, speciesIdByName('Charmeleon'));
  assert.deepEqual([mon.ability, mon.abilities], ['solar-power', ['blaze', 'solar-power']]);
  const nincada = soloClimb('Ninjask');
  const bug = nincada.party[0];
  nincada.floor = 12;
  bug.level = 19;
  bug.exp = expForLevel(19);
  give(nincada, candy(1, bug.uid));
  assert.equal(bug.speciesId, speciesIdByName('Ninjask'));
  assert.deepEqual([bug.ability, bug.abilities], ['speed-boost', ['speed-boost']]);
  nincada.holdEvolution(bug.uid, 6);
  assert.deepEqual([bug.speciesId, bug.ability, bug.abilities], [speciesIdByName('Nincada'), 'compound-eyes', ['compound-eyes']]);
});

test('a stone evolution learns the new form\'s moves it did not know, fills the free slot, and takes the new form\'s ability', () => {
  const run = soloClimb('Vaporeon');
  const eevee = run.party[0];
  run.floor = 20;
  eevee.level = 30;
  eevee.exp = expForLevel(30);
  eevee.moves = ['sand-attack', 'tail-whip', 'tackle'];
  const known = [...eevee.known];
  const [growth] = give(run, { id: 's', kind: 'stone', tier: 'epic', fits: [eevee.uid], reasons: {} });
  const learned = ['growl', 'water-gun', 'quick-attack', 'bite', 'water-pulse', 'aurora-beam', 'covet', 'aqua-ring', 'take-down', 'acid-armor', 'charm'];
  assert.deepEqual(growth, { uid: eevee.uid, fromLevel: 30, toLevel: 30, fromSpecies: speciesIdByName('Eevee'), toSpecies: speciesIdByName('Vaporeon'), learned });
  assert.deepEqual(eevee.known, [...known, ...learned]);
  assert.deepEqual(eevee.moves, ['sand-attack', 'tail-whip', 'tackle', 'growl']);
  assert.deepEqual([eevee.ability, eevee.abilities], ['water-absorb', ['water-absorb']]);
});

test('recruits come under the name of the rival you just beat, or of the den', () => {
  const run = climbing();
  for (let floor = 1; floor < 5; floor++) {
    win(run);
    run.moveOn(4);
  }
  const leader = run.currentFloor().foe ?? assert.fail('floor 5 has a leader');
  win(run);
  assert.deepEqual(run.offers[0].guide, { key: leader.key, title: `${leader.title} ${leader.name}`, line: RECRUIT_LINE });
  const den = climbing();
  rollUntil(den, 'den');
  den.chooseRoom('den', { at: 2, roster });
  assert.deepEqual(den.offers[0].guide, { key: 'den', title: 'Madriguera', line: RECRUIT_LINE });
});

test('an Egg brings recruits from the rival of the way you took, and grows no one', () => {
  const run = climbing();
  rollUntil(run, 'tough');
  const rival = run.floorAt(run.floor, 'tough').foe ?? assert.fail('a tough way has a rival');
  run.chooseRoom('tough', { at: 2, roster });
  run.enterBattle('c1', 2);
  run.battleFinished('c1', true, { at: 3, roster });
  const growth = run.lastResult?.growth;
  assert.deepEqual(give(run, { id: 'egg', kind: 'egg', tier: 'epic', fits: [], reasons: {} }), []);
  assert.equal(run.offers[0].guide.key, rival.key);
  assert.deepEqual(run.lastResult?.growth, growth);
});

test('each climb hatches its own Eggs: two climbs with the same party resting on the same floor get different recruits', () => {
  const recruitsOf = (id: string, kind: 'egg' | 'goldenEgg') => {
    const run = climbing(25, id);
    rollUntil(run, 'rest');
    run.chooseRoom('rest', { at: 2, roster });
    assert.deepEqual(give(run, { id: 'egg', kind, tier: 'epic', fits: [], reasons: {} }), []);
    return run.offers.map((offer) => offer.id);
  };
  for (const kind of ['egg', 'goldenEgg'] as const) assert.notDeepEqual(recruitsOf('r1', kind), recruitsOf('r14', kind), kind);
});

test('taking a reward replaces the growth of the one it grew and keeps the others\'', () => {
  const run = climbing();
  win(run);
  const [first, second, third] = run.party;
  run.floor = 8;
  give(run, candy(1, second.uid), {}, second.uid);
  assert.deepEqual(run.lastResult?.growth.map((growth) => growth.uid), [first.uid, third.uid, second.uid]);
});

test('every kind of reward does its part', () => {
  const run = climbing();
  win(run);
  run.floor = 12;
  const [first, second, third] = run.party;
  const levelOf = (mon: TowerMon) => mon.level;
  const before = run.party.map(levelOf);
  assert.equal(give(run, { id: 'jar', kind: 'candyJar', tier: 'epic', levels: 3, fits: [first.uid, third.uid], reasons: {} }).length, 2);
  assert.deepEqual(run.party.map(levelOf), [before[0] + 3, before[1], before[2] + 3]);
  assert.equal(give(run, { id: 'xc', kind: 'expCandy', tier: 'common', levels: 2, fits: [second.uid], reasons: {} }, {}, second.uid).length, 1);
  assert.equal(second.level, before[1] + 2);
  first.moves = first.moves.slice(0, 1);
  for (const [kind, move] of [['eggMove', 'protect'], ['powerTm', 'hyper-beam'], ['memory', 'swift'], ['supportTm', 'substitute'], ['teraShard', 'tera-blast']] as const) {
    assert.deepEqual(give(run, { id: kind, kind, tier: 'rare', move, fits: [first.uid], reasons: {} }, { replace: first.moves[1] ?? null }), [], kind);
    assert.ok(first.known.includes(move) && first.moves.includes(move), `${kind}: ${first.moves}`);
  }
  const evs = { ...second.evs };
  assert.deepEqual(give(run, { id: 'brace', kind: 'machoBrace', tier: 'rare', fits: [second.uid], reasons: {} }, {}, second.uid), []);
  assert.notDeepEqual(second.evs, evs, 'a Macho Brace trains EVs');
  for (const kind of ['weights', 'goldCap'] as const) {
    const ivs = { ...third.entry.ivs, atk: 0, satk: 0, spd: 0, hp: 0, def: 0, sdef: 0 };
    third.entry = { ...third.entry, ivs };
    assert.deepEqual(give(run, { id: kind, kind, tier: 'epic', fits: [third.uid], reasons: {} }, {}, third.uid), []);
    assert.notDeepEqual(third.entry.ivs, ivs, kind);
  }
  third.entry = { ...third.entry, ivs: { ...third.entry.ivs, spd: 0 } };
  assert.deepEqual(give(run, { id: 'cap', kind: 'bottleCap', tier: 'rare', stat: 'spd', fits: [third.uid], reasons: {} }, {}, third.uid), []);
  assert.equal(third.entry.ivs.spd, 31);
  assert.deepEqual(give(run, { id: 'mint', kind: 'mint', tier: 'rare', fits: [third.uid], reasons: {} }, { nature: 'jolly' }, third.uid), []);
  assert.deepEqual(give(run, { id: 'charm', kind: 'shinyCharm', tier: 'rare', fits: [third.uid], reasons: {} }, {}, third.uid), []);
  assert.equal(third.entry.shiny, true);
  assert.deepEqual(give(run, { id: 'item', kind: 'rareItem', tier: 'rare', item: 'leftovers', fits: [third.uid], reasons: {} }, {}, third.uid), []);
  assert.equal(third.item, 'leftovers');
});

test('a machine skips a move the Pokémon already has, and with four moves and none to replace it only learns it', () => {
  const run = climbing();
  win(run);
  const mon = run.party[0];
  const tm = (move: string): Reward => ({ id: 'tm', kind: 'tm', tier: 'rare', move, fits: [mon.uid], reasons: {} });
  const known = [...mon.known];
  const moves = [...mon.moves];
  give(run, tm(moves[0]));
  assert.deepEqual([mon.known, mon.moves], [known, moves], 'nothing new');
  mon.moves = ['tackle', 'string-shot', 'harden', 'protect'];
  give(run, tm('swift'));
  give(run, tm('ember'), { replace: 'splash' });
  assert.deepEqual(mon.moves, ['tackle', 'string-shot', 'harden', 'protect']);
  assert.ok(mon.known.includes('ember'));
  assert.ok(mon.known.includes('swift'));
});

test('a move the climb was taught is known by later recruits that can learn it, and by no other', () => {
  const run = soloClimb('Raichu');
  give(run, { id: 'tm', kind: 'tm', tier: 'rare', move: 'surf', fits: [run.party[0].uid], reasons: {} });
  const recruit = (name: string, index: number) => {
    const recruited = entry(name, index);
    run.offers = [{ id: `den:${index}`, guide: { key: 'den', title: 'Madriguera', line: '' }, entry: recruited, speciesId: evolutionPath(recruited.finalID)[0], level: 5 }];
    run.recruit(`den:${index}`, null, 5);
    return run.party.at(-1) as TowerMon;
  };
  assert.ok(recruit('Blastoise', 20).known.includes('surf'));
  assert.ok(!recruit('Arcanine', 21).known.includes('surf'));
  run.release(run.party[0].uid, 6);
  assert.ok(recruit('Lapras', 22).known.includes('surf'), 'also once the first to learn it is gone');
});

test('a Pokémon learns the moves the climb was taught once it evolves into a form that can', () => {
  const run = soloClimb('Gyarados');
  const [magikarp] = run.party;
  run.taught = ['surf'];
  run.floor = 20;
  give(run, candy(1, magikarp.uid));
  assert.ok(!magikarp.known.includes('surf'));
  const [growth] = give(run, candy(20, magikarp.uid));
  assert.equal(magikarp.speciesId, speciesIdByName('Gyarados'));
  assert.ok(growth.learned.includes('surf') && magikarp.known.includes('surf'));
});

test('a recruit joins at the level cap of the floor at most', () => {
  const run = climbing();
  win(run);
  run.offers = [{ id: 'den:e1', guide: { key: 'den', title: 'Madriguera', line: '' }, entry: roster[1], speciesId: roster[1].finalID, level: 50 }];
  run.recruit('den:e1', null, 5);
  assert.equal(run.party.at(-1)?.level, levelCap(run.floor));
});

test('between battles you can switch to an ability you unlocked', () => {
  const run = soloClimb('Charizard');
  const mon = run.party[0];
  mon.abilities = ['blaze', 'solar-power'];
  run.edit(mon.uid, { ability: 'solar-power' }, 5);
  assert.equal(mon.ability, 'solar-power');
});

test('a rival in a climb comes from the climb\'s seed and the draw of its floor, and leaves out mostly the lines you met before its floor', () => {
  const [first, second] = ['r12', 'r14'].map((id) => climbing(25, id));
  const floor = first.floorAt(3);
  const finals = (team: RosterEntry[]) => team.map((mon) => mon.finalID);
  assert.notDeepEqual(finals(first.foeTeamAt(floor)), finals(second.foeTeamAt(floor)));
  const drawnAs = (roll: string) => {
    first.rolls = { ...first.rolls, [floor.number]: roll };
    return finals(first.foeTeamAt(floor));
  };
  assert.notDeepEqual(drawnAs('x'), drawnAs('y'));
  const lines = (log: FloorScore[]) => Array.from({ length: 20 }, (_, index) => {
    first.log = log;
    return drawnAs(`m${index}`);
  }).flat().map((id) => evolutionPath(id)[0]);
  const fresh = lines([]);
  const met = [...new Set(fresh)];
  const scored = (at: number, metLines?: number[]): FloorScore => ({ floor: at, kind: 'trainer', room: 'trainer', rival: null, base: 0, team: 0, multiplier: 1, points: 0, ...(metLines ? { lines: metLines } : {}) });
  assert.deepEqual(lines([scored(3, met), scored(4, met)]), fresh, 'lines met on this floor or later do not count');
  assert.deepEqual(lines([scored(2)]), fresh, 'a floor scored before lines were kept counts none');
  const again = lines([scored(2, met)]).filter((line) => met.includes(line)).length;
  assert.ok(again < fresh.length / 2, `${again} of ${fresh.length}`);
});

test('a reroll keeps the promise of the rest it changes: as many rewards, of the same best tier, and only commons where it had only commons', () => {
  const rerolled = (room: RoomKind, keep: (run: TowerRun) => boolean) => {
    const rerolls: RewardTier[][] = [];
    for (let index = 0; rerolls.length < 12 && index < 600; index++) {
      const run = restAfter(index, room);
      if (!keep(run)) continue;
      const count = run.rewards.length;
      run.reroll(5);
      assert.equal(run.rewards.length, count, room);
      rerolls.push(tiersOf(run));
    }
    assert.equal(rerolls.length, 12, room);
    return rerolls;
  };
  assert.ok(rerolled('hideout', () => true).every((tiers) => tiers.includes('epic')));
  assert.ok(rerolled('rest', (run) => !tiersOf(run).includes('epic')).every((tiers) => tiers.includes('rare') || tiers.includes('epic')));
  assert.ok(rerolled('trainer', (run) => tiersOf(run).every((tier) => tier === 'common')).every((tiers) => tiers.every((tier) => tier === 'common')));
});

test('a boss rest never offers Eggs, not even rerolled, while a plain rest may', () => {
  const eggs = (run: TowerRun) => run.rewards.some((reward) => reward.kind === 'egg' || reward.kind === 'goldenEgg');
  const bosses = Array.from({ length: 15 }, (_, index) => restAfter(index, 'boss'));
  assert.ok(bosses.every((run) => !eggs(run)));
  for (const run of bosses) {
    run.reroll(5);
    assert.ok(!eggs(run), run.id);
  }
  assert.ok(Array.from({ length: 30 }, (_, index) => restAfter(index, 'trainer')).some(eggs));
});

test('recruits never bring back a line already in your party', () => {
  for (let index = 0; index < 20; index++) {
    const run = climbing(25, `den${index}`);
    rollUntil(run, 'den');
    run.chooseRoom('den', { at: 2, roster });
    const party = run.party.map((mon) => mon.entry.finalID);
    assert.ok(run.offers.length && run.offers.every((offer) => !party.includes(offer.entry.finalID)), run.id);
  }
});

test('a rival picks its three from the draw of its floor, how many floors you fought and what your party is', () => {
  const run = climbing(null);
  for (let floor = 1; floor < 12; floor++) {
    win(run);
    run.moveOn(4);
  }
  if (run.mustChooseRoom) run.chooseRoom('trainer', { at: 5, roster });
  const team = run.foeTeam();
  assert.ok(team.length > BATTLE_SIZE, `${team.length}`);
  run.foeTeam = () => team;
  const picksOver = (change: (draw: number) => void) =>
    new Set(
      Array.from({ length: 8 }, (_, draw) => {
        change(draw);
        return run.foePicks().join();
      }),
    ).size;
  const { rolls, log, party } = run;
  assert.ok(picksOver((draw) => (run.rolls = { ...rolls, [run.floor]: `draw${draw}` })) > 1, 'the draw of the floor');
  run.rolls = rolls;
  assert.ok(picksOver((draw) => (run.log = log.slice(0, draw + 1))) > 1, 'the floors fought');
  run.log = log;
  const species = party.map((mon) => mon.speciesId);
  const rivals = ['Charizard', 'Blastoise', 'Venusaur', 'Golem', 'Gengar', 'Dragonite', 'Lapras', 'Raichu'].map((name) => speciesIdByName(name) as number);
  assert.ok(
    picksOver((draw) => {
      for (const mon of party) mon.speciesId = rivals[draw];
    }) > 1,
    'your party',
  );
  party.forEach((mon, index) => (mon.speciesId = species[index]));
});

test('an ability you unlocked keeps being yours while the Pokémon only levels up, even one that does nothing in Token Clash', () => {
  const run = soloClimb('Aerodactyl');
  const mon = run.party[0];
  const own = mon.ability;
  assert.deepEqual(give(run, { id: 'p', kind: 'patch', tier: 'epic', fits: [mon.uid], reasons: {} }, { ability: 'unnerve' }), []);
  run.floor = 8;
  give(run, candy(2, mon.uid));
  assert.equal(mon.speciesId, speciesIdByName('Aerodactyl'));
  assert.deepEqual([mon.ability, mon.abilities], ['unnerve', [own, 'unnerve']]);
});
