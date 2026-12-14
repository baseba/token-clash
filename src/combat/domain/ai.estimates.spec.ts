import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from './battle.js';
import { PERFECT_IVS } from '../../catalog/domain/creatures.js';
import { rng } from '../../shared/domain/random.js';
import { moveData } from './moves.js';
import { activeOf } from './engine/state.js';
import { beliefOf, estimateDamage } from './ai.js';

const UNKNOWN_SPECIES = 2000;
const SNORLAX = 143;
const GENGAR = 94;
const DITTO = 132;
const ZOROARK = 571;
const PORYGON_Z = 474;
const DRAGAPULT = 887;
const CLEFABLE = 36;

const fighterEntry = (id: string, finalID: number, moves: string[], extra: Record<string, unknown> = {}): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: PERFECT_IVS, learned: moves, moveset: moves, ...extra });
const duel = (first: any[], second: any[]) => createBattle({ id: 'duel', random: rng(1), sides: [{ trainerId: 'ai:a', name: 'A', entries: first }, { trainerId: 'ai:b', name: 'B', entries: second }] });
const snorlaxDuel = (attackerSpecies = SNORLAX, moves = ['tackle']) => duel([fighterEntry('attacker', attackerSpecies, moves)], [fighterEntry('target', SNORLAX, ['tackle'])]);

test('the AI sees a rival in disguise with the types of its disguise', () => {
  const battle = duel([fighterEntry('mine', SNORLAX, ['tackle'])], [fighterEntry('zoroark', ZOROARK, ['night-daze'])]);
  const zoroark = activeOf(battle, 1);
  const snorlaxLook = { name: 'Snorlax', speciesName: 'Snorlax', gender: null, sprite: String(SNORLAX), floats: false, types: ['normal'], shiny: false, rarity: 'rare' as const };
  zoroark.seen = true;
  zoroark.seenAs = { ...snorlaxLook, types: ['dark'] };
  zoroark.volatiles.illusion = snorlaxLook;
  assert.deepEqual(beliefOf(battle, 0).sides[1].team[0].types, ['normal']);
});

test('the AI believes a transformed rival has the moves it copied', () => {
  const battle = duel([fighterEntry('ditto', DITTO, ['transform'])], [fighterEntry('snorlax', SNORLAX, ['tackle'])]);
  const ditto = activeOf(battle, 0);
  const copied = activeOf(battle, 1).moves;
  ditto.seen = true;
  ditto.moves = copied;
  ditto.volatiles.transformed = { types: ['normal'], stats: { ...ditto.stats }, moves: copied, sprite: ditto.sprite, floats: false, pp: { ...ditto.pp } };
  assert.deepEqual(beliefOf(battle, 1).sides[0].team[0].moves.map((move) => move.key), ['tackle']);
});

test('the AI believes an unknown species keeps the stats it shows and charges no move it cannot guess', () => {
  const battle = duel([fighterEntry('mine', SNORLAX, ['tackle'])], [fighterEntry('stranger', UNKNOWN_SPECIES, ['solar-beam', 'tackle'])]);
  const stranger = activeOf(battle, 1);
  stranger.seen = true;
  stranger.volatiles.charging = 0;
  const believed = beliefOf(battle, 0).sides[1].team[0];
  assert.deepEqual(believed.stats, stranger.stats);
  assert.deepEqual(believed.moves, []);
  assert.equal(believed.volatiles.charging, undefined);
});

test('the belief keeps the moves already chosen this turn, on the fighters it believes in', () => {
  const battle = duel([fighterEntry('mine', SNORLAX, ['tackle'])], [fighterEntry('theirs', GENGAR, ['shadow-ball'])]);
  const mine = activeOf(battle, 0);
  const theirs = activeOf(battle, 1);
  battle.chosen.set(mine, mine.moves[0]);
  battle.chosen.set(theirs, theirs.moves[0]);
  const belief = beliefOf(battle, 0);
  assert.equal(belief.chosen.get(belief.sides[0].team[0])?.key, 'tackle');
  assert.equal(belief.chosen.get(belief.sides[1].team[0])?.key, 'shadow-ball');
});

test('a status move or no move at all estimates no damage', () => {
  const battle = snorlaxDuel();
  assert.equal(estimateDamage(battle, activeOf(battle, 0), activeOf(battle, 1), moveData('toxic')), 0);
  assert.equal(estimateDamage(battle, activeOf(battle, 0), activeOf(battle, 1), undefined), 0);
});

