import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, submit } from '../battle.js';
import type { BattleEvent, BattleFighter, BattleState } from '../battle-types.js';
import { activeOf } from './state.js';
import type { RosterEntry } from '../../../catalog/domain/roster-entry.js';

const IVS = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let entries = 0;

const mon = (finalID: number, moves: string[], extra: Partial<RosterEntry> = {}): RosterEntry => ({
  id: `hits-${entries++}`, finalID, baseID: finalID, rarity: 'rare', shiny: false, level: 50, ivs: IVS, learned: moves, moveset: moves, ...extra,
});

const withoutAbilities = (battle: BattleState): BattleState => {
  for (const side of battle.sides) for (const fighter of side.team) fighter.ability = null;
  return battle;
};

const duel = (mine: RosterEntry | RosterEntry[], theirs: RosterEntry | RosterEntry[], roll = 0.5): BattleState =>
  withoutAbilities(createBattle({ id: 'hits', random: () => roll, sides: [{ trainerId: 'a', name: 'Ana', entries: [mine].flat() }, { trainerId: 'b', name: 'Beto', entries: [theirs].flat() }] }));

const pair = (mine: RosterEntry[], theirs: RosterEntry[], roll = 0.5): BattleState =>
  withoutAbilities(createBattle({ id: 'hits-doubles', slots: 2, random: () => roll, sides: [{ trainerId: 'a', name: 'Ana', entries: mine }, { trainerId: 'b', name: 'Beto', entries: theirs }] }));

const moveIndex = (fighter: BattleFighter, move: string): number => fighter.moves.findIndex((known) => known.id === move);

function playTurn(battle: BattleState, mine: string, theirs: string): BattleEvent[] {
  submit(battle, 0, { type: 'move', move: moveIndex(activeOf(battle, 0), mine) });
  return submit(battle, 1, { type: 'move', move: moveIndex(activeOf(battle, 1), theirs) }) ?? [];
}

const damageTo = (events: BattleEvent[], side: number): number =>
  events.reduce((sum, event) => sum + (event.type === 'damage' && event.side === side ? event.amount : 0), 0);

const hitCount = (events: BattleEvent[], side: number): number => events.filter((event) => event.type === 'damage' && event.side === side).length;

const snorlax = (moves: string[] = ['splash']) => mon(143, moves);
const avalugg = (moves: string[] = ['splash']) => mon(713, moves);

test('Dire Claw leaves a status half the time', () => {
  const clawed = (roll: number) => {
    const battle = duel(mon(68, ['dire-claw']), snorlax(), roll);
    playTurn(battle, 'dire-claw', 'splash');
    return activeOf(battle, 1).status?.kind ?? null;
  };
  assert.equal(clawed(0.49), 'par');
  assert.equal(clawed(0.5), null);
});

test('Sparkling Aria cures a burned target and leaves any other status alone', () => {
  const sung = (status: 'brn' | 'par' | null) => {
    const battle = duel(mon(9, ['sparkling-aria']), snorlax());
    if (status) activeOf(battle, 1).status = { kind: status, turns: 0 };
    playTurn(battle, 'sparkling-aria', 'splash');
    return activeOf(battle, 1).status?.kind ?? null;
  };
  assert.deepEqual([sung('brn'), sung('par'), sung(null)], [null, 'par', null]);
});

test('Psychic Noise announces that its target can no longer heal', () => {
  const battle = duel(mon(65, ['psychic-noise']), snorlax());
  const events = playTurn(battle, 'psychic-noise', 'splash');
  assert.ok(events.some((event) => event.type === 'volatile' && event.side === 1 && event.kind === 'healblock'));
});

test('Core Enforcer announces that it suppressed the ability of a foe that already moved', () => {
  const battle = duel(mon(718, ['core-enforcer']), snorlax());
  activeOf(battle, 1).ability = 'thick-fat';
  activeOf(battle, 0).stats.spd = 1;
  const events = playTurn(battle, 'core-enforcer', 'splash');
  assert.ok(events.some((event) => event.type === 'volatile' && event.side === 1 && event.kind === 'gastroacid'));
});

