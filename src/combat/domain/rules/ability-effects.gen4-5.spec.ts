import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERFECT_IVS } from '../../../catalog/domain/creatures.js';
import { type Action, type BattleEvent, type BattleFighter, type BattleState, createBattle, submit } from '../battle.js';
import { fighterAt } from '../engine/state.js';

let entryCount = 0;
const pokemon = (finalID: number, ability: string, moves: string[] = ['splash']): any => ({
  id: `gen4-5-${entryCount++}`,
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
  return createBattle({ id: 'gen4-5', random, sides: [{ trainerId: 'a', name: 'Ana', entries: [ours].flat() }, { trainerId: 'b', name: 'Beto', entries: [theirs].flat() }] });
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
const shareOf = (maximum: number, share: number) => Math.max(1, Math.floor(maximum * share));

interface Hit {
  move: string;
  attackerAbility?: string;
  defenderAbility?: string;
  attacker?: number;
  defender?: number;
  prepare?: (attacker: BattleFighter, defender: BattleFighter, battle: BattleState) => void;
  random?: () => number;
}

function damageOf({ move, attackerAbility = 'gluttony', defenderAbility = 'gluttony', attacker = 143, defender = 143, prepare, random }: Hit): number {
  const battle = battleOf(pokemon(attacker, 'gluttony', [move]), pokemon(defender, 'gluttony'), random);
  const [user, target] = [activeOn(battle, 0), activeOn(battle, 1)];
  user.ability = attackerAbility;
  target.ability = defenderAbility;
  prepare?.(user, target, battle);
  return damageTo(play(battle, move), 1);
}

const inSun = (_attacker: BattleFighter, _defender: BattleFighter, battle: BattleState) => {
  battle.field.weather = 'sun';
  battle.field.weatherTurns = 5;
};

test('Forewarn announces the strongest move it read from the foe', () => {
  const battle = battleOf(pokemon(97, 'forewarn'), pokemon(143, 'gluttony', ['splash', 'hyper-beam', 'tackle']));
  const [warning] = eventsOn(battle.intro, 'ability', 0);
  assert.equal(warning.note, 'forewarn');
  assert.equal(warning.move, activeOn(battle, 1).moves[1].name);
});

test('Unaware ignores the Attack boosts of the foe hitting it, unless the foe has Mold Breaker', () => {
  const plain = damageOf({ move: 'tackle', defenderAbility: 'unaware' });
  const boosted = (user: BattleFighter) => {
    user.boosts.atk = 6;
  };
  assert.equal(damageOf({ move: 'tackle', defenderAbility: 'unaware', prepare: boosted }), plain);
  assert.ok(damageOf({ move: 'tackle', defenderAbility: 'unaware', attackerAbility: 'mold-breaker', prepare: boosted }) > plain * 2);
});

test('Tinted Lens doubles only the damage of moves that are not very effective', () => {
  assert.equal(damageOf({ move: 'tackle', attackerAbility: 'tinted-lens' }), damageOf({ move: 'tackle' }));
  assert.equal(damageOf({ move: 'tackle', defender: 248, attackerAbility: 'tinted-lens' }), 2 * damageOf({ move: 'tackle', defender: 248 }));
});

for (const ability of ['filter', 'solid-rock']) {
  test(`${ability} softens only super effective hits, unless the attacker has Mold Breaker`, () => {
    const superEffective = damageOf({ move: 'brick-break' });
    assert.ok(damageOf({ move: 'brick-break', defenderAbility: ability }) < superEffective);
    assert.equal(damageOf({ move: 'brick-break', defenderAbility: ability, attackerAbility: 'mold-breaker' }), superEffective);
    assert.equal(damageOf({ move: 'tackle', defenderAbility: ability }), damageOf({ move: 'tackle' }));
  });
}

test('Slow Start halves only physical moves, says when it ends after five turns, and then hits at full power', () => {
  const regigigas = () => battleOf(pokemon(486, 'slow-start', ['tackle', 'swift', 'splash']), snorlax());
  const withoutSlowStart = regigigas();
  activeOn(withoutSlowStart, 0).ability = 'gluttony';
  const swiftBaseline = damageTo(play(withoutSlowStart, 'swift'), 1);
  const tackleBaseline = damageTo(play(withoutSlowStart, 'tackle'), 1);

  const slowed = regigigas();
  assert.equal(damageTo(play(slowed, 'swift'), 1), swiftBaseline);
  assert.ok(damageTo(play(slowed, 'tackle'), 1) < tackleBaseline);
  const announcements: string[] = [];
  for (let turn = 0; turn < 4; turn++) announcements.push(...eventsOn(play(slowed, 'splash'), 'ability', 0).map((event) => event.note));
  assert.deepEqual(announcements, ['slowStartEnd']);
  assert.equal(damageTo(play(slowed, 'tackle'), 1), tackleBaseline);
});

test('Scrappy lets Normal moves hit a Ghost type', () => {
  assert.ok(damageOf({ move: 'tackle', defender: 442, attackerAbility: 'scrappy' }) > 0);
  assert.equal(damageOf({ move: 'tackle', defender: 442 }), 0);
});

test('Storm Drain takes a Water move and raises Special Attack instead', () => {
  const battle = battleOf(snorlax(['water-gun']), snorlax());
  activeOn(battle, 1).ability = 'storm-drain';
  const events = play(battle, 'water-gun');
  assert.equal(damageTo(events, 1), 0);
  assert.equal(activeOn(battle, 1).boosts.satk, 1);
  assert.equal(eventsOn(events, 'ability', 1).length, 1);
});

test('Ice Body heals a sixteenth of the HP in hail instead of taking hail damage', () => {
  const battle = battleOf(snorlax(), pokemon(460, 'snow-warning'));
  assert.equal(battle.field.weather, 'hail');
  const iced = activeOn(battle, 0);
  iced.ability = 'ice-body';
  iced.hp = Math.floor(iced.stats.hp / 2);
  const events = play(battle, 'splash');
  assert.equal(damageTo(events, 0), 0);
  assert.equal(iced.hp, Math.floor(iced.stats.hp / 2) + shareOf(iced.stats.hp, 1 / 16));
});

test('Reckless powers up moves with recoil', () => {
  assert.ok(damageOf({ move: 'double-edge', attackerAbility: 'reckless' }) > damageOf({ move: 'double-edge' }));
});

test('Flower Gift raises physical Attack in the sun only', () => {
  const sunny = damageOf({ move: 'tackle', prepare: inSun });
  assert.ok(damageOf({ move: 'tackle', attackerAbility: 'flower-gift', prepare: inSun }) > sunny);
  assert.equal(damageOf({ move: 'swift', attackerAbility: 'flower-gift', prepare: inSun }), damageOf({ move: 'swift', prepare: inSun }));
  assert.equal(damageOf({ move: 'tackle', attackerAbility: 'flower-gift' }), damageOf({ move: 'tackle' }));
});

test('Flower Gift raises Special Defense in the sun only, unless the attacker has Mold Breaker', () => {
  const sunny = damageOf({ move: 'swift', prepare: inSun });
  assert.ok(damageOf({ move: 'swift', defenderAbility: 'flower-gift', prepare: inSun }) < sunny);
  assert.equal(damageOf({ move: 'swift', defenderAbility: 'flower-gift', attackerAbility: 'mold-breaker', prepare: inSun }), sunny);
  assert.equal(damageOf({ move: 'tackle', defenderAbility: 'flower-gift', prepare: inSun }), damageOf({ move: 'tackle', prepare: inSun }));
  assert.equal(damageOf({ move: 'swift', defenderAbility: 'flower-gift' }), damageOf({ move: 'swift' }));
});

test('Cherrim blooms when the sun comes out and when it enters the sun', () => {
  const battle = battleOf(pokemon(421, 'flower-gift'), [snorlax(['sunny-day', 'splash']), pokemon(421, 'flower-gift')]);
  assert.equal(activeOn(battle, 0).form ?? null, null);
  play(battle, 'splash', 'sunny-day');
  assert.equal(activeOn(battle, 0).form, 'cherrim-sunshine');
  play(battle, 'splash', { type: 'switch', to: 1 });
  assert.equal(activeOn(battle, 1).form, 'cherrim-sunshine');
});

test('Bad Dreams hurts only sleeping foes by an eighth of their HP, and stays quiet when no foe sleeps', () => {
  const battle = battleOf(pokemon(491, 'bad-dreams'), snorlax());
  const sleeper = activeOn(battle, 1);
  const awake = play(battle, 'splash');
  assert.deepEqual(eventsOn(awake, 'ability', 0), []);
  assert.equal(sleeper.hp, sleeper.stats.hp);

  sleeper.status = { kind: 'slp', turns: 5 };
  const asleep = play(battle, 'splash');
  assert.equal(eventsOn(asleep, 'ability', 0).length, 1);
  assert.equal(sleeper.hp, sleeper.stats.hp - shareOf(sleeper.stats.hp, 1 / 8));
});

test('Contrary inverts stat drops, but not those from a foe with Mold Breaker', () => {
  const lowered = (attackerAbility: string) => {
    const battle = battleOf(snorlax(['icy-wind']), snorlax());
    activeOn(battle, 0).ability = attackerAbility;
    activeOn(battle, 1).ability = 'contrary';
    play(battle, 'icy-wind');
    return activeOn(battle, 1).boosts.spd;
  };
  assert.equal(lowered('gluttony'), 1);
  assert.equal(lowered('mold-breaker'), -1);
});

test('Defiant sharply raises Attack, out loud, only when a foe lowers its stats', () => {
  const defiantAgainst = (foeMove: string, ownMove = 'splash') => {
    const battle = battleOf(snorlax([ownMove]), snorlax([foeMove]));
    activeOn(battle, 0).ability = 'defiant';
    const events = play(battle, ownMove, foeMove);
    return { attack: activeOn(battle, 0).boosts.atk, shown: eventsOn(events, 'ability', 0).length };
  };
  assert.deepEqual(defiantAgainst('growl'), { attack: 1, shown: 1 });
  assert.deepEqual(defiantAgainst('spicy-extract'), { attack: 4, shown: 1 });
  assert.deepEqual(defiantAgainst('swagger'), { attack: 2, shown: 0 });
  assert.deepEqual(defiantAgainst('splash', 'close-combat'), { attack: 0, shown: 0 });
});

test('Defeatist halves the attacking stats at half HP or less', () => {
  const atHp = (aboveHalf: number, attackerAbility: string) =>
    damageOf({
      move: 'tackle',
      attackerAbility,
      prepare: (user) => {
        user.stats.hp = 200;
        user.hp = 100 + aboveHalf;
      },
    });
  assert.ok(atHp(0, 'defeatist') < atHp(0, 'gluttony'));
  assert.equal(atHp(1, 'defeatist'), atHp(1, 'gluttony'));
});

test('Cursed Body disables the move that hit it three times in ten', () => {
  const struck = (roll: number) => {
    const battle = battleOf(snorlax(['tackle', 'splash']), snorlax(), () => roll);
    activeOn(battle, 1).ability = 'cursed-body';
    const events = play(battle, 'tackle');
    return { disabled: activeOn(battle, 0).volatiles.disabled?.key ?? null, shown: eventsOn(events, 'ability', 1).length };
  };
  assert.deepEqual(struck(0.1), { disabled: 'tackle', shown: 1 });
  assert.deepEqual(struck(0.3), { disabled: null, shown: 0 });
});

test('Multiscale halves the damage taken at full HP, unless the attacker has Mold Breaker', () => {
  const plain = damageOf({ move: 'tackle' });
  assert.ok(damageOf({ move: 'tackle', defenderAbility: 'multiscale' }) < plain);
  assert.equal(damageOf({ move: 'tackle', defenderAbility: 'multiscale', attackerAbility: 'mold-breaker' }), plain);
});

test('Toxic Boost powers up physical moves only while poisoned', () => {
  const poisoned = (user: BattleFighter) => {
    user.status = { kind: 'psn', turns: 0 };
  };
  assert.ok(damageOf({ move: 'tackle', attackerAbility: 'toxic-boost', prepare: poisoned }) > damageOf({ move: 'tackle', prepare: poisoned }));
  assert.equal(damageOf({ move: 'swift', attackerAbility: 'toxic-boost', prepare: poisoned }), damageOf({ move: 'swift', prepare: poisoned }));
  assert.equal(damageOf({ move: 'tackle', attackerAbility: 'toxic-boost' }), damageOf({ move: 'tackle' }));
});

test('Flare Boost powers up special moves only while burned', () => {
  const burned = (user: BattleFighter) => {
    user.status = { kind: 'brn', turns: 0 };
  };
  assert.ok(damageOf({ move: 'swift', attackerAbility: 'flare-boost', prepare: burned }) > damageOf({ move: 'swift', prepare: burned }));
  assert.equal(damageOf({ move: 'tackle', attackerAbility: 'flare-boost', prepare: burned }), damageOf({ move: 'tackle', prepare: burned }));
  assert.equal(damageOf({ move: 'swift', attackerAbility: 'flare-boost' }), damageOf({ move: 'swift' }));
});
