import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from './battle.js';
import { dexNumber, PERFECT_IVS, speciesData, speciesIdByName } from '../../catalog/domain/creatures.js';
import { rng } from '../../shared/domain/random.js';
import { BATTLE_LEVEL, usableMovepool } from './fighter.js';
import { moveData } from './moves.js';
import { activeOf } from './engine/state.js';
import { LAST_AI_SPECIES, aiLevelOf, aiPicks, aiPool, aiRerollCandidates, aiRerollIndex, aiTeamPool, canAttack, estimateDamage, isAiLevel, pickMoveset } from './ai.js';

const UNKNOWN_SPECIES = 2000;
const MAGIKARP = 129;
const COSMOG = 789;
const BLIPBUG = 824;
const CHARIZARD = 6;
const RATTATA = 19;
const MEWTWO = 150;
const ARIADOS = 168;
const ETERNATUS = 890;
const STRONG_ATTACKS = ['body-slam', 'thunderbolt', 'ice-beam'];

const rosterEntry = (finalID: number, learned: string[] = []): any => ({ id: `entry-${finalID}`, finalID, baseID: finalID, rarity: 'rare', shiny: false, level: 100, ivs: PERFECT_IVS, learned });
const fighterEntry = (id: string, finalID: number, moves: string[]): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: PERFECT_IVS, learned: moves, moveset: moves });
const duel = (first: any[], second: any[]) => createBattle({ id: 'duel', random: rng(1), sides: [{ trainerId: 'ai:a', name: 'A', entries: first }, { trainerId: 'ai:b', name: 'B', entries: second }] });
const steadyDice = () => 0.5;

const leftOutByHard = (learned: string[], species = UNKNOWN_SPECIES): string[] => {
  const kept = pickMoveset(rosterEntry(species, learned), 'hard', steadyDice);
  return usableMovepool(rosterEntry(species, learned)).filter((move) => !kept.includes(move));
};

test('only the AI levels name an AI trainer', () => {
  assert.equal(isAiLevel('hard'), true);
  assert.equal(isAiLevel('expert'), false);
  assert.equal(aiLevelOf('ai:veryhard#2'), 'veryhard');
  assert.equal(aiLevelOf('ai:expert'), null);
  assert.equal(aiLevelOf('xx:hard'), null);
});

test('the AI pool holds every species from the first to the last of the Pokédex, regional forms included', () => {
  const pool = aiPool();
  assert.deepEqual([...new Set(pool.map(dexNumber))].sort((a, b) => a - b), Array.from({ length: LAST_AI_SPECIES }, (_, index) => index + 1));
  assert.ok(pool.includes(speciesIdByName('Meowth de Alola') as number));
});

test('a species can attack only with two moves that always deal damage', () => {
  assert.equal(canAttack(CHARIZARD), true);
  assert.equal(canAttack(BLIPBUG), true, 'Struggle Bug and Infestation are just enough');
  assert.equal(canAttack(COSMOG), false, 'Splash and Teleport are two moves, but neither deals damage');
});

test('a damage estimate knows every ability that absorbs a type', () => {
  const absorbed: [ability: string, move: string][] = [
    ['levitate', 'earthquake'],
    ['volt-absorb', 'thunderbolt'],
    ['lightning-rod', 'thunderbolt'],
    ['motor-drive', 'thunderbolt'],
    ['water-absorb', 'surf'],
    ['storm-drain', 'surf'],
    ['dry-skin', 'surf'],
    ['flash-fire', 'flamethrower'],
    ['sap-sipper', 'energy-ball'],
  ];
  for (const [ability, move] of absorbed) {
    const battle = duel([fighterEntry('attacker', 143, ['tackle'])], [fighterEntry('target', 143, ['tackle'])]);
    const target = activeOf(battle, 1);
    target.ability = ability;
    assert.equal(estimateDamage(battle, activeOf(battle, 0), target, moveData(move)), 0, `${ability} against ${move}`);
    assert.ok(estimateDamage(battle, activeOf(battle, 0), target, moveData(move), false) > 0, `${move} without knowing ${ability}`);
  }
});