test('Core Enforcer also suppresses a foe that already moved when its ability does nothing in battle', () => {
  const battle = duel(mon(718, ['core-enforcer']), snorlax());
  activeOf(battle, 1).ability = 'run-away';
  activeOf(battle, 0).stats.spd = 1;
  playTurn(battle, 'core-enforcer', 'splash');
  assert.equal(activeOf(battle, 1).volatiles.gastroAcid, true);
});

test('Stone Axe scatters Stealth Rock once, and a second axe leaves it as it was', () => {
  const battle = duel(mon(76, ['stone-axe'], { battleLevel: 30 }), [snorlax(), snorlax()]);
  const scattered = (events: BattleEvent[]) => events.filter((event) => event.type === 'sideStart' && event.side === 1 && event.kind === 'stealthrock').length;
  assert.equal(scattered(playTurn(battle, 'stone-axe', 'splash')), 1);
  assert.equal(battle.sides[1].hazards.stealthrock, true);
  assert.equal(scattered(playTurn(battle, 'stone-axe', 'splash')), 0);
});

test('Burn Up takes away only the Fire type, and a user that faints with its target keeps its types', () => {
  const burned = (foeMove: string) => {
    const battle = duel([mon(6, ['burn-up']), snorlax()], [mon(445, [foeMove]), snorlax()]);
    const foe = activeOf(battle, 1);
    foe.stats.spd = 999;
    if (foeMove === 'destiny-bond') foe.hp = 1;
    const events = playTurn(battle, 'burn-up', foeMove);
    return { types: activeOf(battle, 0).types, retyped: events.some((event) => event.type === 'types' && event.side === 0) };
  };
  assert.deepEqual(burned('splash'), { types: ['flying'], retyped: true });
  assert.deepEqual(burned('destiny-bond'), { types: ['fire', 'flying'], retyped: false });
});

test('a U-turn user knocked out by a Rocky Helmet is replaced like any fainted fighter instead of switching out', () => {
  const uTurn = (userHp: number | null) => {
    const battle = duel([mon(68, ['u-turn']), snorlax(), mon(25, ['splash'])], [mon(143, ['splash'], { heldItem: 'rocky-helmet' }), snorlax()]);
    if (userHp !== null) activeOf(battle, 0).hp = userHp;
    return playTurn(battle, 'u-turn', 'splash').flatMap((event) => (['switchOut', 'faint', 'replace'].includes(event.type) ? [event.type] : []));
  };
  assert.deepEqual(uTurn(null), ['switchOut']);
  assert.deepEqual(uTurn(1), ['faint', 'replace']);
});

test('two Plasma Fists in one turn start the ion deluge once', () => {
  const battle = pair([mon(68, ['plasma-fists']), mon(68, ['plasma-fists'])], [snorlax(), snorlax()]);
  const aim = { side: 1, slot: 0 };
  submit(battle, 0, { type: 'move', move: 0, aim }, { type: 'move', move: 0, aim });
  const events = submit(battle, 1, { type: 'move', move: 0 }, { type: 'move', move: 0 }) ?? [];
  assert.equal(events.filter((event) => event.type === 'fieldStart' && event.kind === 'iondeluge').length, 1);
});

test('a two-to-five hit move strikes two, three, four or five times by the odds of the games', () => {
  const strikes = (roll: number, ability: string | null = null) => {
    const battle = duel(mon(3, ['bullet-seed']), avalugg(), roll);
    activeOf(battle, 0).ability = ability;
    return hitCount(playTurn(battle, 'bullet-seed', 'splash'), 1);
  };
  assert.deepEqual([0.34, 0.35, 0.69, 0.7, 0.84, 0.85].map((roll) => strikes(roll)), [2, 3, 3, 4, 4, 5]);
  assert.equal(strikes(0, 'skill-link'), 5);
});

