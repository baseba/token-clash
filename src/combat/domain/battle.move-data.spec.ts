import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choices, createBattle, STRUGGLE_MOVE, submit, validActions } from './battle.js';
import type { Action, BattleEvent, BattleState } from './battle-types.js';
import { rng } from '../../shared/domain/random.js';
import { fighterAt } from './engine/state.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let counter = 0;
const mon = (finalID: number, moves: string[], extra: object = {}): any => ({ id: `md${counter++}`, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves, ...extra });
const snorlax = (moves = ['splash']) => mon(143, moves, { abilityChoice: 'thick-fat' });
const machamp = (moves: string[]) => mon(68, moves, { abilityChoice: 'no-guard' });

const duel = (mine: unknown, theirs: unknown, seed = 1) =>
  createBattle({ id: 'move-data', random: rng(seed), sides: [{ trainerId: 'a', name: 'Ana', entries: [mine].flat() as any }, { trainerId: 'b', name: 'Beto', entries: [theirs].flat() as any }] });
const lead = (battle: BattleState, side: number) => fighterAt(battle, { side, slot: 0 });
const use = (battle: BattleState, side: number, key: string): Action => ({ type: 'move', move: lead(battle, side).moves.findIndex((move) => move.key === key) });
const turn = (battle: BattleState, mine: string, theirs: string): BattleEvent[] => {
  submit(battle, 0, use(battle, 0, mine));
  return submit(battle, 1, use(battle, 1, theirs)) ?? [];
};
const damageTo = (events: BattleEvent[], side: number) => events.reduce((sum, event) => sum + (event.type === 'damage' && event.side === side ? event.amount : 0), 0);
const canSwitch = (battle: BattleState, side: number) => validActions(battle, side).some((action) => action.type === 'switch');

test('Moongeist Beam and Photon Geyser hit through an ability that softens special hits, unlike Shadow Ball', () => {
  const hit = (move: string, ability: string) => damageTo(turn(duel(mon(94, [move]), mon(873, ['splash'], { abilityChoice: ability })), move, 'splash'), 1);
  for (const move of ['moongeist-beam', 'photon-geyser']) assert.equal(hit(move, 'ice-scales'), hit(move, 'shield-dust'), move);
  assert.ok(hit('shadow-ball', 'ice-scales') < hit('shadow-ball', 'shield-dust'));
});

test('Triple Axel checks its accuracy on every kick, so some uses stop early', () => {
  const counts = new Set<number>();
  for (let seed = 1; seed <= 40; seed++) {
    const events = turn(duel(mon(473, ['triple-axel']), snorlax(), seed), 'triple-axel', 'splash');
    for (const event of events) if (event.type === 'hits') counts.add(event.count);
  }
  assert.ok(counts.has(1) || counts.has(2), [...counts].join());
});

test('Grassy Terrain halves Magnitude against a grounded target', () => {
  const magnitude = (terrain: string | null) => {
    const battle = duel(mon(76, ['magnitude']), snorlax());
    battle.field.terrain = terrain;
    battle.field.terrainTurns = terrain ? 5 : 0;
    return damageTo(turn(battle, 'magnitude', 'splash'), 1);
  };
  assert.ok(magnitude('grassy') < magnitude(null) * 0.6);
});

test('Raging Fury locks its user in for the next turns', () => {
  const battle = duel(machamp(['raging-fury', 'splash']), snorlax());
  turn(battle, 'raging-fury', 'splash');
  assert.deepEqual(validActions(battle, 0), [use(battle, 0, 'raging-fury')]);
});

test('binding moves hold the target in place', () => {
  for (const move of ['whirlpool', 'sand-tomb', 'clamp', 'magma-storm', 'thunder-cage']) {
    const battle = duel(machamp([move]), [snorlax(), snorlax()]);
    turn(battle, move, 'splash');
    assert.equal(canSwitch(battle, 1), false, move);
  }
});

test('trapping moves keep the target from switching out', () => {
  for (const move of ['jaw-lock', 'anchor-shot', 'spirit-shackle', 'thousand-waves']) {
    const battle = duel(machamp([move]), [mon(80, ['splash']), snorlax()]);
    turn(battle, move, 'splash');
    assert.equal(canSwitch(battle, 1), false, move);
  }
});

test('Flip Turn sends its user back to the bench', () => {
  const battle = duel([mon(130, ['flip-turn']), snorlax()], snorlax());
  const events = turn(battle, 'flip-turn', 'splash');
  assert.ok(events.some((event) => event.type === 'switchOut' && event.side === 0));
  assert.equal(lead(battle, 0).speciesId, 143);
});

test('Circle Throw drags the target out for one of its bench', () => {
  const battle = duel(machamp(['circle-throw']), [snorlax(), mon(25, ['splash'])]);
  const events = turn(battle, 'circle-throw', 'splash');
  assert.ok(events.some((event) => event.type === 'dragged' && event.side === 1));
  assert.equal(lead(battle, 1).speciesId, 25);
});

