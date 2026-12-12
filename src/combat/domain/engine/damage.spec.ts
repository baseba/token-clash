import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, needsAction, submit, validActions } from '../battle.js';
import type { BattleEvent, BattleFighter, BattleMove, BattleState } from '../battle-types.js';
import { moveData } from '../moves.js';
import { rng, type Random } from '../../../shared/domain/random.js';
import { activeOf } from './state.js';
import { blockedByProtection } from './damage.js';
import type { RosterEntry } from '../../../catalog/domain/roster-entry.js';

const IVS = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let entries = 0;

const mon = (finalID: number, moves: string[], extra: Partial<RosterEntry> = {}): RosterEntry => ({
  id: `damage-${entries++}`, finalID, baseID: finalID, rarity: 'rare', shiny: false, level: 50, ivs: IVS, learned: moves, moveset: moves, ...extra,
});

const duel = (mine: RosterEntry | RosterEntry[], theirs: RosterEntry | RosterEntry[], random: Random = rng('damage')): BattleState =>
  createBattle({ id: 'damage', random, sides: [{ trainerId: 'a', name: 'Ana', entries: [mine].flat() }, { trainerId: 'b', name: 'Beto', entries: [theirs].flat() }] });

const moveIndex = (fighter: BattleFighter, move: string): number => fighter.moves.findIndex((known) => known.id === move);

function playTurn(battle: BattleState, mine: string, theirs: string): BattleEvent[] {
  submit(battle, 0, { type: 'move', move: moveIndex(activeOf(battle, 0), mine) });
  return submit(battle, 1, { type: 'move', move: moveIndex(activeOf(battle, 1), theirs) }) ?? [];
}

const damageTo = (events: BattleEvent[], side: number): number =>
  events.reduce((sum, event) => sum + (event.type === 'damage' && event.side === side ? event.amount : 0), 0);

const hitsOn = (events: BattleEvent[], side: number): number[] =>
  events.flatMap((event) => (event.type === 'damage' && event.side === side ? [event.amount] : []));

const snorlax = (moves: string[] = ['splash']) => mon(143, moves);
const blissey = (moves: string[] = ['splash']) => mon(242, moves);
const avalugg = (moves: string[] = ['splash']) => mon(713, moves);

test('a fighter is never blocked by its own Protect, and a move with no target is never blocked', () => {
  const battle = duel(mon(68, ['tackle']), snorlax());
  const user = activeOf(battle, 0);
  user.volatiles.protect = { turn: battle.turn, kind: 'protect' };
  const base = moveData('tackle');
  assert.ok(base);
  const tackle: BattleMove = { ...base, flags: [...base.flags], effectivePriority: base.priority, slot: 0, lock: { move: 0 } };
  assert.equal(blockedByProtection(battle, user, user, tackle), false);
  assert.equal(blockedByProtection(battle, user, null, tackle), false);
  assert.ok(!battle.events.some((event) => event.type === 'protected'));
});

test('Crafty Shield stops status moves but lets attacks through', () => {
  const glared = duel(mon(23, ['glare']), snorlax(['crafty-shield']));
  const events = playTurn(glared, 'glare', 'crafty-shield');
  assert.ok(events.some((event) => event.type === 'protected' && event.side === 1));
  assert.equal(activeOf(glared, 1).status, null);
  const tackled = duel(mon(68, ['tackle']), snorlax(['crafty-shield']));
  assert.ok(damageTo(playTurn(tackled, 'tackle', 'crafty-shield'), 1) > 0);
});

test("touching King's Shield lowers the attacker's Attack by one stage", () => {
  const battle = duel(mon(68, ['tackle']), mon(681, ['kings-shield']));
  playTurn(battle, 'tackle', 'kings-shield');
  assert.equal(activeOf(battle, 0).boosts.atk, -1);
});

test('Last Respects gains 50 power for each fainted teammate', () => {
  const respects = (fainted: number) => {
    const battle = duel([mon(972, ['last-respects']), mon(25, ['splash']), mon(26, ['splash']), mon(172, ['splash'])], avalugg(), () => 0.5);
    for (const teammate of battle.sides[0].team.slice(1, 1 + fainted)) teammate.hp = 0;
    return damageTo(playTurn(battle, 'last-respects', 'splash'), 1);
  };
  const alone = respects(0);
  assert.ok(alone > 0);
  assert.ok(Math.abs(respects(2) / alone - 3) < 0.25, `${respects(2)} against ${alone}`);
});

