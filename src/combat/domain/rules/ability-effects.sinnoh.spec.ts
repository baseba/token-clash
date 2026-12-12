import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERFECT_IVS } from '../../../catalog/domain/creatures.js';
import { type Action, type BattleEvent, type BattleState, createBattle, STRUGGLE_MOVE, submit } from '../battle.js';
import { fighterAt } from '../engine/state.js';

let entryCount = 0;
const pokemon = (finalID: number, ability: string, moves: string[] = ['splash']): any => ({
  id: `sinnoh-${entryCount++}`,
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
  const battle = createBattle({ id: 'sinnoh', random, sides: [{ trainerId: 'a', name: 'Ana', entries: [ours].flat() }, { trainerId: 'b', name: 'Beto', entries: [theirs].flat() }] });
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
const notesOn = (events: BattleEvent[], side: number) => eventsOn(events, 'ability', side).map((event) => event.note);

function damageDealt(attacker: any, defender: any, move: string, setup: (battle: BattleState) => void = () => {}, random?: () => number): number {
  const battle = battleOf(attacker, defender, random);
  setup(battle);
  play(battle, move);
  return hpLost(battle, 1);
}

const withoutAbility = (side: number) => (battle: BattleState) => {
  activeOn(battle, side).ability = null;
};

const withStatus = (side: number, kind: string) => (battle: BattleState) => {
  activeOn(battle, side).status = { kind: kind as any, turns: 0 };
};

test('Tangled Feet makes a confused Pokémon twice as hard to hit, unless the attacker has Mold Breaker', () => {
  const confused = (attacker: any, ability: string) => damageDealt(attacker, pokemon(16, ability), 'tackle', (battle) => {
    activeOn(battle, 1).volatiles.confusion = 3;
  }, () => 0.6);
  assert.equal(confused(pokemon(127, 'hyper-cutter', ['tackle']), 'tangled-feet'), 0);
  assert.ok(confused(pokemon(127, 'hyper-cutter', ['tackle']), 'big-pecks') > 0);
  assert.ok(confused(pokemon(127, 'mold-breaker', ['tackle']), 'tangled-feet') > 0);
  assert.ok(damageDealt(pokemon(127, 'hyper-cutter', ['tackle']), pokemon(16, 'tangled-feet'), 'tackle', undefined, () => 0.6) > 0);
});

test('Motor Drive absorbs an electric move and raises Speed', () => {
  const battle = battleOf(pokemon(25, 'static', ['thunder-shock']), pokemon(466, 'motor-drive'));
  const events = play(battle, 'thunder-shock');
  assert.equal(hpLost(battle, 1), 0);
  assert.equal(activeOn(battle, 1).boosts.spd, 1);
  assert.equal(eventsOn(events, 'ability', 1).length, 1);
});

test('Rivalry hits the same gender harder, the other gender softer, and leaves genderless targets alone', () => {
  const tackle = (target: number, setup?: (battle: BattleState) => void) => damageDealt(pokemon(32, 'rivalry', ['tackle']), pokemon(target, 'poison-point'), 'tackle', setup);
  const nidoranMale = 32;
  const nidoranFemale = 29;
  assert.ok(tackle(nidoranMale) > tackle(nidoranMale, withoutAbility(0)));
  assert.ok(tackle(nidoranFemale) < tackle(nidoranFemale, withoutAbility(0)));

  const genderless = (setup?: (battle: BattleState) => void) => damageDealt(pokemon(32, 'rivalry', ['tackle']), pokemon(81, 'sturdy'), 'tackle', setup);
  assert.equal(genderless(), genderless(withoutAbility(0)));
});

test('Steadfast raises Speed, out loud, when the Pokémon flinches', () => {
  const battle = battleOf(pokemon(68, 'steadfast', ['tackle']), pokemon(52, 'technician', ['fake-out']));
  const events = play(battle, 'tackle', 'fake-out');
  assert.deepEqual(eventsOn(events, 'cant', 0).map((event) => event.reason), ['flinch']);
  assert.equal(activeOn(battle, 0).boosts.spd, 1);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
});

test('Snow Cloak shields from hail damage', () => {
  const traced = battleOf(pokemon(137, 'trace'), pokemon(471, 'snow-cloak', ['hail']));
  assert.equal(activeOn(traced, 0).ability, 'snow-cloak');
  play(traced, 'splash', 'hail');
  assert.equal(hpLost(traced, 0), 0);

  const exposed = battleOf(pokemon(137, 'download'), pokemon(471, 'snow-cloak', ['hail']));
  play(exposed, 'splash', 'hail');
  assert.equal(hpLost(exposed, 0), shareOf(activeOn(exposed, 0).stats.hp, 1 / 16));
});

test('Snow Cloak makes the Pokémon harder to hit in hail, unless the attacker has Mold Breaker', () => {
  const inHail = (attacker: string, defender: string) => {
    const battle = battleOf(pokemon(127, attacker, ['splash', 'tackle']), pokemon(471, defender, ['hail']), () => 0.85);
    play(battle, 'splash', 'hail');
    play(battle, 'tackle', 'hail');
    return hpLost(battle, 1);
  };
  assert.equal(inHail('hyper-cutter', 'snow-cloak'), 0);
  assert.ok(inHail('hyper-cutter', 'ice-body') > 0);
  assert.ok(inHail('mold-breaker', 'snow-cloak') > 0);
});

test('Anger Point maxes out Attack, out loud, after taking a critical hit, unless the hit knocks it out', () => {
  const critRoll = () => 0.01;
  const crit = battleOf(pokemon(143, 'immunity', ['tackle']), pokemon(56, 'anger-point'), critRoll);
  const events = play(crit, 'tackle');
  assert.equal(activeOn(crit, 1).boosts.atk, 6);
  assert.equal(eventsOn(events, 'ability', 1).length, 1);

  const plain = battleOf(pokemon(143, 'immunity', ['tackle']), pokemon(56, 'anger-point'));
  play(plain, 'tackle');
  assert.equal(activeOn(plain, 1).boosts.atk, 0);

  const knockedOut = battleOf(pokemon(143, 'immunity', ['tackle']), pokemon(56, 'anger-point'), critRoll);
  activeOn(knockedOut, 1).hp = 1;
  assert.deepEqual(eventsOn(play(knockedOut, 'tackle'), 'ability', 1), []);
});

test('Heatproof halves fire damage and burn damage, and Mold Breaker ignores it', () => {
  const ember = (ability: string) => damageDealt(pokemon(6, 'blaze', ['ember']), pokemon(436, ability), 'ember');
  assert.ok(ember('heatproof') < ember('levitate') * 0.6);

  const firePunch = (ability: string) => damageDealt(pokemon(127, 'mold-breaker', ['fire-punch']), pokemon(436, ability), 'fire-punch');
  assert.equal(firePunch('heatproof'), firePunch('levitate'));

  const burned = battleOf(pokemon(143, 'immunity'), pokemon(436, 'heatproof'));
  activeOn(burned, 1).status = { kind: 'brn', turns: 0 };
  const events = play(burned, 'splash');
  assert.deepEqual(eventsOn(events, 'hurt', 1).map((event) => [event.cause, event.amount]), [['brn', shareOf(activeOn(burned, 1).stats.hp, 1 / 32)]]);
});

test('Simple doubles every stat change, unless a Mold Breaker attack caused it', () => {
  const growled = battleOf(pokemon(143, 'immunity', ['growl']), pokemon(399, 'simple'));
  play(growled, 'growl');
  assert.equal(activeOn(growled, 1).boosts.atk, -2);

  const chilled = (attacker: string) => {
    const battle = battleOf(pokemon(127, attacker, ['icy-wind']), pokemon(399, 'simple'));
    play(battle, 'icy-wind');
    return activeOn(battle, 1).boosts.spd;
  };
  assert.equal(chilled('hyper-cutter'), -2);
  assert.equal(chilled('mold-breaker'), -1);
});

test('Dry Skin heals a quarter of the HP from water moves, takes more damage from fire, and heals in the rain', () => {
  const soaked = battleOf(pokemon(9, 'torrent', ['water-gun']), pokemon(453, 'dry-skin'));
  const croagunk = activeOn(soaked, 1);
  croagunk.hp = 1;
  const events = play(soaked, 'water-gun');
  assert.equal(croagunk.hp, 1 + shareOf(croagunk.stats.hp, 1 / 4));
  assert.equal(eventsOn(events, 'ability', 1).length, 1);

  const hit = (ability: string, move: string) => damageDealt(pokemon(6, 'blaze', [move]), pokemon(453, ability), move);
  assert.ok(hit('dry-skin', 'ember') > hit('anticipation', 'ember'));
  assert.equal(hit('dry-skin', 'swift'), hit('anticipation', 'swift'));

  const rainy = battleOf(pokemon(279, 'drizzle'), pokemon(453, 'dry-skin'));
  activeOn(rainy, 1).hp = 1;
  play(rainy, 'splash');
  assert.equal(activeOn(rainy, 1).hp, 1 + shareOf(activeOn(rainy, 1).stats.hp, 1 / 8));
});

test('Download raises Attack or Special Attack, out loud, against the foe’s weaker defense counting its stat stages', () => {
  const downloaded = (stage?: 'def' | 'sdef') => {
    const battle = battleOf([pokemon(143, 'immunity'), pokemon(137, 'download')], pokemon(151, 'synchronize'));
    if (stage) activeOn(battle, 1).boosts[stage] = 2;
    const events = play(battle, { type: 'switch', to: 1 });
    assert.equal(eventsOn(events, 'ability', 0).length, 1);
    return eventsOn(events, 'boost', 0).map((event) => event.stat);
  };
  assert.deepEqual(downloaded(), ['satk']);
  assert.deepEqual(downloaded('def'), ['satk']);
  assert.deepEqual(downloaded('sdef'), ['atk']);
});

for (const [speciesId, ability, move] of [
  [137, 'download', 'tackle'],
  [96, 'forewarn', 'pound'],
] as const) {
  test(`${ability} stays quiet when Neutralizing Gas faints and leaves no foe to read`, () => {
    const battle = battleOf(pokemon(speciesId, ability, [move]), [pokemon(109, 'neutralizing-gas', ['tackle']), pokemon(143, 'immunity')]);
    activeOn(battle, 1).hp = 1;
    const fainting = play(battle, move, 'tackle');
    assert.equal(eventsOn(fainting, 'faint', 1).length, 1);
    assert.deepEqual(eventsOn(fainting, 'ability', 0), []);
    assert.deepEqual(eventsOn(fainting, 'boost', 0), []);
  });
}

test('Iron Fist powers up punching moves', () => {
  const hit = (ability: string, move: string) => damageDealt(pokemon(107, ability, [move]), pokemon(143, 'immunity'), move);
  assert.ok(hit('iron-fist', 'fire-punch') > hit('keen-eye', 'fire-punch'));
  assert.equal(hit('iron-fist', 'tackle'), hit('keen-eye', 'tackle'));
});

test('Magic Bounce sends a status move back to its user, unless the user has Mold Breaker', () => {
  const bounced = battleOf(pokemon(127, 'hyper-cutter', ['thunder-wave']), pokemon(196, 'magic-bounce'));
  const events = play(bounced, 'thunder-wave');
  assert.deepEqual([activeOn(bounced, 0).status?.kind, activeOn(bounced, 1).status], ['par', null]);
  assert.deepEqual(notesOn(events, 1), ['bounce']);

  const broken = battleOf(pokemon(127, 'mold-breaker', ['thunder-wave']), pokemon(196, 'magic-bounce'));
  play(broken, 'thunder-wave');
  assert.deepEqual([activeOn(broken, 0).status, activeOn(broken, 1).status?.kind], [null, 'par']);
});

test('Wonder Skin makes status moves miss half the time, unless the user has Mold Breaker', () => {
  const thunderWave = (attacker: string, defender: string) => {
    const battle = battleOf(pokemon(127, attacker, ['thunder-wave']), pokemon(300, defender), () => 0.6);
    play(battle, 'thunder-wave');
    return activeOn(battle, 1).status?.kind ?? null;
  };
  assert.equal(thunderWave('hyper-cutter', 'wonder-skin'), null);
  assert.equal(thunderWave('hyper-cutter', 'cute-charm'), 'par');
  assert.equal(thunderWave('mold-breaker', 'wonder-skin'), 'par');
});

test('Adaptability makes same-type moves even stronger', () => {
  const tackle = (ability: string) => damageDealt(pokemon(133, ability, ['tackle']), pokemon(143, 'immunity'), 'tackle');
  assert.ok(tackle('adaptability') > tackle('anticipation'));
});

test('Skill Link always lands every hit of a multi-hit move', () => {
  const hits = (ability: string) => {
    const battle = battleOf(pokemon(90, ability, ['icicle-spear']), pokemon(143, 'immunity'));
    return eventsOn(play(battle, 'icicle-spear'), 'damage', 1).length;
  };
  assert.equal(hits('skill-link'), 5);
  assert.ok(hits('shell-armor') < 5);
});

test('Solar Power powers up special moves in the sun only', () => {
  const fire = (ability: string, move: string, foe: any) => damageDealt(pokemon(6, ability, [move]), foe, move);
  const sunny = () => pokemon(324, 'drought');
  const cloudy = () => pokemon(143, 'immunity');
  assert.ok(fire('solar-power', 'flamethrower', sunny()) > fire('blaze', 'flamethrower', sunny()));
  assert.equal(fire('solar-power', 'fire-punch', sunny()), fire('blaze', 'fire-punch', sunny()));
  assert.equal(fire('solar-power', 'flamethrower', cloudy()), fire('blaze', 'flamethrower', cloudy()));
});

test('Quick Feet speeds the Pokémon up when it has a status, and paralysis does not slow it', () => {
  const firstToMove = (setup: (battle: BattleState) => void) => {
    const battle = battleOf(pokemon(216, 'quick-feet', ['scratch']), pokemon(133, 'anticipation', ['tackle']));
    setup(battle);
    return play(battle, 'scratch', 'tackle').find((event) => event.type === 'move')?.side;
  };
  assert.equal(firstToMove(() => {}), 1);
  assert.equal(firstToMove(withStatus(0, 'par')), 0);
  assert.equal(firstToMove((battle) => {
    withStatus(0, 'par')(battle);
    withoutAbility(0)(battle);
  }), 1);
});

test('Normalize turns every move Normal-type and powers up the attacks', () => {
  const hyperVoice = (setup?: (battle: BattleState) => void) => damageDealt(pokemon(300, 'normalize', ['hyper-voice']), pokemon(143, 'immunity'), 'hyper-voice', setup);
  assert.ok(hyperVoice() > hyperVoice(withoutAbility(0)));

  const shocked = battleOf(pokemon(300, 'normalize', ['thunder-shock']), pokemon(94, 'cursed-body'));
  const events = play(shocked, 'thunder-shock');
  assert.equal(hpLost(shocked, 1), 0);
  assert.equal(eventsOn(events, 'immune', 1).length, 1);

  const grounded = battleOf(pokemon(300, 'normalize', ['thunder-wave']), pokemon(27, 'sand-veil'));
  play(grounded, 'thunder-wave');
  assert.equal(activeOn(grounded, 1).status?.kind, 'par');

  const ghostly = battleOf(pokemon(300, 'normalize', ['thunder-wave']), pokemon(94, 'cursed-body'));
  assert.equal(eventsOn(play(ghostly, 'thunder-wave'), 'immune', 1).length, 1);
  assert.equal(activeOn(ghostly, 1).status, null);
});

test('Normalize leaves the moves that pick their own type as they are', () => {
  const used = (move: string, setup: (battle: BattleState) => void = () => {}) => {
    const battle = battleOf(pokemon(300, 'normalize', [move]), pokemon(143, 'immunity'));
    setup(battle);
    const [announced] = eventsOn(play(battle, move), 'move', 0);
    return { type: announced.moveType, damage: hpLost(battle, 1) };
  };
  for (const move of ['hidden-power', 'judgment', 'multi-attack', 'revelation-dance', 'techno-blast', 'terrain-pulse', 'weather-ball']) {
    assert.ok(used(move).damage > 0, move);
    assert.deepEqual(used(move), used(move, withoutAbility(0)), move);
  }
  assert.equal(used('hidden-power').type, 'fighting');
  const sunny = (battle: BattleState) => Object.assign(battle.field, { weather: 'sun', weatherTurns: 5 });
  assert.equal(used('weather-ball', sunny).type, 'fire');
  const electrified = (battle: BattleState) => Object.assign(battle.field, { terrain: 'electric', terrainTurns: 5 });
  assert.equal(used('terrain-pulse', electrified).type, 'electric');
});

test('Normalize leaves Struggle without a type, so it still hits a Ghost', () => {
  const struggleInto = (setup: (battle: BattleState) => void = () => {}) => {
    const battle = battleOf(pokemon(300, 'normalize', ['tackle']), pokemon(94, 'cursed-body'));
    activeOn(battle, 0).pp.tackle = 0;
    setup(battle);
    play(battle, { type: 'move', move: STRUGGLE_MOVE });
    return hpLost(battle, 1);
  };
  assert.ok(struggleInto() > 0);
  assert.equal(struggleInto(), struggleInto(withoutAbility(0)));
});

test('Technician powers up moves of 60 power or less', () => {
  const hit = (ability: string, move: string) => damageDealt(pokemon(212, ability, [move]), pokemon(143, 'immunity'), move);
  assert.ok(hit('technician', 'aerial-ace') > hit('swarm', 'aerial-ace'));
  assert.equal(hit('technician', 'x-scissor'), hit('swarm', 'x-scissor'));
});

test('Leaf Guard blocks major statuses, out loud, in the sun only', () => {
  const sunny = battleOf(pokemon(324, 'drought', ['thunder-wave', 'confuse-ray']), pokemon(152, 'leaf-guard'));
  const events = play(sunny, 'thunder-wave');
  assert.equal(activeOn(sunny, 1).status, null);
  assert.equal(eventsOn(events, 'ability', 1).length, 1);
  play(sunny, 'confuse-ray');
  assert.ok(activeOn(sunny, 1).volatiles.confusion);

  const cloudy = battleOf(pokemon(143, 'immunity', ['thunder-wave']), pokemon(152, 'leaf-guard'));
  play(cloudy, 'thunder-wave');
  assert.equal(activeOn(cloudy, 1).status?.kind, 'par');
});

test('Super Luck raises the critical hit ratio', () => {
  const crits = (ability: string) => {
    const battle = battleOf(pokemon(198, ability, ['peck']), pokemon(143, 'immunity'), () => 0.1);
    return eventsOn(play(battle, 'peck'), 'damage', 1).map((event) => event.crit);
  };
  assert.deepEqual(crits('super-luck'), [true]);
  assert.deepEqual(crits('insomnia'), [false]);
});

test('Aftermath hurts the attacker by a quarter of its HP when a contact move knocks the Pokémon out', () => {
  const knockOut = (attacker: any, move: string) => {
    const battle = battleOf(attacker, pokemon(425, 'aftermath'));
    activeOn(battle, 1).hp = 1;
    return { battle, events: play(battle, move) };
  };
  const { battle, events } = knockOut(pokemon(6, 'blaze', ['crunch']), 'crunch');
  assert.deepEqual(eventsOn(events, 'hurt', 0).map((event) => [event.cause, event.amount]), [['ability', shareOf(activeOn(battle, 0).stats.hp, 1 / 4)]]);
  assert.equal(eventsOn(events, 'ability', 1).length, 1);

  assert.deepEqual(eventsOn(knockOut(pokemon(6, 'blaze', ['shadow-ball']), 'shadow-ball').events, 'ability', 1), []);
  assert.deepEqual(eventsOn(knockOut(pokemon(54, 'damp', ['crunch']), 'crunch').events, 'ability', 1), []);

});

test('Aftermath stays quiet while its holder survives the contact hit', () => {
  const battle = battleOf(pokemon(6, 'blaze', ['crunch']), pokemon(425, 'aftermath'));
  const events = play(battle, 'crunch');
  assert.ok(activeOn(battle, 1).hp > 0);
  assert.deepEqual(eventsOn(events, 'ability', 1), []);
  assert.equal(hpLost(battle, 0), 0);
});

test('Aftermath goes off before the recoil of the blow that knocked its holder out', () => {
  const knockOutWith = (attackerHp: (quarter: number) => number) => {
    const battle = battleOf(pokemon(6, 'blaze', ['flare-blitz']), pokemon(425, 'aftermath'));
    const quarter = shareOf(activeOn(battle, 0).stats.hp, 1 / 4);
    activeOn(battle, 0).hp = attackerHp(quarter);
    activeOn(battle, 1).hp = 1;
    const events = play(battle, 'flare-blitz');
    assert.equal(activeOn(battle, 0).hp, 0);
    assert.equal(eventsOn(events, 'ability', 1).length, 1);
    return { quarter, hurts: eventsOn(events, 'hurt', 0).map((event) => [event.cause, event.amount]) };
  };
  assert.deepEqual(knockOutWith(() => 1).hurts, [['ability', 1]]);
  const outlasting = knockOutWith((quarter) => quarter + 1);
  assert.deepEqual(outlasting.hurts, [['ability', outlasting.quarter], ['recoil', 1]]);
});

test('Aftermath waits for a draining move to heal the attacker first', () => {
  const battle = battleOf(pokemon(6, 'blaze', ['leech-life']), pokemon(425, 'aftermath'));
  activeOn(battle, 0).hp = 1;
  activeOn(battle, 1).hp = 1;
  const events = play(battle, 'leech-life');
  const healedThenHurt = events.filter((event: any) => event.side === 0 && (event.type === 'heal' || event.type === 'hurt')).map((event: any) => [event.type, event.amount]);
  assert.deepEqual(healedThenHurt, [['heal', 1], ['hurt', 2]]);
});

test('Aftermath leaves an attacker that another Aftermath already knocked out alone', () => {
  const battle = createBattle({
    id: 'sinnoh-doubles',
    slots: 2,
    random: () => 0.5,
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [pokemon(6, 'blaze', ['brutal-swing']), pokemon(143, 'immunity')] },
      { trainerId: 'b', name: 'Beto', entries: [pokemon(425, 'aftermath'), pokemon(425, 'aftermath')] },
    ],
  });
  const attacker = fighterAt(battle, { side: 0, slot: 0 });
  attacker.hp = 1;
  for (const slot of [0, 1]) fighterAt(battle, { side: 1, slot }).hp = 1;
  submit(battle, 0, { type: 'move', move: 0 }, { type: 'move', move: 0 });
  const events = submit(battle, 1, { type: 'move', move: 0 }, { type: 'move', move: 0 }) ?? [];
  assert.deepEqual([0, 1].map((slot) => fighterAt(battle, { side: 1, slot }).hp), [0, 0]);
  assert.equal(eventsOn(events, 'ability', 1).length, 1);
  assert.deepEqual(eventsOn(events, 'hurt', 0).map((event) => [event.cause, event.amount]), [['ability', 1]]);
});

