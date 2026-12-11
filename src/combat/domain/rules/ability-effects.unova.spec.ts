import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERFECT_IVS } from '../../../catalog/domain/creatures.js';
import { type Action, type BattleEvent, type BattleFighter, type BattleState, createBattle, submit } from '../battle.js';
import { fighterAt } from '../engine/state.js';

let entryCount = 0;
const pokemon = (finalID: number, ability: string, moves: string[] = ['splash']): any => ({
  id: `unova-${entryCount++}`,
  finalID,
  baseID: finalID,
  rarity: 'rare',
  level: 50,
  ivs: PERFECT_IVS,
  abilityChoice: ability,
  learned: moves,
  moveset: moves,
});
const snorlax = (moves: string[] = ['splash']) => pokemon(143, 'gluttony', moves);

function battleOf(ours: any, theirs: any, random: () => number = () => 0.5): BattleState {
  return createBattle({ id: 'unova', random, sides: [{ trainerId: 'a', name: 'Ana', entries: [ours].flat() }, { trainerId: 'b', name: 'Beto', entries: [theirs].flat() }] });
}

const activeOn = (battle: BattleState, side: number) => fighterAt(battle, { side, slot: 0 });

function use(battle: BattleState, side: number, key: string): Action {
  const moveIndex = activeOn(battle, side).moves.findIndex((known) => known.key === key);
  assert.ok(moveIndex >= 0, `side ${side} does not know ${key}`);
  return { type: 'move', move: moveIndex };
}

function play(battle: BattleState, ours: Action | string, theirs: Action | string = 'splash'): BattleEvent[] {
  submit(battle, 0, typeof ours === 'string' ? use(battle, 0, ours) : ours);
  return submit(battle, 1, typeof theirs === 'string' ? use(battle, 1, theirs) : theirs) ?? [];
}

const eventsOn = (events: BattleEvent[], type: BattleEvent['type'], side: number): any[] => events.filter((event: any) => event.type === type && event.side === side);
const damageTo = (events: BattleEvent[], side: number) => eventsOn(events, 'damage', side).reduce((total, event) => total + event.amount, 0);
const movingSides = (events: BattleEvent[]) => events.filter((event: any) => event.type === 'move').map((event: any) => event.side);
const shareOf = (maximum: number, share: number) => Math.max(1, Math.floor(maximum * share));

function damageOf({ move, attackerAbility = 'gluttony', defender = 143, weather = null }: { move: string; attackerAbility?: string; defender?: number; weather?: 'sand' | null }): number {
  const battle = battleOf(snorlax([move]), pokemon(defender, 'gluttony'));
  activeOn(battle, 0).ability = attackerAbility;
  activeOn(battle, 1).ability = 'gluttony';
  battle.field.weather = weather;
  battle.field.weatherTurns = 5;
  return damageTo(play(battle, move), 1);
}

function moodyTurn(prepare: (moody: BattleFighter) => void = () => {}) {
  const battle = battleOf(snorlax(), snorlax());
  const moody = activeOn(battle, 0);
  moody.ability = 'moody';
  prepare(moody);
  const shown = eventsOn(play(battle, 'splash'), 'ability', 0).length;
  return { boosts: { atk: moody.boosts.atk, def: moody.boosts.def, satk: moody.boosts.satk, sdef: moody.boosts.sdef, spd: moody.boosts.spd }, shown };
}

test('Moody sharply raises one stat and lowers another at the end of each turn, out loud', () => {
  assert.deepEqual(moodyTurn(), { boosts: { atk: 0, def: 0, satk: 2, sdef: -1, spd: 0 }, shown: 1 });
});

test('Moody only raises a stat below the top stage and only lowers a different one above the bottom stage', () => {
  const maxedSpecialAttack = moodyTurn((moody) => {
    moody.boosts.satk = 6;
  });
  assert.deepEqual(maxedSpecialAttack.boosts, { atk: 0, def: 0, satk: 5, sdef: 2, spd: 0 });

  const bottomedSpecialDefense = moodyTurn((moody) => {
    moody.boosts.sdef = -6;
  });
  assert.deepEqual(bottomedSpecialDefense.boosts, { atk: 0, def: -1, satk: 2, sdef: -6, spd: 0 });
});

test('Moody does nothing when every stat is already at the top stage', () => {
  const maxed = { atk: 6, def: 6, satk: 6, sdef: 6, spd: 6 };
  assert.deepEqual(
    moodyTurn((moody) => Object.assign(moody.boosts, maxed)),
    { boosts: maxed, shown: 0 },
  );
});