test('Misty Terrain halves the Dragon moves that hit a grounded foe and leaves other types alone', () => {
  const onMistyTerrain = (move: string) => {
    const plain = duel(mon(230, [move]), blissey(), () => 0.5);
    const misty = duel(mon(230, [move]), blissey(), () => 0.5);
    for (const battle of [plain, misty]) activeOf(battle, 0).ability = null;
    misty.field.terrain = 'misty';
    misty.field.terrainTurns = 5;
    return damageTo(playTurn(misty, move, 'splash'), 1) / damageTo(playTurn(plain, move, 'splash'), 1);
  };
  const dragon = onMistyTerrain('dragon-pulse');
  assert.ok(dragon > 0.45 && dragon < 0.55, `${dragon}`);
  assert.equal(onMistyTerrain('surf'), 1);
});

test('a sandstorm raises the Special Defense of a Rock-type foe by half and leaves its Defense alone', () => {
  const inSand = (move: string) => {
    const clear = duel(mon(143, [move]), mon(76, ['splash']), () => 0.5);
    const sand = duel(mon(143, [move]), mon(76, ['splash']), () => 0.5);
    for (const battle of [clear, sand]) for (const side of [0, 1]) activeOf(battle, side).ability = null;
    sand.field.weather = 'sand';
    sand.field.weatherTurns = 5;
    return damageTo(playTurn(sand, move, 'splash'), 1) / damageTo(playTurn(clear, move, 'splash'), 1);
  };
  const special = inSand('flamethrower');
  assert.ok(special > 0.6 && special < 0.73, `${special}`);
  assert.equal(inSand('tackle'), 1);
});

test('Rising Voltage doubles on Electric Terrain, Expanding Force and Psyblade grow by half on theirs', () => {
  const boosted = (attacker: RosterEntry, move: string, terrain: string) => {
    const plain = duel(attacker, blissey(), () => 0.5);
    const onTerrain = duel(attacker, blissey(), () => 0.5);
    for (const battle of [plain, onTerrain]) activeOf(battle, 0).ability = null;
    onTerrain.field.terrain = terrain;
    onTerrain.field.terrainTurns = 5;
    return damageTo(playTurn(onTerrain, move, 'splash'), 1) / damageTo(playTurn(plain, move, 'splash'), 1);
  };
  const voltage = boosted(mon(25, ['rising-voltage']), 'rising-voltage', 'electric');
  assert.ok(voltage > 2.3 && voltage < 2.8, `${voltage}`);
  const force = boosted(mon(65, ['expanding-force']), 'expanding-force', 'psychic');
  assert.ok(force > 1.8 && force < 2.1, `${force}`);
  const psyblade = boosted(mon(1010, ['psyblade'], { battleLevel: 50 }), 'psyblade', 'electric');
  assert.ok(psyblade > 1.4 && psyblade < 1.6, `${psyblade}`);
});

test('Smelling Salts hits a paralyzed foe twice as hard and cures it', () => {
  const salts = (paralyzed: boolean) => {
    const battle = duel(mon(68, ['smelling-salts']), blissey(), () => 0.5);
    if (paralyzed) activeOf(battle, 1).status = { kind: 'par', turns: 0 };
    return { battle, damage: damageTo(playTurn(battle, 'smelling-salts', 'splash'), 1) };
  };
  const healthy = salts(false);
  const cured = salts(true);
  assert.ok(Math.abs(cured.damage / healthy.damage - 2) < 0.1, `${cured.damage} against ${healthy.damage}`);
  assert.equal(activeOf(cured.battle, 1).status, null);
});

test('Salt Cure leaves the foe losing an eighth of its HP every turn, and only once', () => {
  const battle = duel(mon(932, ['salt-cure']), blissey(), () => 0.5);
  const events = playTurn(battle, 'salt-cure', 'splash');
  assert.ok(events.some((event) => event.type === 'volatile' && event.side === 1 && event.kind === 'saltcure'));
  const blisseyHp = activeOf(battle, 1).stats.hp;
  assert.ok(events.some((event) => event.type === 'hurt' && event.side === 1 && event.cause === 'saltcure' && event.amount === Math.floor(blisseyHp / 8)));
  const again = playTurn(battle, 'salt-cure', 'splash');
  assert.ok(!again.some((event) => event.type === 'volatile' && event.kind === 'saltcure'));
  assert.ok(again.some((event) => event.type === 'hurt' && event.cause === 'saltcure'));
});