test('a move with a fixed number of hits always strikes that many times', () => {
  const battle = duel(mon(68, ['double-kick']), avalugg(), 0.99);
  assert.equal(hitCount(playTurn(battle, 'double-kick', 'splash'), 1), 2);
});

const struckWhileHidden = (hiding: string, attack: string, abilities: { mine?: string; theirs?: string } = {}) => {
  const battle = duel(mon(68, [attack]), snorlax([hiding]), 0.1);
  if (abilities.mine) activeOf(battle, 0).ability = abilities.mine;
  if (abilities.theirs) activeOf(battle, 1).ability = abilities.theirs;
  activeOf(battle, 0).stats.spd = 1;
  return damageTo(playTurn(battle, attack, hiding), 1) > 0;
};

test('a multi-hit move that knocks out its target counts its hits after the target faints', () => {
  const battle = duel(mon(107, ['double-kick']), snorlax());
  const target = activeOf(battle, 1);
  const [firstHit] = playTurn(duel(mon(107, ['double-kick']), snorlax()), 'double-kick', 'splash').flatMap((event) => (event.type === 'damage' ? [event.amount] : []));
  target.hp = firstHit + 1;
  const shown = playTurn(battle, 'double-kick', 'splash').flatMap((event) => (['damage', 'faint', 'hits'].includes(event.type) ? [event.type] : []));
  assert.deepEqual(shown, ['damage', 'damage', 'faint', 'hits']);
});

test('Scale Shot changes the stats of its user after its hit count', () => {
  const shown = playTurn(duel(mon(445, ['scale-shot']), avalugg()), 'scale-shot', 'splash').flatMap((event) => (event.type === 'hits' || event.type === 'boost' ? [event.type] : []));
  assert.deepEqual(shown, ['hits', 'boost', 'boost']);
});

test('only the moves that reach the sky, the ground or the sea hit a target hidden there', () => {
  const reaching: [string, string[]][] = [
    ['fly', ['gust', 'twister', 'thunder', 'sky-uppercut', 'hurricane', 'smack-down', 'thousand-arrows']],
    ['bounce', ['gust']],
    ['sky-drop', ['gust']],
    ['dig', ['earthquake', 'magnitude', 'fissure']],
    ['dive', ['surf', 'whirlpool']],
  ];
  for (const [hiding, attacks] of reaching) {
    for (const attack of attacks) assert.equal(struckWhileHidden(hiding, attack), true, `${attack} against ${hiding}`);
    assert.equal(struckWhileHidden(hiding, 'tackle'), false, `tackle against ${hiding}`);
  }
});

test('nothing reaches a target vanished by Phantom Force or Shadow Force', () => {
  for (const hiding of ['phantom-force', 'shadow-force']) {
    for (const attack of ['tackle', 'gust', 'earthquake', 'surf']) assert.equal(struckWhileHidden(hiding, attack), false, `${attack} against ${hiding}`);
  }
});

test('No Guard on either side lands a hit on a hidden target', () => {
  assert.equal(struckWhileHidden('fly', 'tackle', { mine: 'no-guard' }), true);
  assert.equal(struckWhileHidden('fly', 'tackle', { theirs: 'no-guard' }), true);
});

const lands = (move: string, roll: number, setUp: (battle: BattleState) => void = () => {}) => {
  const battle = duel(mon(68, [move]), snorlax(['harden']), roll);
  setUp(battle);
  return damageTo(playTurn(battle, move, 'harden'), 1) > 0;
};

test('a one-hit knock out lands with a chance of 30 percent plus the level gap', () => {
  const drilled = (roll: number) => {
    const battle = duel(mon(68, ['horn-drill'], { battleLevel: 60 }), mon(143, ['splash'], { battleLevel: 40 }), roll);
    return damageTo(playTurn(battle, 'horn-drill', 'splash'), 1) > 0;
  };
  assert.deepEqual([drilled(0.45), drilled(0.5)], [true, false]);
});