test('a hard AI keeps the status move it values most next to its three attacks', () => {
  for (const setup of ['swords-dance', 'nasty-plot', 'agility'])
    assert.deepEqual(leftOutByHard([setup, 'recover', ...STRONG_ATTACKS]), ['recover'], `${setup} beats healing`);
  assert.deepEqual(leftOutByHard(['growl', 'recover', ...STRONG_ATTACKS]), ['growl'], 'lowering the rival Attack is no setup');
  assert.deepEqual(leftOutByHard(['swagger', 'recover', ...STRONG_ATTACKS]), ['swagger'], 'raising the rival Attack is no setup');
  assert.deepEqual(leftOutByHard(['recover', 'hypnosis', ...STRONG_ATTACKS]), ['recover'], 'sleep beats healing');
  assert.deepEqual(leftOutByHard(['reflect', 'poison-powder', ...STRONG_ATTACKS]), ['poison-powder'], 'a screen beats a plain poison');
  assert.deepEqual(leftOutByHard(['confuse-ray', 'poison-powder', ...STRONG_ATTACKS]), ['confuse-ray'], 'confusion loses to poison');
  assert.deepEqual(leftOutByHard(['leech-seed', 'reflect', ...STRONG_ATTACKS]), ['leech-seed'], 'a screen beats Leech Seed');
  assert.deepEqual(leftOutByHard(['leech-seed', 'confuse-ray', ...STRONG_ATTACKS]), ['confuse-ray'], 'Leech Seed beats confusion');
  assert.deepEqual(leftOutByHard(['splash', 'confuse-ray', ...STRONG_ATTACKS]), ['splash'], 'confusion beats a move that does nothing');
});

test('a hard AI weighs a status move against a weak attack of a new type', () => {
  assert.deepEqual(leftOutByHard(['recover', 'ember', ...STRONG_ATTACKS]), ['ember'], 'healing beats it');
  assert.deepEqual(leftOutByHard(['leech-seed', 'ember', ...STRONG_ATTACKS]), ['leech-seed'], 'Leech Seed loses to it');
  assert.deepEqual(leftOutByHard(['growl', 'ember', ...STRONG_ATTACKS]), ['growl'], 'lowering the rival Attack is worth little');
});

test('a hard AI sets rain only for a Water type', () => {
  assert.deepEqual(leftOutByHard(['rain-dance', 'sunny-day', 'poison-powder'], MAGIKARP), ['splash', 'sunny-day', 'poison-powder']);
  assert.deepEqual(leftOutByHard(['rain-dance', 'poison-powder', ...STRONG_ATTACKS]), ['rain-dance']);
});

test('a trained AI keeps a movepool of four or fewer whole, even with no attack in it', () => {
  const learned = ['recover', 'swords-dance', 'hypnosis', 'reflect'];
  for (const difficulty of ['hard', 'veryhard'] as const) {
    assert.deepEqual(pickMoveset(rosterEntry(UNKNOWN_SPECIES, learned), difficulty, steadyDice).sort(), [...learned].sort(), difficulty);
    assert.deepEqual(pickMoveset(rosterEntry(UNKNOWN_SPECIES, learned.slice(1)), difficulty, steadyDice).sort(), learned.slice(1).sort(), difficulty);
  }
});

test('a hard AI takes one status move and a very hard AI two, once two attacks are in', () => {
  const learned = ['dragon-dance', 'hypnosis', 'recover', 'body-slam', 'thunderbolt', 'ember'];
  assert.deepEqual(pickMoveset(rosterEntry(UNKNOWN_SPECIES, learned), 'hard', steadyDice), ['body-slam', 'thunderbolt', 'dragon-dance', 'ember']);
  assert.deepEqual(pickMoveset(rosterEntry(UNKNOWN_SPECIES, learned), 'veryhard', steadyDice), ['body-slam', 'thunderbolt', 'dragon-dance', 'hypnosis']);
});

test('a hard AI spreads its attacks over types that no status move counts as covered', () => {
  const learned = ['thunderbolt', 'ice-beam', 'shell-smash', 'tackle', 'ember'];
  assert.deepEqual(pickMoveset(rosterEntry(UNKNOWN_SPECIES, learned), 'hard', steadyDice), ['thunderbolt', 'ice-beam', 'shell-smash', 'tackle']);
});