test('Spectral Thief steals the raised stats of its target and leaves the lowered ones', () => {
  const battle = duel(mon(802, ['spectral-thief']), avalugg(), () => 0.5);
  const target = activeOf(battle, 1);
  target.boosts.atk = 2;
  target.boosts.spd = 1;
  target.boosts.def = -1;
  const events = playTurn(battle, 'spectral-thief', 'splash');
  assert.deepEqual([target.boosts.atk, target.boosts.spd, target.boosts.def], [0, 0, -1]);
  const thief = activeOf(battle, 0);
  assert.deepEqual([thief.boosts.atk, thief.boosts.spd, thief.boosts.def], [2, 1, 0]);
  const stolen = events.flatMap((event) => (event.type === 'boost' && event.side === 1 ? [[event.stat, event.by, event.stage]] : []));
  assert.deepEqual(stolen, [['atk', -2, 0], ['spd', -1, 0]]);
});

test('Spectral Thief against a target with nothing raised only hits', () => {
  const battle = duel(mon(802, ['spectral-thief']), avalugg(), () => 0.5);
  activeOf(battle, 1).boosts.def = -1;
  const events = playTurn(battle, 'spectral-thief', 'splash');
  assert.ok(!events.some((event) => event.type === 'boost'));
  assert.equal(activeOf(battle, 0).boosts.def, 0);
});

test('in the sun Thunder only lands half the time', () => {
  const thunderHits = (roll: number, weather: 'sun' | null) => {
    const battle = duel(mon(25, ['thunder']), blissey(), () => roll);
    battle.field.weather = weather;
    battle.field.weatherTurns = 5;
    return damageTo(playTurn(battle, 'thunder', 'splash'), 1) > 0;
  };
  assert.deepEqual([0.4, 0.5, 0.6].map((roll) => thunderHits(roll, 'sun')), [true, false, false]);
  assert.equal(thunderHits(0.6, null), true);
});

test('Wonder Skin makes a status move land only half the time', () => {
  const paralyzed = (roll: number) => {
    const battle = duel(mon(23, ['glare']), snorlax(), () => roll);
    activeOf(battle, 1).ability = 'wonder-skin';
    playTurn(battle, 'glare', 'splash');
    return activeOf(battle, 1).status?.kind === 'par';
  };
  assert.deepEqual([0.4, 0.5, 0.6].map(paralyzed), [true, false, false]);
});

test('Collision Course hits a third harder when it is super effective', () => {
  const struck = (types: string[]) => {
    const battle = duel(mon(1007, ['collision-course'], { battleLevel: 30 }), blissey(), () => 0.5);
    activeOf(battle, 1).types = types;
    return damageTo(playTurn(battle, 'collision-course', 'splash'), 1);
  };
  const superEffectiveRatio = struck(['normal']) / struck(['water']);
  assert.ok(superEffectiveRatio > 2.55 && superEffectiveRatio < 2.8, `${superEffectiveRatio}`);
});

test('a fire move fizzles in heavy rain and a water move in harsh sun, the rest still hit', () => {
  const strike = (attacker: RosterEntry, move: string, weather: 'heavyrain' | 'harshsun') => {
    const battle = duel(attacker, blissey(), () => 0.5);
    battle.field.weather = weather;
    battle.field.weatherTurns = 5;
    return playTurn(battle, move, 'splash');
  };
  const steamed = strike(mon(6, ['flamethrower']), 'flamethrower', 'heavyrain');
  assert.ok(steamed.some((event) => event.type === 'fizzle' && event.side === 0 && event.weather === 'heavyrain'));
  assert.equal(damageTo(steamed, 1), 0);
  const evaporated = strike(mon(9, ['surf']), 'surf', 'harshsun');
  assert.ok(evaporated.some((event) => event.type === 'fizzle' && event.side === 0 && event.weather === 'harshsun'));
  assert.equal(damageTo(evaporated, 1), 0);
  assert.ok(damageTo(strike(mon(9, ['surf']), 'surf', 'heavyrain'), 1) > 0);
  assert.ok(damageTo(strike(mon(6, ['flamethrower']), 'flamethrower', 'harshsun'), 1) > 0);
});

test('a one-hit knock out does nothing against a higher level foe', () => {
  const battle = duel(mon(131, ['sheer-cold'], { battleLevel: 50 }), snorlax(), () => 0);
  const events = playTurn(battle, 'sheer-cold', 'splash');
  assert.ok(events.some((event) => event.type === 'nothing' && event.side === 0));
  assert.equal(damageTo(events, 1), 0);
});

test('with Parental Bond the second hit lands at a quarter of the power', () => {
  const battle = duel(mon(115, ['body-slam']), blissey(), () => 0.5);
  activeOf(battle, 0).ability = 'parental-bond';
  const [first, second] = hitsOn(playTurn(battle, 'body-slam', 'splash'), 1);
  assert.ok(second > 0 && second < first / 3, `${second} against ${first}`);
});

