import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actionsOf, createBattle, publicState, submit, validActions } from './battle.js';
import type { Action, BattleEvent, BattleState } from './battle-types.js';
import type { Weather } from '../../catalog/domain/creatures.js';
import { abilityInfo } from '../../catalog/domain/abilities.js';
import { rng } from '../../shared/domain/random.js';
import { fighterAt } from './engine/state.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let counter = 0;
const mon = (finalID: number, moves: string[], ability?: string): any => ({
  id: `ah${counter++}`,
  finalID,
  baseID: finalID,
  rarity: 'rare',
  level: 50,
  ivs: IV,
  learned: moves,
  moveset: moves,
  ...(ability ? { abilityChoice: ability } : {}),
});
const snorlax = (moves = ['splash']) => mon(143, moves, 'thick-fat');

const duel = (mine: unknown, theirs: unknown, seed = 1) =>
  createBattle({ id: 'hooks', random: rng(seed), sides: [{ trainerId: 'a', name: 'Ana', entries: [mine].flat() as any }, { trainerId: 'b', name: 'Beto', entries: [theirs].flat() as any }] });
const lead = (battle: BattleState, side: number) => fighterAt(battle, { side, slot: 0 });
const use = (battle: BattleState, side: number, key: string): Action => ({ type: 'move', move: lead(battle, side).moves.findIndex((move) => move.key === key) });
const turn = (battle: BattleState, mine: string, theirs: string): BattleEvent[] => {
  submit(battle, 0, use(battle, 0, mine));
  return submit(battle, 1, use(battle, 1, theirs)) ?? [];
};
const damageTo = (events: BattleEvent[], side: number) => events.reduce((sum, event) => sum + (event.type === 'damage' && event.side === side ? event.amount : 0), 0);
const firstMover = (events: BattleEvent[]) => events.find((event) => event.type === 'move')?.['side'];

test('Gastro Acid switches off Levitate, so Earthquake lands', () => {
  const battle = duel(snorlax(['gastro-acid', 'earthquake']), mon(110, ['splash'], 'levitate'));
  assert.equal(damageTo(turn(battle, 'earthquake', 'splash'), 1), 0);
  turn(battle, 'gastro-acid', 'splash');
  assert.ok(damageTo(turn(battle, 'earthquake', 'splash'), 1) > 0);
});

test('Shadow Tag does not trap another Shadow Tag user', () => {
  const battle = duel([mon(202, ['splash'], 'shadow-tag'), snorlax()], mon(202, ['splash'], 'shadow-tag'));
  assert.ok(validActions(battle, 0).some((action) => action.type === 'switch'));
});

test('Damp on the field stops Aftermath from hurting the attacker', () => {
  const knockOut = (ability: string) => {
    const battle = duel(mon(55, ['scratch'], ability), mon(435, ['splash'], 'aftermath'));
    lead(battle, 1).hp = 1;
    return turn(battle, 'scratch', 'splash').filter((event) => event.type === 'hurt' && event.side === 0).length;
  };
  assert.equal(knockOut('damp'), 0);
  assert.equal(knockOut('cloud-nine'), 1);
});

test('Analytic powers up a move used after the target has already moved', () => {
  const hit = (ability: string) => damageTo(turn(duel(mon(462, ['flash-cannon'], ability), mon(135, ['splash'])), 'flash-cannon', 'splash'), 1);
  assert.ok(hit('analytic') > hit('sturdy'));
});

test('Supreme Overlord hits harder for each fainted ally', () => {
  const hit = (fainted: boolean) => {
    const battle = duel([mon(983, ['iron-head'], 'supreme-overlord'), snorlax(), snorlax()], snorlax());
    if (fainted) for (const ally of battle.sides[0].team.slice(1)) Object.assign(ally, { hp: 0, fainted: true });
    return damageTo(turn(battle, 'iron-head', 'splash'), 1);
  };
  const ratio = hit(true) / hit(false);
  assert.ok(ratio > 1.1 && ratio < 1.3, `${ratio}`);
});