for (const [setter, setterAbility, weather] of [[248, 'sand-stream', 'sand'], [460, 'snow-warning', 'hail']] as const) {
  test(`Overcoat keeps off the damage of ${weather}`, () => {
    const hpAfterTurn = (ability: string) => {
      const battle = battleOf(snorlax(), pokemon(setter, setterAbility));
      assert.equal(battle.field.weather, weather);
      const exposed = activeOn(battle, 0);
      exposed.ability = ability;
      play(battle, 'splash');
      return exposed.stats.hp - exposed.hp;
    };
    assert.equal(hpAfterTurn('overcoat'), 0);
    assert.ok(hpAfterTurn('gluttony') > 0);
  });
}

test('Poison Touch poisons the target of a contact move three times in ten, out loud', () => {
  const touched = (roll: number, move = 'tackle') => {
    const battle = battleOf(snorlax([move]), snorlax(), () => roll);
    activeOn(battle, 0).ability = 'poison-touch';
    const events = play(battle, move);
    return { status: activeOn(battle, 1).status?.kind ?? null, shown: eventsOn(events, 'ability', 0).length };
  };
  assert.deepEqual(touched(0.1), { status: 'psn', shown: 1 });
  assert.deepEqual(touched(0.3), { status: null, shown: 0 });
  assert.deepEqual(touched(0.1, 'swift'), { status: null, shown: 0 });
});

test('Regenerator quietly restores a third of the HP when the Pokémon leaves the field', () => {
  const battle = battleOf([snorlax(), snorlax()], snorlax());
  const leaving = activeOn(battle, 0);
  leaving.ability = 'regenerator';
  leaving.hp = Math.floor(leaving.stats.hp / 2);
  const events = play(battle, { type: 'switch', to: 1 });
  assert.equal(leaving.hp, Math.floor(leaving.stats.hp / 2) + shareOf(leaving.stats.hp, 1 / 3));
  assert.deepEqual(eventsOn(events, 'heal', 0).map((event) => event.quiet), [true]);
});

test('Big Pecks stops a foe from lowering Defense, but no other stat', () => {
  const lowered = (move: string) => {
    const battle = battleOf(snorlax([move]), snorlax());
    activeOn(battle, 1).ability = 'big-pecks';
    play(battle, move);
    return activeOn(battle, 1).boosts;
  };
  assert.equal(lowered('leer').def, 0);
  assert.equal(lowered('growl').atk, -1);
});

test('Sand Rush doubles Speed in a sandstorm and keeps off its damage', () => {
  const sandstorm = (ability: string) => {
    const battle = battleOf(snorlax(), pokemon(248, 'sand-stream'));
    const rusher = activeOn(battle, 0);
    rusher.ability = ability;
    return { order: movingSides(play(battle, 'splash')), hurt: rusher.hp < rusher.stats.hp };
  };
  assert.deepEqual(sandstorm('gluttony'), { order: [1, 0], hurt: true });
  assert.deepEqual(sandstorm('sand-rush'), { order: [0, 1], hurt: false });
});

test('Analytic powers up a move used after the target already moved', () => {
  assert.ok(damageOf({ move: 'tackle', attackerAbility: 'analytic', defender: 135 }) > damageOf({ move: 'tackle', defender: 135 }));
});

test('Illusion breaks, out loud, on the first damaging hit only', () => {
  const battle = battleOf([pokemon(571, 'illusion'), snorlax()], snorlax(['tackle']));
  const [broken] = eventsOn(play(battle, 'splash', 'tackle'), 'ability', 0);
  assert.equal(broken.note, 'illusionBroken');
  assert.equal(broken.look.speciesName, activeOn(battle, 0).speciesName);
  assert.deepEqual(eventsOn(play(battle, 'splash', 'tackle'), 'ability', 0), []);
});

test('Trace cannot copy Illusion or Imposter', () => {
  const traced = (species: number, ability: string) => activeOn(battleOf(pokemon(282, 'trace'), [pokemon(species, ability), snorlax()]), 0).ability;
  assert.equal(traced(143, 'thick-fat'), 'thick-fat');
  assert.equal(traced(571, 'illusion'), 'trace');
  assert.equal(traced(132, 'imposter'), 'trace');
});