test('Bide stores the damage it takes and pays it back doubled', () => {
  const battle = duel(blissey(['bide']), blissey(['tackle']), () => 0.5);
  const turnEvents = () => {
    if (needsAction(battle, 0)) submit(battle, 0, { type: 'move', move: 0 });
    return submit(battle, 1, { type: 'move', move: 0 }) ?? [];
  };
  const taken = damageTo(turnEvents(), 0) + damageTo(turnEvents(), 0);
  const paid = damageTo(turnEvents(), 1);
  assert.ok(taken > 0);
  assert.ok(2 * taken < activeOf(battle, 1).stats.hp);
  assert.equal(paid, 2 * taken);
});

test('draining a Liquid Ooze foe hurts the user instead of healing it', () => {
  const battle = duel(mon(3, ['giga-drain']), mon(73, ['splash']), () => 0.5);
  const drainer = activeOf(battle, 0);
  drainer.hp = Math.floor(drainer.stats.hp / 2);
  activeOf(battle, 1).ability = 'liquid-ooze';
  const events = playTurn(battle, 'giga-drain', 'splash');
  assert.ok(events.some((event) => event.type === 'ability' && event.side === 1));
  assert.ok(events.some((event) => event.type === 'hurt' && event.side === 0 && event.cause === 'ooze'));
  assert.ok(drainer.hp < Math.floor(drainer.stats.hp / 2));
});

test('Feint lifts Protect with a message and still hits, and against an unprotected foe it only hits', () => {
  const protectedFoe = duel(mon(68, ['feint']), snorlax(['protect']), () => 0.5);
  const broken = playTurn(protectedFoe, 'feint', 'protect');
  assert.ok(broken.some((event) => event.type === 'protectBroken' && event.side === 1));
  assert.ok(damageTo(broken, 1) > 0);
  const openFoe = duel(mon(68, ['feint']), snorlax(), () => 0.5);
  const plain = playTurn(openFoe, 'feint', 'splash');
  assert.ok(!plain.some((event) => event.type === 'protectBroken'));
  assert.ok(damageTo(plain, 1) > 0);
});

test('in a two-slot battle Feint lifts Protect and Wide Guard for the moves that come after it', () => {
  const battle = createBattle({
    id: 'feint',
    slots: 2,
    random: () => 0.5,
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [mon(68, ['feint']), mon(76, ['rock-slide'])] },
      { trainerId: 'b', name: 'Beto', entries: [snorlax(['protect']), snorlax(['wide-guard'])] },
    ],
  });
  submit(battle, 0, { type: 'move', move: 0, aim: { side: 1, slot: 0 } }, { type: 'move', move: 0 });
  const events = submit(battle, 1, { type: 'move', move: 0 }, { type: 'move', move: 0 }) ?? [];
  const struck = (slot: number) => events.filter((event) => event.type === 'damage' && event.side === 1 && event.slot === slot).length;
  assert.deepEqual([struck(0), struck(1)], [2, 1]);
  assert.ok(!events.some((event) => event.type === 'protected'));
});

test('in a two-slot battle Feint lifts a Wide Guard its target did not raise', () => {
  const battle = createBattle({
    id: 'feint-guard',
    slots: 2,
    random: () => 0.5,
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [mon(68, ['feint']), mon(76, ['rock-slide'])] },
      { trainerId: 'b', name: 'Beto', entries: [snorlax(), snorlax(['wide-guard'])] },
    ],
  });
  submit(battle, 0, { type: 'move', move: 0, aim: { side: 1, slot: 0 } }, { type: 'move', move: 0 });
  const events = submit(battle, 1, { type: 'move', move: 0 }, { type: 'move', move: 0 }) ?? [];
  const struck = (slot: number) => events.filter((event) => event.type === 'damage' && event.side === 1 && event.slot === slot).length;
  assert.ok(events.some((event) => event.type === 'protectBroken' && event.side === 1 && event.slot === 0));
  assert.deepEqual([struck(0), struck(1)], [2, 1]);
});

test('Feint lifts nothing when the target is immune to it or its Protect is from an earlier turn', () => {
  const ghost = duel(mon(68, ['feint']), mon(94, ['protect']), () => 0.5);
  const immune = playTurn(ghost, 'feint', 'protect');
  assert.ok(!immune.some((event) => event.type === 'protectBroken'));
  assert.ok(immune.some((event) => event.type === 'immune' && event.side === 1));
  const stale = duel(mon(68, ['feint']), snorlax(), () => 0.5);
  activeOf(stale, 1).volatiles.protect = { turn: stale.turn - 1, kind: 'protect' };
  const plain = playTurn(stale, 'feint', 'splash');
  assert.ok(!plain.some((event) => event.type === 'protectBroken'));
  assert.ok(damageTo(plain, 1) > 0);
});