test('Future Sight from a Supreme Overlord user that fainted before it landed does not count the user', () => {
  const futureSight = (userFaints: boolean) => {
    const battle = createBattle({ id: 'overlord', random: () => 0.5, sides: [
      { trainerId: 'a', name: 'Ana', entries: [mon(983, ['future-sight', 'splash'], 'supreme-overlord'), snorlax()] },
      { trainerId: 'b', name: 'Beto', entries: [mon(135, ['tackle', 'splash'])] },
    ] });
    turn(battle, 'future-sight', 'splash');
    turn(battle, 'splash', 'splash');
    if (userFaints) lead(battle, 0).hp = 1;
    const events = turn(battle, 'splash', userFaints ? 'tackle' : 'splash');
    return events.find((event) => event.type === 'hurt' && event.cause === 'future');
  };
  const alive = futureSight(false);
  assert.ok(alive?.type === 'hurt' && alive.amount > 0);
  assert.deepEqual(futureSight(true), alive);
});

test('Toxic Debris scatters Toxic Spikes under the attacker when hit by a physical move', () => {
  const battle = duel(snorlax(['tackle']), mon(970, ['splash'], 'toxic-debris'));
  turn(battle, 'tackle', 'splash');
  assert.equal(publicState(battle, null).sides[0].toxicSpikes, 1);
});

test('a hit breaks Illusion and shows the Pokémon behind it', () => {
  const battle = duel(snorlax(['tackle']), [mon(571, ['splash'], 'illusion'), mon(25, ['splash'])]);
  assert.equal(publicState(battle, 0).sides[1].team[0]['name'], 'Pikachu');
  const events = turn(battle, 'tackle', 'splash');
  const broken = events.find((event) => event.type === 'ability' && event.note === 'illusionBroken');
  assert.equal(broken && 'look' in broken ? broken.look?.name : null, 'Zoroark');
});

test('Trace names the ability it copies and shows it on the rival, without giving away a move', () => {
  const battle = duel(mon(282, ['splash'], 'trace'), snorlax(['tackle']));
  const traced = battle.intro.find((event) => event.type === 'ability' && event.side === 0);
  assert.equal(traced && 'copied' in traced ? traced.copied : null, abilityInfo('thick-fat')?.name);
  const rival = publicState(battle, 0).sides[1].team[0];
  assert.equal('abilityInfo' in rival ? rival.abilityInfo?.key : null, 'thick-fat');
  assert.deepEqual('moves' in rival ? rival.moves : null, []);
});

test('Forewarn shows the rival\'s strongest move, not its first one', () => {
  const battle = duel(mon(97, ['splash'], 'forewarn'), snorlax(['splash', 'hyper-beam']));
  const rival = publicState(battle, 0).sides[1].team[0];
  assert.deepEqual('moves' in rival ? rival.moves.map((move) => move.key) : null, ['hyper-beam']);
});

test('an ability handed over by a move is shown to the rival', () => {
  const battle = duel(mon(1, ['worry-seed']), snorlax());
  turn(battle, 'worry-seed', 'splash');
  const rival = publicState(battle, 0).sides[1].team[0];
  assert.equal('abilityInfo' in rival ? rival.abilityInfo?.key : null, 'insomnia');
});

test('a weather speed ability counts the strong and the icy weathers', () => {
  const cases: [number, string, Weather][] = [[3, 'chlorophyll', 'harshsun'], [230, 'swift-swim', 'heavyrain'], [975, 'slush-rush', 'snow'], [975, 'slush-rush', 'hail']];
  for (const [finalID, ability, weather] of cases) {
    const battle = duel(mon(finalID, ['splash'], ability), mon(135, ['splash']));
    battle.field.weather = weather;
    battle.field.weatherTurns = 5;
    assert.equal(firstMover(turn(battle, 'splash', 'splash')), 0, `${ability} in ${weather}`);
  }
});

test('Purifying Salt keeps a major status off its holder', () => {
  const battle = duel(mon(25, ['thunder-wave']), mon(934, ['splash'], 'purifying-salt'));
  turn(battle, 'thunder-wave', 'splash');
  assert.equal(lead(battle, 1).status, null);
});

test('a seat shows no action until it chooses one', () => {
  const battle = duel(snorlax(), snorlax());
  assert.deepEqual(actionsOf(battle, 0), []);
  submit(battle, 0, use(battle, 0, 'splash'));
  assert.deepEqual(actionsOf(battle, 0).map((action) => action.type === 'move' && action.move), [0]);
});