test('fixed damage estimates its number, or the level of the attacker, and nothing against an immune type', () => {
  const battle = duel([fighterEntry('attacker', SNORLAX, ['tackle'])], [fighterEntry('target', SNORLAX, ['tackle']), fighterEntry('ghost', GENGAR, ['tackle'])]);
  const attacker = activeOf(battle, 0);
  const target = activeOf(battle, 1);
  assert.equal(estimateDamage(battle, attacker, target, moveData('dragon-rage')), 40);
  assert.equal(estimateDamage(battle, attacker, target, moveData('seismic-toss')), attacker.level);
  assert.equal(estimateDamage(battle, attacker, battle.sides[1].team[1], moveData('seismic-toss')), 0);
});

test('a one-hit knock out estimates its odds on the target HP, and nothing against a higher level', () => {
  const battle = snorlaxDuel();
  const attacker = activeOf(battle, 0);
  const target = activeOf(battle, 1);
  assert.equal(estimateDamage(battle, attacker, target, moveData('fissure')), target.hp * 0.3);
  target.level = attacker.level + 1;
  assert.equal(estimateDamage(battle, attacker, target, moveData('fissure')), 0);
});

test('Adaptability turns the same-type bonus from one and a half to double', () => {
  const battle = snorlaxDuel(PORYGON_Z, ['tri-attack']);
  const attacker = activeOf(battle, 0);
  const target = activeOf(battle, 1);
  attacker.ability = 'no-guard';
  const plain = estimateDamage(battle, attacker, target, moveData('tri-attack'));
  attacker.ability = 'adaptability';
  const adapted = estimateDamage(battle, attacker, target, moveData('tri-attack'));
  assert.ok(Math.abs(adapted - (plain / 1.5) * 2) < 1e-9, `${adapted} against ${plain}`);
});

test('sun and rain weigh Water and Fire moves in the estimate', () => {
  const battle = snorlaxDuel();
  const attacker = activeOf(battle, 0);
  const target = activeOf(battle, 1);
  const estimate = (move: string) => estimateDamage(battle, attacker, target, moveData(move));
  battle.field.weather = null;
  const [water, fire] = [estimate('surf'), estimate('flamethrower')];
  battle.field.weather = 'sun';
  assert.equal(estimate('surf'), water * 0.5);
  assert.equal(estimate('flamethrower'), fire * 1.5);
  battle.field.weather = 'rain';
  assert.equal(estimate('surf'), water * 1.5);
  assert.equal(estimate('flamethrower'), fire * 0.5);
});

test('Dragon Darts estimates one dart on a foe when the other dart can hit its partner, and both darts otherwise', () => {
  const darts = moveData('dragon-darts');
  const oneDart = { ...darts, multihit: undefined };
  const besides = (partner: number) =>
    createBattle({
      id: 'darts',
      slots: 2,
      random: rng(1),
      sides: [
        { trainerId: 'ai:a', name: 'A', entries: [fighterEntry('thrower', DRAGAPULT, ['dragon-darts']), fighterEntry('ally', SNORLAX, ['tackle'])] },
        { trainerId: 'ai:b', name: 'B', entries: [fighterEntry('target', SNORLAX, ['tackle']), fighterEntry('partner', partner, ['tackle'])] },
      ],
    });
  const onTarget = (battle: ReturnType<typeof besides>, move = darts) => estimateDamage(battle, activeOf(battle, 0), activeOf(battle, 1), move);
  const alone = snorlaxDuel(DRAGAPULT, ['dragon-darts']);
  const bothDarts = onTarget(alone);
  assert.ok(bothDarts > onTarget(alone, oneDart));

  assert.equal(onTarget(besides(SNORLAX)), onTarget(alone, oneDart), 'one dart for each Snorlax');
  assert.equal(onTarget(besides(CLEFABLE)), bothDarts, 'a Fairy type is immune, so its partner takes both');
  const partnerDown = besides(SNORLAX);
  partnerDown.sides[1].team[1].hp = 0;
  assert.equal(onTarget(partnerDown), bothDarts);

  const waiting = besides(SNORLAX);
  waiting.sides[1].team.push({ ...waiting.sides[1].team[1] });
  assert.equal(estimateDamage(waiting, activeOf(waiting, 0), waiting.sides[1].team[2], darts), bothDarts, 'nobody knows yet who a fighter on the bench would come in beside');

  const doubleKick = moveData('double-kick');
  assert.equal(onTarget(besides(SNORLAX), doubleKick), onTarget(alone, doubleKick), 'any other move lands all its hits on its target');

  const benched = duel([fighterEntry('thrower', DRAGAPULT, ['dragon-darts'])], [fighterEntry('target', SNORLAX, ['tackle']), fighterEntry('benched', SNORLAX, ['tackle'])]);
  assert.equal(estimateDamage(benched, activeOf(benched, 0), benched.sides[1].team[1], darts), bothDarts, 'with one fighter a side there is no partner to split with');
});