test('Chip Away ignores raised Defense and Psystrike hits Defense instead of Special Defense', () => {
  const hit = (move: string, boosts: object) => {
    const battle = duel(mon(150, [move]), snorlax());
    Object.assign(lead(battle, 1).boosts, boosts);
    return damageTo(turn(battle, move, 'splash'), 1);
  };
  assert.equal(hit('chip-away', { def: 6 }), hit('chip-away', {}));
  assert.ok(hit('tackle', { def: 6 }) < hit('tackle', {}));
  assert.equal(hit('psystrike', { sdef: 6 }), hit('psystrike', {}));
  assert.ok(hit('psystrike', { def: 6 }) < hit('psystrike', {}));
});

test('Double Shock needs an Electric-type user, which loses that type after using it', () => {
  const battle = duel(mon(25, ['double-shock', 'splash']), snorlax());
  assert.ok(validActions(battle, 0).some((action) => action.type === 'move' && action.move === 0));
  turn(battle, 'double-shock', 'splash');
  assert.ok(!lead(battle, 0).types.includes('electric'));
  assert.ok(!validActions(battle, 0).some((action) => action.type === 'move' && action.move === 0));
});

test('a Pokémon out of PP struggles: a typeless physical contact attack on the rival', () => {
  const battle = duel(mon(25, ['tackle']), mon(445, ['splash'], { abilityChoice: 'rough-skin' }));
  lead(battle, 0).pp.tackle = 0;
  assert.deepEqual(validActions(battle, 0), [{ type: 'move', move: STRUGGLE_MOVE }]);
  submit(battle, 0, { type: 'move', move: STRUGGLE_MOVE });
  const events = submit(battle, 1, use(battle, 1, 'splash')) ?? [];
  const struggle = events.find((event) => event.type === 'move' && event.side === 0);
  assert.deepEqual(struggle && { ...struggle, why: undefined }, {
    type: 'move',
    side: 0,
    name: lead(battle, 0).name,
    move: 'Forcejeo',
    moveType: null,
    key: 'struggle',
    category: 'physical',
    target: 'foe',
    flags: ['contact'],
    kind: 'attack',
    why: undefined,
  });
  assert.ok(damageTo(events, 1) > 0);
});

test('in doubles, Struggle hits a random foe and is not drawn in by Follow Me', () => {
  const party = (first: unknown) => [first, mon(143, ['splash']), mon(143, ['splash']), mon(143, ['splash'])];
  const battle = createBattle({ id: 'struggle', slots: 2, random: rng(1), sides: [
    { trainerId: 'a', name: 'Ana', entries: party(mon(143, ['tackle'])) as any },
    { trainerId: 'b', name: 'Beto', entries: party(mon(35, ['follow-me'])) as any },
  ] });
  fighterAt(battle, { side: 0, slot: 0 }).pp.tackle = 0;
  submit(battle, 0, ...choices(battle, 0).map((choice) => choice.actions[0]));
  const events = submit(battle, 1, ...choices(battle, 1).map((choice) => choice.actions[0])) ?? [];
  assert.ok(events.some((event) => event.type === 'damage' && event.side === 1 && event.slot === 1));
});

test('Thousand Arrows hits a Flying-type and brings it down for Earthquake', () => {
  const battle = duel(mon(718, ['thousand-arrows', 'earthquake']), mon(18, ['splash']));
  assert.ok(damageTo(turn(battle, 'thousand-arrows', 'splash'), 1) > 0);
  assert.ok(damageTo(turn(battle, 'earthquake', 'splash'), 1) > 0);
});

test('Thousand Arrows hits a Pokémon lifted by Magnet Rise with its full type matchup', () => {
  const battle = duel(mon(718, ['thousand-arrows']), mon(462, ['splash']));
  lead(battle, 1).volatiles.magnetRise = { turns: 5 };
  const hit = turn(battle, 'thousand-arrows', 'splash').find((event) => event.type === 'damage' && event.side === 1);
  assert.equal(hit?.type === 'damage' && hit.eff, 4);
});

test('Smack Down brings a Flying-type down for Earthquake', () => {
  const battle = duel(mon(76, ['smack-down', 'earthquake']), mon(18, ['splash']));
  turn(battle, 'smack-down', 'splash');
  assert.ok(damageTo(turn(battle, 'earthquake', 'splash'), 1) > 0);
});

test('Defense Curl doubles the power of the Rollout that follows', () => {
  const rollout = (first: string) => {
    const battle = duel(mon(76, ['defense-curl', 'splash', 'rollout']), snorlax(), 2);
    turn(battle, first, 'splash');
    return damageTo(turn(battle, 'rollout', 'splash'), 1);
  };
  assert.ok(rollout('defense-curl') > rollout('splash') * 1.5);
});

test('Clanging Scales lowers its user\'s Defense', () => {
  const battle = duel(mon(784, ['clanging-scales']), snorlax());
  const events = turn(battle, 'clanging-scales', 'splash');
  assert.ok(events.some((event) => event.type === 'boost' && event.side === 0 && event.stat === 'def' && event.by === -1));
});

test('Revelation Dance takes its user\'s first type', () => {
  const battle = duel(mon(6, ['revelation-dance']), snorlax());
  const events = turn(battle, 'revelation-dance', 'splash');
  assert.ok(events.some((event) => event.type === 'move' && event.side === 0 && event.moveType === 'fire'));
});

test('Electric Terrain set by a move covers the field', () => {
  const battle = duel(mon(25, ['electric-terrain']), snorlax());
  turn(battle, 'electric-terrain', 'splash');
  assert.equal(battle.field.terrain, 'electric');
});