test('a foe whose Protect Feint lifted can protect again the next turn without risking a failure', () => {
  const battle = duel(mon(68, ['feint']), snorlax(['protect']), () => 0.5);
  assert.ok(playTurn(battle, 'feint', 'protect').some((event) => event.type === 'protectBroken'));
  assert.ok(playTurn(battle, 'feint', 'protect').some((event) => event.type === 'protectBroken'));
});

test('Feint stopped by Psychic Terrain or a miss leaves Protect up', () => {
  const onTerrain = duel(mon(68, ['feint']), snorlax(['protect']), () => 0.5);
  onTerrain.field.terrain = 'psychic';
  onTerrain.field.terrainTurns = 5;
  const blocked = playTurn(onTerrain, 'feint', 'protect');
  assert.ok(blocked.some((event) => event.type === 'immune' && event.side === 1));
  assert.ok(!blocked.some((event) => event.type === 'protectBroken'));
  const evasive = duel(mon(68, ['feint']), snorlax(['protect']), () => 0.5);
  activeOf(evasive, 0).ability = null;
  activeOf(evasive, 1).boosts.eva = 6;
  const missed = playTurn(evasive, 'feint', 'protect');
  assert.ok(missed.some((event) => event.type === 'miss' && event.side === 0));
  assert.ok(!missed.some((event) => event.type === 'protectBroken'));
});

const withoutAbilities = (battle: BattleState): BattleState => {
  for (const side of battle.sides) for (const fighter of side.team) fighter.ability = null;
  return battle;
};

const TANK_HP = 5000;

const withTankFoes = (battle: BattleState): BattleState => {
  for (const foe of battle.sides[1].team) {
    foe.stats.hp = TANK_HP;
    foe.hp = TANK_HP;
  }
  return battle;
};

const plainDuel = (mine: RosterEntry | RosterEntry[], theirs: RosterEntry | RosterEntry[], roll = 0.5): BattleState =>
  withTankFoes(withoutAbilities(duel(mine, theirs, () => roll)));

const ratio = (boosted: number, plain: number): number => {
  assert.ok(plain > 0, `the plain hit dealt ${plain}`);
  return boosted / plain;
};

const near = (value: number, expected: number, slack = 0.15): void => assert.ok(Math.abs(value - expected) < slack, `${value} is not near ${expected}`);

test('a move that bypasses substitutes and an Infiltrator reach the fighter behind one, a plain move only hits the doll', () => {
  const behindSubstitute = (attacker: RosterEntry, move: string, ability: string | null = null) => {
    const battle = plainDuel(attacker, snorlax());
    activeOf(battle, 0).ability = ability;
    activeOf(battle, 1).volatiles.substitute = 500;
    return playTurn(battle, move, 'splash');
  };
  const voiced = behindSubstitute(mon(25, ['hyper-voice']), 'hyper-voice');
  assert.ok(damageTo(voiced, 1) > 0);
  assert.ok(!voiced.some((event) => event.type === 'subDamage'));
  const infiltrated = behindSubstitute(mon(68, ['tackle']), 'tackle', 'infiltrator');
  assert.ok(damageTo(infiltrated, 1) > 0);
  assert.ok(!infiltrated.some((event) => event.type === 'subDamage'));
  const blocked = behindSubstitute(mon(68, ['tackle']), 'tackle');
  assert.equal(damageTo(blocked, 1), 0);
  assert.ok(blocked.some((event) => event.type === 'subDamage' && event.side === 1));
});

test("a status move gets through King's Shield, Obstruct and Silk Trap but not through Protect", () => {
  const glaredThrough = (shield: string) => {
    const battle = plainDuel(mon(23, ['glare']), snorlax([shield]));
    playTurn(battle, 'glare', shield);
    return activeOf(battle, 1).status?.kind ?? null;
  };
  assert.deepEqual(['kings-shield', 'obstruct', 'silk-trap', 'protect'].map(glaredThrough), ['par', 'par', 'par', null]);
});

test('Quick Guard stops a priority move and lets a normal one through', () => {
  const struck = (move: string) => damageTo(playTurn(plainDuel(mon(68, [move]), snorlax(['quick-guard'])), move, 'quick-guard'), 1);
  assert.equal(struck('quick-attack'), 0);
  assert.ok(struck('tackle') > 0);
});

