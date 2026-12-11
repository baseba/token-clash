import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERFECT_IVS } from '../../../catalog/domain/creatures.js';
import { type Action, type BattleEvent, type BattleState, createBattle, submit } from '../battle.js';
import { fighterAt } from '../engine/state.js';

let entryCount = 0;
const pokemon = (finalID: number, ability: string, moves: string[] = ['splash']): any => ({
  id: `hoenn-${entryCount++}`,
  finalID,
  baseID: finalID,
  rarity: 'rare',
  level: 50,
  ivs: PERFECT_IVS,
  abilityChoice: ability,
  learned: moves,
  moveset: moves,
});

function battleOf(ours: any, theirs: any, random: () => number = () => 0.5): BattleState {
  const battle = createBattle({ id: 'hoenn', random, sides: [{ trainerId: 'a', name: 'Ana', entries: [ours].flat() }, { trainerId: 'b', name: 'Beto', entries: [theirs].flat() }] });
  assert.deepEqual([activeOn(battle, 0).baseAbility, activeOn(battle, 1).baseAbility], [[ours].flat()[0].abilityChoice, [theirs].flat()[0].abilityChoice]);
  return battle;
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
const shareOf = (maximum: number, share: number) => Math.max(1, Math.floor(maximum * share));
const hpLost = (battle: BattleState, side: number) => activeOn(battle, side).stats.hp - activeOn(battle, side).hp;

function damageDealt(attacker: any, defender: any, move: string, setup: (battle: BattleState) => void = () => {}, random?: () => number): number {
  const battle = battleOf(attacker, defender, random);
  setup(battle);
  play(battle, move);
  return hpLost(battle, 1);
}

const withStatus = (side: number, kind: string) => (battle: BattleState) => {
  activeOn(battle, side).status = { kind: kind as any, turns: 0 };
};

const withoutAbility = (side: number) => (battle: BattleState) => {
  activeOn(battle, side).ability = null;
};

test('Soundproof blocks a sound move and shows the ability', () => {
  const battle = battleOf(pokemon(143, 'immunity', ['hyper-voice']), pokemon(122, 'soundproof'));
  const events = play(battle, 'hyper-voice');
  assert.equal(hpLost(battle, 1), 0);
  assert.equal(eventsOn(events, 'ability', 1).length, 1);
  assert.equal(eventsOn(events, 'immune', 1).length, 1);
});

test('Rain Dish heals a sixteenth of the HP at the end of a rainy turn, and nothing without rain', () => {
  const rainy = battleOf(pokemon(279, 'drizzle'), pokemon(272, 'rain-dish'));
  const ludicolo = activeOn(rainy, 1);
  ludicolo.hp = 1;
  play(rainy, 'splash');
  assert.equal(ludicolo.hp, 1 + shareOf(ludicolo.stats.hp, 1 / 16));

  const dry = battleOf(pokemon(143, 'immunity'), pokemon(272, 'rain-dish'));
  activeOn(dry, 1).hp = 1;
  play(dry, 'splash');
  assert.equal(activeOn(dry, 1).hp, 1);
});

test('Thick Fat halves fire and ice damage, leaves other types alone, and Mold Breaker ignores it', () => {
  const fire = damageDealt(pokemon(6, 'blaze', ['flamethrower']), pokemon(143, 'thick-fat'), 'flamethrower');
  const plainFire = damageDealt(pokemon(6, 'blaze', ['flamethrower']), pokemon(143, 'immunity'), 'flamethrower');
  assert.ok(fire < plainFire * 0.6, `${fire} against ${plainFire}`);

  const ice = damageDealt(pokemon(131, 'water-absorb', ['ice-beam']), pokemon(143, 'thick-fat'), 'ice-beam');
  const plainIce = damageDealt(pokemon(131, 'water-absorb', ['ice-beam']), pokemon(143, 'immunity'), 'ice-beam');
  assert.ok(ice < plainIce * 0.6, `${ice} against ${plainIce}`);

  const normal = damageDealt(pokemon(143, 'immunity', ['hyper-voice']), pokemon(143, 'thick-fat'), 'hyper-voice');
  assert.equal(normal, damageDealt(pokemon(143, 'immunity', ['hyper-voice']), pokemon(143, 'immunity'), 'hyper-voice'));

  const broken = damageDealt(pokemon(127, 'mold-breaker', ['fire-punch']), pokemon(143, 'thick-fat'), 'fire-punch');
  assert.equal(broken, damageDealt(pokemon(127, 'mold-breaker', ['fire-punch']), pokemon(143, 'immunity'), 'fire-punch'));
});

test('Early Bird wakes up twice as fast and acts on the turn it wakes', () => {
  const early = battleOf(pokemon(84, 'early-bird', ['peck']), pokemon(143, 'immunity'));
  activeOn(early, 0).status = { kind: 'slp', turns: 2 };
  const events = play(early, 'peck');
  assert.deepEqual(eventsOn(events, 'cure', 0).map((event) => event.status), ['slp']);
  assert.ok(hpLost(early, 1) > 0);

  const sleepy = battleOf(pokemon(84, 'tangled-feet', ['peck']), pokemon(143, 'immunity'));
  activeOn(sleepy, 0).status = { kind: 'slp', turns: 2 };
  play(sleepy, 'peck');
  assert.equal(activeOn(sleepy, 0).status?.kind, 'slp');
  assert.equal(hpLost(sleepy, 1), 0);
});

test('Flame Body can burn a Pokémon that touches it', () => {
  const touched = battleOf(pokemon(143, 'immunity', ['tackle']), pokemon(126, 'flame-body'), () => 0.1);
  play(touched, 'tackle');
  assert.equal(activeOn(touched, 0).status?.kind, 'brn');

  const distant = battleOf(pokemon(143, 'immunity', ['swift']), pokemon(126, 'flame-body'), () => 0.1);
  play(distant, 'swift');
  assert.equal(activeOn(distant, 0).status, null);
});

test('Keen Eye stops accuracy drops and ignores the target’s raised evasion', () => {
  const sandy = battleOf(pokemon(16, 'keen-eye', ['tackle']), pokemon(143, 'immunity', ['sand-attack']));
  const events = play(sandy, 'tackle', 'sand-attack');
  assert.equal(activeOn(sandy, 0).boosts.acc, 0);
  assert.deepEqual(eventsOn(events, 'ability', 0).map((event) => event.note), ['noDrop']);

  const missRoll = () => 0.7;
  const sharp = battleOf(pokemon(16, 'keen-eye', ['tackle']), pokemon(143, 'immunity'), missRoll);
  activeOn(sharp, 1).boosts.eva = 2;
  play(sharp, 'tackle');
  assert.ok(hpLost(sharp, 1) > 0);

  const blurry = battleOf(pokemon(16, 'tangled-feet', ['tackle']), pokemon(143, 'immunity'), missRoll);
  activeOn(blurry, 1).boosts.eva = 2;
  play(blurry, 'tackle');
  assert.equal(hpLost(blurry, 1), 0);
});

test('Hyper Cutter stops a foe from lowering its Attack, but not its other stats', () => {
  const growled = battleOf(pokemon(127, 'hyper-cutter'), pokemon(143, 'immunity', ['growl', 'screech']));
  const events = play(growled, 'splash', 'growl');
  assert.equal(activeOn(growled, 0).boosts.atk, 0);
  assert.deepEqual(eventsOn(events, 'ability', 0).map((event) => event.note), ['noDrop']);

  const screeched = battleOf(pokemon(127, 'hyper-cutter'), pokemon(143, 'immunity', ['growl', 'screech']));
  play(screeched, 'splash', 'screech');
  assert.equal(activeOn(screeched, 0).boosts.def, -2);
});

test('Truant loafs around every other turn, and starts fresh when Neutralizing Gas leaves', () => {
  const hitsFoe = (events: BattleEvent[]) => eventsOn(events, 'damage', 1).length > 0;
  const battle = battleOf(pokemon(289, 'truant', ['tackle']), pokemon(143, 'immunity'));
  assert.ok(hitsFoe(play(battle, 'tackle')));
  const loafing = play(battle, 'tackle');
  assert.deepEqual(eventsOn(loafing, 'ability', 0).map((event) => event.note), ['loafing']);
  assert.deepEqual(eventsOn(loafing, 'cant', 0).map((event) => event.reason), ['truant']);
  assert.ok(!hitsFoe(loafing));
  assert.ok(hitsFoe(play(battle, 'tackle')));

  const gassed = battleOf(pokemon(289, 'truant', ['tackle']), [pokemon(143, 'immunity'), pokemon(109, 'neutralizing-gas')]);
  play(gassed, 'tackle');
  assert.ok(hitsFoe(play(gassed, 'tackle', { type: 'switch', to: 1 })));
  assert.ok(hitsFoe(play(gassed, 'tackle', { type: 'switch', to: 0 })));
  assert.deepEqual(eventsOn(play(gassed, 'tackle'), 'cant', 0).map((event) => event.reason), ['truant']);
});

test('Hustle powers up physical moves and makes them less accurate, and leaves special moves alone', () => {
  const physical = damageDealt(pokemon(175, 'hustle', ['tackle']), pokemon(143, 'immunity'), 'tackle');
  const calmPhysical = damageDealt(pokemon(175, 'serene-grace', ['tackle']), pokemon(143, 'immunity'), 'tackle');
  assert.ok(physical > calmPhysical, `${physical} against ${calmPhysical}`);

  const missRoll = () => 0.85;
  assert.equal(damageDealt(pokemon(175, 'hustle', ['tackle']), pokemon(143, 'immunity'), 'tackle', undefined, missRoll), 0);
  assert.ok(damageDealt(pokemon(175, 'serene-grace', ['tackle']), pokemon(143, 'immunity'), 'tackle', undefined, missRoll) > 0);

  const special = damageDealt(pokemon(175, 'hustle', ['ember']), pokemon(143, 'immunity'), 'ember', undefined, missRoll);
  assert.equal(special, damageDealt(pokemon(175, 'serene-grace', ['ember']), pokemon(143, 'immunity'), 'ember', undefined, missRoll));
});

test('Cute Charm can infatuate a Pokémon that touches it, out loud', () => {
  const battle = battleOf(pokemon(32, 'poison-point', ['tackle']), pokemon(35, 'cute-charm'), () => 0.1);
  const events = play(battle, 'tackle');
  assert.equal(activeOn(battle, 0).volatiles.attract, activeOn(battle, 1));
  assert.equal(eventsOn(events, 'ability', 1).length, 1);
  assert.deepEqual(eventsOn(events, 'volatile', 0).map((event) => event.kind), ['attract']);
});

test('Forecast cannot be traced, and changes Castform when it enters the weather or the weather changes', () => {
  const traced = battleOf(pokemon(137, 'trace'), pokemon(351, 'forecast'));
  assert.equal(activeOn(traced, 0).ability, 'trace');

  const entering = battleOf([pokemon(143, 'immunity'), pokemon(351, 'forecast')], pokemon(383, 'drought'));
  play(entering, { type: 'switch', to: 1 });
  assert.equal(activeOn(entering, 0).form, 'castform-sunny');

  const changing = battleOf(pokemon(351, 'forecast'), pokemon(143, 'immunity', ['sunny-day']));
  assert.equal(activeOn(changing, 0).form, null);
  play(changing, 'splash', 'sunny-day');
  assert.deepEqual([activeOn(changing, 0).form, activeOn(changing, 0).types], ['castform-sunny', ['fire']]);
});

test('Shed Skin cures the status, out loud, on a third of the turns', () => {
  const lucky = battleOf(pokemon(147, 'shed-skin'), pokemon(143, 'immunity'), () => 0.2);
  activeOn(lucky, 0).status = { kind: 'par', turns: 0 };
  const events = play(lucky, 'splash');
  assert.equal(activeOn(lucky, 0).status, null);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
  assert.deepEqual(eventsOn(events, 'cure', 0).map((event) => event.status), ['par']);

  for (const roll of [1 / 3, 0.5]) {
    const unlucky = battleOf(pokemon(147, 'shed-skin'), pokemon(143, 'immunity'), () => roll);
    activeOn(unlucky, 0).status = { kind: 'par', turns: 0 };
    play(unlucky, 'splash');
    assert.equal(activeOn(unlucky, 0).status?.kind, 'par', `roll ${roll}`);
  }

  const healthy = battleOf(pokemon(147, 'shed-skin'), pokemon(143, 'immunity'), () => 0.2);
  assert.deepEqual(eventsOn(play(healthy, 'splash'), 'ability', 0), []);
});

test('Guts powers up physical moves while statused and ignores the burn’s Attack drop', () => {
  const tackle = (ability: string, setup?: (battle: BattleState) => void) => damageDealt(pokemon(68, ability, ['tackle']), pokemon(143, 'immunity'), 'tackle', setup);
  const healthy = tackle('no-guard');
  assert.equal(tackle('guts'), healthy);
  assert.ok(tackle('guts', withStatus(0, 'par')) > healthy);
  assert.ok(tackle('guts', withStatus(0, 'brn')) > healthy);
  assert.ok(tackle('no-guard', withStatus(0, 'brn')) < healthy);

  const swift = (ability: string) => damageDealt(pokemon(68, ability, ['swift']), pokemon(143, 'immunity'), 'swift', withStatus(0, 'par'));
  assert.equal(swift('guts'), swift('no-guard'));
});

test('Marvel Scale toughens up against physical moves while statused, and Mold Breaker ignores it', () => {
  const hit = (attacker: any, ability: string, move: string, setup?: (battle: BattleState) => void) => damageDealt(attacker, pokemon(350, ability), move, setup);
  const snorlax = () => pokemon(143, 'immunity', ['tackle', 'swift']);
  assert.ok(hit(snorlax(), 'marvel-scale', 'tackle', withStatus(1, 'par')) < hit(snorlax(), 'competitive', 'tackle', withStatus(1, 'par')));
  assert.equal(hit(snorlax(), 'marvel-scale', 'tackle'), hit(snorlax(), 'competitive', 'tackle'));
  assert.equal(hit(snorlax(), 'marvel-scale', 'swift', withStatus(1, 'par')), hit(snorlax(), 'competitive', 'swift', withStatus(1, 'par')));

  const pinsir = () => pokemon(127, 'mold-breaker', ['tackle']);
  assert.equal(hit(pinsir(), 'marvel-scale', 'tackle', withStatus(1, 'par')), hit(pinsir(), 'competitive', 'tackle', withStatus(1, 'par')));
});

test('Liquid Ooze hurts a Pokémon that drains it instead of healing it', () => {
  const battle = battleOf(pokemon(143, 'immunity', ['giga-drain']), pokemon(72, 'liquid-ooze'));
  const drainer = activeOn(battle, 0);
  drainer.hp = 100;
  const events = play(battle, 'giga-drain');
  assert.ok(drainer.hp < 100);
  assert.equal(eventsOn(events, 'hurt', 0)[0].cause, 'ooze');
  assert.equal(eventsOn(events, 'ability', 1).length, 1);
});

for (const [speciesId, ability, other, move] of [
  [6, 'blaze', 'solar-power', 'ember'],
  [9, 'torrent', 'rain-dish', 'water-gun'],
] as const) {
  test(`${ability} powers up its type’s moves at a third of the HP or less`, () => {
    const hit = (key: string, used: string, pinched: boolean) => damageDealt(pokemon(speciesId, key, [used]), pokemon(143, 'immunity'), used, (battle) => {
      const attacker = activeOn(battle, 0);
      if (pinched) attacker.hp = Math.floor(attacker.stats.hp / 3);
    });
    assert.ok(hit(ability, move, true) > hit(other, move, true));
    assert.equal(hit(ability, move, false), hit(other, move, false));
    assert.equal(hit(ability, 'swift', true), hit(other, 'swift', true));
  });
}

test('Vital Spirit keeps the Pokémon awake, out loud, but does not stop paralysis', () => {
  const spored = battleOf(pokemon(143, 'immunity', ['spore']), pokemon(56, 'vital-spirit'));
  const events = play(spored, 'spore');
  assert.equal(activeOn(spored, 1).status, null);
  assert.equal(eventsOn(events, 'ability', 1).length, 1);

  const paralyzed = battleOf(pokemon(143, 'immunity', ['thunder-wave']), pokemon(56, 'vital-spirit'));
  play(paralyzed, 'thunder-wave');
  assert.equal(activeOn(paralyzed, 1).status?.kind, 'par');
});

test('Pure Power doubles the damage of physical moves only', () => {
  const tackle = (setup?: (battle: BattleState) => void) => damageDealt(pokemon(307, 'pure-power', ['tackle']), pokemon(143, 'immunity'), 'tackle', setup);
  assert.ok(tackle() > tackle(withoutAbility(0)));
  const swift = (setup?: (battle: BattleState) => void) => damageDealt(pokemon(307, 'pure-power', ['swift']), pokemon(143, 'immunity'), 'swift', setup);
  assert.equal(swift(), swift(withoutAbility(0)));
});

test('Shell Armor blocks critical hits, unless the attacker has Mold Breaker', () => {
  const critRoll = () => 0.01;
  const shielded = battleOf(pokemon(127, 'hyper-cutter', ['tackle']), pokemon(90, 'shell-armor'), critRoll);
  assert.deepEqual(eventsOn(play(shielded, 'tackle'), 'damage', 1).map((event) => event.crit), [false]);

  const broken = battleOf(pokemon(127, 'mold-breaker', ['tackle']), pokemon(90, 'shell-armor'), critRoll);
  assert.deepEqual(eventsOn(play(broken, 'tackle'), 'damage', 1).map((event) => event.crit), [true]);
});

test('Air Lock announces on entry that the weather has no effect', () => {
  const battle = battleOf(pokemon(384, 'air-lock'), pokemon(143, 'immunity'));
  assert.deepEqual(eventsOn(battle.intro, 'ability', 0).map((event) => event.note), ['weatherOff']);
});