test('Imposter transforms into the foe, out loud, unless the foe is transformed or disguised', () => {
  const plain = battleOf(pokemon(132, 'imposter'), snorlax());
  assert.ok(activeOn(plain, 0).volatiles.transformed);
  assert.equal(eventsOn(plain.intro, 'ability', 0).length, 1);

  const disguised = battleOf(pokemon(132, 'imposter'), [pokemon(571, 'illusion'), snorlax()]);
  assert.ok(!activeOn(disguised, 0).volatiles.transformed);

  const transformed = battleOf([snorlax(), pokemon(132, 'imposter')], pokemon(151, 'synchronize', ['transform']));
  play(transformed, 'splash', 'transform');
  assert.ok(activeOn(transformed, 1).volatiles.transformed);
  play(transformed, { type: 'switch', to: 1 });
  assert.ok(!activeOn(transformed, 0).volatiles.transformed);
});

test('Mummy passes itself on to an attacker that makes contact, out loud', () => {
  const mummified = (move: string, attackerAbility: string) => {
    const battle = battleOf(snorlax([move]), snorlax());
    activeOn(battle, 0).ability = attackerAbility;
    activeOn(battle, 1).ability = 'mummy';
    const events = play(battle, move);
    return { ability: activeOn(battle, 0).ability, shown: eventsOn(events, 'ability', 1).length };
  };
  assert.deepEqual(mummified('tackle', 'run-away'), { ability: 'mummy', shown: 1 });
  assert.deepEqual(mummified('swift', 'run-away'), { ability: 'run-away', shown: 0 });
  assert.deepEqual(mummified('tackle', 'mummy'), { ability: 'mummy', shown: 0 });
});

test('Moxie raises Attack after knocking out a foe', () => {
  const battle = battleOf(snorlax(['tackle']), [snorlax(), snorlax()]);
  activeOn(battle, 0).ability = 'moxie';
  activeOn(battle, 1).hp = 1;
  play(battle, 'tackle');
  assert.equal(activeOn(battle, 0).boosts.atk, 1);
});

test('Rattled raises Speed when hit by a Bug, Ghost or Dark move', () => {
  for (const [move, raised] of [['bug-bite', 1], ['shadow-claw', 1], ['bite', 1], ['tackle', 0]] as const) {
    const battle = battleOf(snorlax([move]), pokemon(9, 'torrent'));
    activeOn(battle, 1).ability = 'rattled';
    play(battle, move);
    assert.equal(activeOn(battle, 1).boosts.spd, raised, move);
  }
});

test('Rattled raises Speed, out loud, against Intimidate but not against other drops', () => {
  const intimidated = battleOf(pokemon(129, 'rattled'), pokemon(130, 'intimidate'));
  assert.equal(activeOn(intimidated, 0).boosts.spd, 1);
  assert.equal(eventsOn(intimidated.intro, 'ability', 0).length, 1);

  const growled = battleOf(snorlax(), snorlax(['growl']));
  activeOn(growled, 0).ability = 'rattled';
  play(growled, 'splash', 'growl');
  assert.equal(activeOn(growled, 0).boosts.spd, 0);
});

test('Prankster lets status moves go first', () => {
  const order = (ability: string, move: string) => {
    const battle = battleOf(snorlax([move]), pokemon(135, 'volt-absorb'));
    activeOn(battle, 0).ability = ability;
    return movingSides(play(battle, move));
  };
  assert.deepEqual(order('gluttony', 'splash'), [1, 0]);
  assert.deepEqual(order('prankster', 'splash'), [0, 1]);
  assert.deepEqual(order('prankster', 'tackle'), [1, 0]);
});

test('Sand Force powers up Rock, Ground and Steel moves in a sandstorm and keeps off its damage', () => {
  for (const move of ['rock-slide', 'earthquake', 'iron-head']) {
    assert.ok(damageOf({ move, attackerAbility: 'sand-force', weather: 'sand' }) > damageOf({ move, weather: 'sand' }), move);
  }
  assert.equal(damageOf({ move: 'tackle', attackerAbility: 'sand-force', weather: 'sand' }), damageOf({ move: 'tackle', weather: 'sand' }));
  assert.equal(damageOf({ move: 'rock-slide', attackerAbility: 'sand-force' }), damageOf({ move: 'rock-slide' }));

  const battle = battleOf(snorlax(), pokemon(248, 'sand-stream'));
  const forceful = activeOn(battle, 0);
  forceful.ability = 'sand-force';
  play(battle, 'splash');
  assert.equal(forceful.hp, forceful.stats.hp);
});