test('Anticipation shudders when a foe knows a super effective attack', () => {
  const shudders = (moves: string[]) => notesOn(battleOf(pokemon(453, 'anticipation'), pokemon(143, 'immunity', moves)).intro, 0);
  assert.deepEqual(shudders(['splash', 'psychic']), ['shudder']);
  assert.deepEqual(shudders(['tackle']), []);
  assert.deepEqual(shudders(['calm-mind']), []);

  const doubles = createBattle({
    id: 'sinnoh-doubles',
    slots: 2,
    random: () => 0.5,
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [pokemon(453, 'anticipation'), pokemon(143, 'immunity')] },
      { trainerId: 'b', name: 'Beto', entries: [pokemon(143, 'immunity', ['psychic']), pokemon(143, 'immunity', ['tackle'])] },
    ],
  });
  assert.deepEqual(notesOn(doubles.intro, 0), ['shudder']);
});

test('Forewarn reveals the foe’s strongest move', () => {
  const battle = battleOf(pokemon(96, 'forewarn'), pokemon(143, 'immunity', ['splash', 'tackle', 'hyper-beam', 'body-slam']));
  assert.deepEqual(notesOn(battle.intro, 0), ['forewarn']);
  assert.deepEqual([...activeOn(battle, 1).revealedMoves], ['hyper-beam']);
});