test('touching a protecting shield punishes the attacker, and a move that does not touch it gets away clean', () => {
  const touched = (shield: string, move = 'tackle') => {
    const battle = plainDuel(mon(68, [move]), snorlax([shield]));
    const events = playTurn(battle, move, shield);
    const attacker = activeOf(battle, 0);
    return { events, attacker };
  };
  const spiked = touched('spiky-shield');
  const spikes = spiked.events.flatMap((event) => (event.type === 'hurt' && event.side === 0 ? [[event.cause, event.amount]] : []));
  assert.deepEqual(spikes, [['spikyshield', Math.floor(spiked.attacker.stats.hp / 8)]]);
  const untouched = touched('spiky-shield', 'ember');
  assert.ok(untouched.events.some((event) => event.type === 'protected' && event.side === 1));
  assert.ok(!untouched.events.some((event) => event.type === 'hurt' && event.side === 0));
  assert.equal(untouched.attacker.hp, untouched.attacker.stats.hp);
  assert.equal(touched('obstruct').attacker.boosts.def, -2);
  assert.equal(touched('silk-trap').attacker.boosts.spd, -1);
  assert.equal(touched('baneful-bunker').attacker.status?.kind, 'psn');
  assert.equal(touched('burning-bulwark').attacker.status?.kind, 'brn');
});

test('a crashing move that runs into Protect costs its user half its HP', () => {
  const battle = plainDuel(mon(68, ['high-jump-kick']), snorlax(['protect']));
  const events = playTurn(battle, 'high-jump-kick', 'protect');
  const jumper = activeOf(battle, 0);
  const crashes = events.flatMap((event) => (event.type === 'hurt' && event.side === 0 ? [[event.cause, event.amount]] : []));
  assert.deepEqual(crashes, [['crash', Math.floor(jumper.stats.hp / 2)]]);
});

test('Synchronoise hits a foe that shares only one of its types', () => {
  const battle = plainDuel(mon(282, ['synchronoise']), mon(468, ['splash']));
  assert.ok(damageTo(playTurn(battle, 'synchronoise', 'splash'), 1) > 0);
});

test('Captivate needs two known and different genders, and says why it failed', () => {
  const captivate = (user: RosterEntry, target: RosterEntry) => {
    const battle = plainDuel(user, target);
    const events = playTurn(battle, 'captivate', 'splash');
    const refusal = events.find((event) => event.type === 'nothing' && event.side === 0);
    return refusal?.type === 'nothing' ? refusal.reason : activeOf(battle, 1).boosts.satk;
  };
  const male = mon(34, ['captivate']);
  const female = mon(31, ['splash']);
  const genderless = mon(81, ['splash']);
  assert.equal(captivate(male, female), -2);
  assert.equal(captivate(male, genderless), 'genderless');
  assert.equal(captivate(mon(81, ['captivate']), female), 'genderless');
  assert.equal(captivate(male, mon(34, ['splash'])), 'sameGender');
});

test('Facade doubles its power while its user is poisoned, badly poisoned or paralyzed', () => {
  const facade = (status: 'psn' | 'tox' | 'par' | null) => {
    const battle = plainDuel(mon(115, ['facade']), avalugg(), 0.9);
    if (status) activeOf(battle, 0).status = { kind: status, turns: 0 };
    return damageTo(playTurn(battle, 'facade', 'splash'), 1);
  };
  const healthy = facade(null);
  for (const status of ['psn', 'tox', 'par'] as const) near(ratio(facade(status), healthy), 2);
});

test('Hex doubles against a Comatose foe', () => {
  const hex = (ability: string | null) => {
    const battle = plainDuel(mon(94, ['hex']), mon(775, ['splash']));
    activeOf(battle, 1).ability = ability;
    activeOf(battle, 1).types = ['psychic'];
    return damageTo(playTurn(battle, 'hex', 'splash'), 1);
  };
  near(ratio(hex('comatose'), hex(null)), 2);
});

test('Brine doubles once the foe is down to half its HP, not before', () => {
  const brine = (hp: (max: number) => number) => {
    const battle = plainDuel(mon(9, ['brine'], { battleLevel: 20 }), blissey());
    const target = activeOf(battle, 1);
    target.stats.hp = 400;
    target.hp = hp(target.stats.hp);
    return damageTo(playTurn(battle, 'brine', 'splash'), 1);
  };
  const full = brine((max) => max);
  near(ratio(brine((max) => max / 2), full), 2);
  assert.equal(brine((max) => max / 2 + 1), full);
});

test('Payback doubles when the foe has already moved this turn', () => {
  const payback = (foeSpeed: number) => {
    const battle = plainDuel(mon(143, ['payback']), avalugg());
    activeOf(battle, 1).stats.spd = foeSpeed;
    return damageTo(playTurn(battle, 'payback', 'splash'), 1);
  };
  near(ratio(payback(999), payback(1)), 2);
});