test('a hard AI keeps two slots for attacks that always deal damage', () => {
  const withSetup = ['focus-punch', 'dream-eater', 'dragon-dance', 'tackle', 'ember'];
  assert.deepEqual(pickMoveset(rosterEntry(UNKNOWN_SPECIES, withSetup), 'hard', steadyDice), ['focus-punch', 'dream-eater', 'tackle', 'ember']);
  const situational = ['focus-punch', 'dream-eater', 'sucker-punch', 'tackle', 'ember'];
  assert.deepEqual(pickMoveset(rosterEntry(UNKNOWN_SPECIES, situational), 'hard', steadyDice), ['focus-punch', 'dream-eater', 'tackle', 'ember']);
});

test('a hard AI never repeats a move, and still takes moves with no fixed power', () => {
  const learned = ['dragon-dance', 'hypnosis', 'recover', 'body-slam', 'thunderbolt', 'ember'];
  const moves = pickMoveset(rosterEntry(UNKNOWN_SPECIES, learned), 'hard', steadyDice);
  assert.equal(new Set(moves).size, moves.length);
  assert.deepEqual(pickMoveset(rosterEntry(UNKNOWN_SPECIES, ['tackle', 'ember', 'flail', 'low-kick', 'gyro-ball']), 'hard', steadyDice), ['tackle', 'ember', 'flail', 'low-kick']);
});

test('a hard AI with a single sure attack takes no status move', () => {
  assert.deepEqual(pickMoveset(rosterEntry(UNKNOWN_SPECIES, ['tackle', 'recover', 'swords-dance', 'hypnosis', 'reflect']), 'hard', steadyDice), ['tackle']);
});

const rollsOnPool = (pool: number[], picks: number[], fallback = picks.at(-1)) => {
  let call = 0;
  return () => ((picks[call++] ?? fallback) + 0.5) / pool.length;
};

test('the reroll offers three fresh entries of species the party does not have', () => {
  const pool = aiTeamPool('easy');
  const own = [rosterEntry(pool[0])];
  const candidates = aiRerollCandidates(own, rollsOnPool(pool, [0, pool.indexOf(ARIADOS), pool.indexOf(ETERNATUS), pool.indexOf(MEWTWO), 3, 4]));
  const fresh = (finalID: number, index: number, rarity: string) => ({ id: `ai-${index}-${finalID}`, finalID, baseID: finalID, rarity, shiny: false, level: BATTLE_LEVEL, ivs: PERFECT_IVS, learned: [] });
  assert.deepEqual(candidates, [fresh(ARIADOS, 6, 'uncommon'), fresh(ETERNATUS, 7, 'legendary'), fresh(MEWTWO, 8, 'legendary')]);
});

test('the reroll gives up after sixty rolls that only find species the party has', () => {
  const pool = aiTeamPool('easy');
  const own = [rosterEntry(pool[0])];
  const ownedRolls = (count: number) => Array.from({ length: count }, () => 0);
  assert.deepEqual(aiRerollCandidates(own, rollsOnPool(pool, [...ownedRolls(60), 1, 2, 3])), []);
  assert.deepEqual(aiRerollCandidates(own, rollsOnPool(pool, [...ownedRolls(59), 1], 0)).map((entry) => entry.finalID), [pool[1]]);
});

test('an easy or mid AI rerolls the member its dice pick, and a harder one the first of its weakest', () => {
  const own = [rosterEntry(CHARIZARD), rosterEntry(RATTATA), rosterEntry(RATTATA), rosterEntry(MEWTWO)];
  for (const difficulty of ['easy', 'mid'] as const) assert.equal(aiRerollIndex({ difficulty, own, random: () => 0.99 }), 3, difficulty);
  for (const difficulty of ['hard', 'veryhard', 'skynet'] as const) assert.equal(aiRerollIndex({ difficulty, own, random: () => 0.99 }), 1, difficulty);
});

test('a very hard AI picks the Pokémon it knows nothing about last', () => {
  const own = [rosterEntry(UNKNOWN_SPECIES), rosterEntry(RATTATA), rosterEntry(CHARIZARD)];
  assert.deepEqual(aiPicks({ difficulty: 'veryhard', own, random: () => 0 }), [2, 1, 0]);
});

test('the AI pool lists the strongest species first, and the lower dex number first among equals', () => {
  const pool = aiTeamPool('easy');
  const strength = (id: number) => speciesData(id).stats.reduce((total, stat) => total + stat, 0);
  for (let index = 1; index < pool.length; index++) {
    const [before, after] = [pool[index - 1], pool[index]];
    assert.ok(strength(before) > strength(after) || (strength(before) === strength(after) && before < after), `#${before} before #${after}`);
  }
});
