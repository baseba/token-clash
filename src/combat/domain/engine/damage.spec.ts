import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, needsAction, submit } from '../battle.js';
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
  const tackle: BattleMove = { ...base, flags: [...base.flags], effectivePriority: base.priority, slot: 0 };
  assert.equal(blockedByProtection(battle, user, user, tackle), false);
  assert.equal(blockedByProtection(battle, user, null, tackle), false);
  assert.ok(!battle.events.some((event) => event.type === 'protected'));
});

test('Mat Block stops attacks but lets status moves through', () => {
  const blocked = duel(mon(68, ['tackle']), snorlax());
  blocked.sides[1].guards.add('matblock');
  const tackled = playTurn(blocked, 'tackle', 'splash');
  assert.ok(tackled.some((event) => event.type === 'protected' && event.side === 1));
  assert.equal(damageTo(tackled, 1), 0);
  const glared = duel(mon(23, ['glare']), snorlax());
  glared.sides[1].guards.add('matblock');
  const events = playTurn(glared, 'glare', 'splash');
  assert.ok(!events.some((event) => event.type === 'protected'));
  assert.equal(activeOf(glared, 1).status?.kind, 'par');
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

test('a multi-hit move with an uneven range rolls its number of hits evenly', () => {
  const hitsWith = (roll: number) => {
    const battle = duel(mon(68, ['tackle']), blissey(), () => roll);
    const fighter = activeOf(battle, 0);
    fighter.moves[0] = { ...fighter.moves[0], multihit: [2, 4] };
    return hitsOn(playTurn(battle, 'tackle', 'splash'), 1).length;
  };
  assert.deepEqual([hitsWith(0), hitsWith(0.5), hitsWith(0.99)], [2, 3, 4]);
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
  const ratio = struck(['normal']) / struck(['water']);
  assert.ok(ratio > 2.55 && ratio < 2.8, `${ratio}`);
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