test('Revenge doubles when the foe hit its user first this turn', () => {
  const revenge = (foeMove: string) => {
    const battle = plainDuel(mon(68, ['revenge']), avalugg([foeMove]));
    return damageTo(playTurn(battle, 'revenge', foeMove), 1);
  };
  near(ratio(revenge('tackle'), revenge('splash')), 2);
});

test('in a two-slot battle Assurance doubles against a foe already hurt this turn', () => {
  const assurance = (allyMove: string) => {
    const battle = withTankFoes(withoutAbilities(createBattle({
      id: 'assurance',
      slots: 2,
      random: () => 0.5,
      sides: [
        { trainerId: 'a', name: 'Ana', entries: [mon(135, [allyMove]), mon(143, ['assurance'])] },
        { trainerId: 'b', name: 'Beto', entries: [avalugg(), avalugg()] },
      ],
    })));
    const aim = { side: 1, slot: 0 };
    submit(battle, 0, allyMove === 'splash' ? { type: 'move', move: 0 } : { type: 'move', move: 0, aim }, { type: 'move', move: 0, aim });
    const events = submit(battle, 1, { type: 'move', move: 0 }, { type: 'move', move: 0 }) ?? [];
    return events.filter((event) => event.type === 'damage' && event.side === 1 && event.slot === 0).at(-1);
  };
  const plain = assurance('splash');
  const hurried = assurance('tackle');
  assert.ok(plain?.type === 'damage' && hurried?.type === 'damage');
  near(ratio(hurried.amount, plain.amount), 2);
});

test('Stored Power gains 20 power for each raised stage and ignores the lowered ones', () => {
  const stored = (boosts: Partial<Record<'atk' | 'def' | 'spd', number>>) => {
    const battle = plainDuel(mon(282, ['stored-power']), avalugg());
    Object.assign(activeOf(battle, 0).boosts, boosts);
    return damageTo(playTurn(battle, 'stored-power', 'splash'), 1);
  };
  near(ratio(stored({ atk: 2, def: 1, spd: -1 }), stored({})), 4, 0.3);
});

test('Fury Cutter doubles with each hit in a row up to 160 power', () => {
  const battle = plainDuel(mon(212, ['fury-cutter']), avalugg());
  const [first, second, third, fourth] = [0, 1, 2, 3].map(() => damageTo(playTurn(battle, 'fury-cutter', 'splash'), 1));
  near(ratio(second, first), 2);
  near(ratio(third, first), 4, 0.3);
  assert.equal(fourth, third);
});

test('Retaliate doubles only on the turn right after a teammate fainted', () => {
  const battle = plainDuel([mon(25, ['splash']), mon(143, ['retaliate'])], avalugg(['tackle', 'splash']));
  activeOf(battle, 0).hp = 1;
  playTurn(battle, 'splash', 'tackle');
  submit(battle, 0, { type: 'switch', to: 1 });
  const avenged = damageTo(playTurn(battle, 'retaliate', 'splash'), 1);
  const later = damageTo(playTurn(battle, 'retaliate', 'splash'), 1);
  near(ratio(avenged, later), 2);
});

test('Rage Fist gains 50 power for each hit its user has taken', () => {
  const rageFist = (foeMove: string) => {
    const battle = plainDuel(mon(68, ['rage-fist']), avalugg([foeMove]));
    activeOf(battle, 1).stats.spd = 999;
    return damageTo(playTurn(battle, 'rage-fist', foeMove), 1);
  };
  near(ratio(rageFist('double-kick'), rageFist('splash')), 3, 0.25);
});

test('Wake-Up Slap doubles against a sleeping foe and wakes it, and Smelling Salts and Wake-Up Slap leave other statuses alone', () => {
  const slap = (move: string, status: 'slp' | 'brn' | null) => {
    const battle = plainDuel(mon(68, [move]), avalugg());
    activeOf(battle, 1).stats.spd = 1;
    if (status) activeOf(battle, 1).status = { kind: status, turns: 3 };
    const damage = damageTo(playTurn(battle, move, 'splash'), 1);
    return { damage, status: activeOf(battle, 1).status?.kind ?? null };
  };
  const awake = slap('wake-up-slap', null);
  const asleep = slap('wake-up-slap', 'slp');
  near(ratio(asleep.damage, awake.damage), 2);
  assert.equal(asleep.status, null);
  assert.equal(slap('wake-up-slap', 'brn').status, 'brn');
  assert.equal(slap('smelling-salts', 'brn').status, 'brn');
});

test('Bolt Beak doubles when its user moves before the foe', () => {
  const beak = (foeSpeed: number) => {
    const battle = plainDuel(mon(25, ['bolt-beak']), avalugg());
    activeOf(battle, 1).stats.spd = foeSpeed;
    return damageTo(playTurn(battle, 'bolt-beak', 'splash'), 1);
  };
  near(ratio(beak(1), beak(999)), 2);
});