test('No Guard on the target makes every move land on it', () => {
  assert.equal(lands('dynamic-punch', 0.9, (battle) => { activeOf(battle, 1).ability = 'no-guard'; }), true);
  assert.equal(lands('dynamic-punch', 0.9), false);
});

test('after Lock-On the next move cannot miss, and neither can a move against a floating Telekinesis target', () => {
  const locked = (setUpMove: string) => {
    const battle = duel(mon(68, [setUpMove, 'dynamic-punch']), snorlax(), 0.9);
    playTurn(battle, setUpMove, 'splash');
    return damageTo(playTurn(battle, 'dynamic-punch', 'splash'), 1) > 0;
  };
  assert.equal(locked('lock-on'), true);
  assert.equal(locked('telekinesis'), true);
  assert.equal(locked('splash'), false);
});

const inWeather = (weather: BattleState['field']['weather']) => (battle: BattleState) => {
  battle.field.weather = weather;
  battle.field.weatherTurns = 5;
};

test('Blizzard never misses in snow, Thunder and Hurricane never miss in rain, and Hurricane only lands half the time in the sun', () => {
  assert.equal(lands('blizzard', 0.9, inWeather('snow')), true);
  assert.equal(lands('blizzard', 0.9), false);
  assert.equal(lands('thunder', 0.9, inWeather('rain')), true);
  assert.equal(lands('hurricane', 0.9, inWeather('rain')), true);
  assert.equal(lands('hurricane', 0.9), false);
  assert.equal(lands('hurricane', 0.6, inWeather('sun')), false);
  assert.equal(lands('hurricane', 0.6), true);
});

test("an Unaware target ignores the attacker's raised accuracy", () => {
  const raised = (ability: string | null) => lands('dynamic-punch', 0.6, (battle) => {
    activeOf(battle, 0).boosts.acc = 1;
    activeOf(battle, 1).ability = ability;
  });
  assert.deepEqual([raised(null), raised('unaware')], [true, false]);
});

test("Unaware, Keen Eye, Foresight and Miracle Eye ignore the target's raised evasion but not its lowered one", () => {
  const evasive = (evasion: number, roll: number, setUp: (battle: BattleState) => void) => lands('dynamic-punch', roll, (battle) => {
    activeOf(battle, 1).boosts.eva = evasion;
    setUp(battle);
  });
  const ways: [string, (battle: BattleState) => void][] = [
    ['nothing', () => {}],
    ['unaware', (battle) => { activeOf(battle, 0).ability = 'unaware'; }],
    ['keen eye', (battle) => { activeOf(battle, 0).ability = 'keen-eye'; }],
    ['foresight', (battle) => { activeOf(battle, 1).volatiles.foresight = true; }],
    ['miracle eye', (battle) => { activeOf(battle, 1).volatiles.miracleEye = true; }],
  ];
  const throughRaised = ways.map(([name, setUp]) => [name, evasive(1, 0.45, setUp)]);
  assert.deepEqual(throughRaised, [['nothing', false], ['unaware', true], ['keen eye', true], ['foresight', true], ['miracle eye', true]]);
  const throughLowered = ways.map(([name, setUp]) => [name, evasive(-1, 0.6, setUp)]);
  assert.deepEqual(throughLowered, ways.map(([name]) => [name, true]));
});

test('gravity makes moves five thirds as accurate', () => {
  const pulled = (roll: number) => lands('dynamic-punch', roll, (battle) => { battle.field.rooms.gravity = 5; });
  assert.deepEqual([pulled(0.8), pulled(0.85)], [true, false]);
});

test('a 50 percent move misses on a roll of exactly one half', () => {
  assert.deepEqual([lands('dynamic-punch', 0.49), lands('dynamic-punch', 0.5)], [true, false]);
});