test("Stomping Tantrum doubles after its user's last move failed", () => {
  const battle = plainDuel(mon(143, ['stomping-tantrum', 'dream-eater']), avalugg());
  const fresh = damageTo(playTurn(battle, 'stomping-tantrum', 'splash'), 1);
  playTurn(battle, 'dream-eater', 'splash');
  const angry = damageTo(playTurn(battle, 'stomping-tantrum', 'splash'), 1);
  near(ratio(angry, fresh), 2);
});

test('Fickle Beam doubles on a roll under 30 percent', () => {
  const beam = (roll: number) => damageTo(playTurn(plainDuel(mon(282, ['fickle-beam']), avalugg(), roll), 'fickle-beam', 'splash'), 1);
  near(ratio(beam(0.29), beam(0.3)), 2);
});

test('Clear Smog wipes a single raised stat of its target and says so', () => {
  const battle = plainDuel(mon(3, ['clear-smog']), avalugg());
  activeOf(battle, 1).boosts.atk = 2;
  const events = playTurn(battle, 'clear-smog', 'splash');
  assert.equal(activeOf(battle, 1).boosts.atk, 0);
  assert.ok(events.some((event) => event.type === 'boostsReset' && event.side === 1));
});

test('Smack Down grounds a flying or levitating foe, lets Earthquake reach a flying one, and leaves a grounded foe as it was', () => {
  const smacked = (target: RosterEntry, ability: string | null = null) => {
    const battle = plainDuel(mon(76, ['smack-down', 'earthquake'], { battleLevel: 30 }), target);
    activeOf(battle, 1).ability = ability;
    const events = playTurn(battle, 'smack-down', 'splash');
    const grounded = events.some((event) => event.type === 'volatile' && event.side === 1 && event.kind === 'smackdown');
    const quake = damageTo(playTurn(battle, 'earthquake', 'splash'), 1);
    return { grounded, quake };
  };
  const flyer = smacked(mon(227, ['splash']));
  assert.ok(flyer.grounded && flyer.quake > 0);
  assert.equal(smacked(mon(437, ['splash']), 'levitate').grounded, true);
  assert.equal(smacked(snorlax()).grounded, false);
});

test('a trapping move keeps the foe in, and only Jaw Lock traps its user too', () => {
  const trap = (move: string) => {
    const battle = plainDuel([mon(68, [move]), mon(25, ['splash'])], [snorlax(), mon(25, ['splash'])]);
    const events = playTurn(battle, move, 'splash');
    const canSwitch = (seat: number) => validActions(battle, seat).some((action) => action.type === 'switch');
    return { trappedEvent: events.some((event) => event.type === 'volatile' && event.side === 1 && event.kind === 'trapped'), user: canSwitch(0), foe: canSwitch(1) };
  };
  assert.deepEqual(trap('anchor-shot'), { trappedEvent: true, user: true, foe: false });
  assert.deepEqual(trap('jaw-lock'), { trappedEvent: true, user: false, foe: false });
});

test('Stone Axe scatters Stealth Rock on the side across from its user', () => {
  const battle = plainDuel(snorlax(), mon(76, ['stone-axe'], { battleLevel: 30 }));
  const events = playTurn(battle, 'splash', 'stone-axe');
  assert.equal(battle.sides[0].hazards.stealthrock, true);
  assert.ok(!battle.sides[1].hazards.stealthrock);
  assert.ok(events.some((event) => event.type === 'sideStart' && event.side === 0 && event.kind === 'stealthrock'));
});

test('Fell Stinger raises Attack by three only when it knocks the foe out', () => {
  const sting = (foeHp: number | null) => {
    const battle = plainDuel([mon(212, ['fell-stinger'])], [avalugg(), avalugg()]);
    if (foeHp !== null) activeOf(battle, 1).hp = foeHp;
    playTurn(battle, 'fell-stinger', 'splash');
    return activeOf(battle, 0).boosts.atk;
  };
  assert.equal(sting(1), 3);
  assert.equal(sting(null), 0);
});

test('one raised accuracy stage turns a 50 percent move into a two-in-three shot', () => {
  const lands = (roll: number) => {
    const battle = plainDuel(mon(68, ['dynamic-punch']), blissey(), roll);
    activeOf(battle, 0).boosts.acc = 1;
    return damageTo(playTurn(battle, 'dynamic-punch', 'splash'), 1) > 0;
  };
  assert.deepEqual([lands(0.66), lands(0.67)], [true, false]);
});
