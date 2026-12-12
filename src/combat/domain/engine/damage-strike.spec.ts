import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, submit } from '../battle.js';
import type { BattleEvent, BattleFighter, BattleState } from '../battle-types.js';
import { activeOf } from './state.js';
import type { RosterEntry } from '../../../catalog/domain/roster-entry.js';

const IVS = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let entries = 0;
const TANK_HP = 5000;

const mon = (finalID: number, moves: string[], extra: Partial<RosterEntry> = {}): RosterEntry => ({
  id: `strike-${entries++}`, finalID, baseID: finalID, rarity: 'rare', shiny: false, level: 50, ivs: IVS, learned: moves, moveset: moves, ...extra,
});

const duel = (mine: RosterEntry | RosterEntry[], theirs: RosterEntry | RosterEntry[], random: number | (() => number) = 0.5): BattleState => {
  const battle = createBattle({
    id: 'strike',
    random: typeof random === 'number' ? () => random : random,
    sides: [{ trainerId: 'a', name: 'Ana', entries: [mine].flat() }, { trainerId: 'b', name: 'Beto', entries: [theirs].flat() }],
  });
  for (const side of battle.sides) for (const fighter of side.team) fighter.ability = null;
  for (const foe of battle.sides[1].team) {
    foe.stats.hp = TANK_HP;
    foe.hp = TANK_HP;
  }
  return battle;
};

const moveIndex = (fighter: BattleFighter, move: string): number => fighter.moves.findIndex((known) => known.id === move);

function playTurn(battle: BattleState, mine: string, theirs: string): BattleEvent[] {
  submit(battle, 0, { type: 'move', move: moveIndex(activeOf(battle, 0), mine) });
  return submit(battle, 1, { type: 'move', move: moveIndex(activeOf(battle, 1), theirs) }) ?? [];
}

const damageTo = (events: BattleEvent[], side: number): number =>
  events.reduce((sum, event) => sum + (event.type === 'damage' && event.side === side ? event.amount : 0), 0);

const ratio = (boosted: number, plain: number): number => {
  assert.ok(plain > 0, `the plain hit dealt ${plain}`);
  return boosted / plain;
};

const near = (value: number, expected: number, slack = 0.1) => assert.ok(Math.abs(value - expected) < slack, `${value} is not near ${expected}`);

const snorlax = (moves: string[] = ['splash']) => mon(143, moves);
const blissey = (moves: string[] = ['splash']) => mon(242, moves);
const avalugg = (moves: string[] = ['splash']) => mon(713, moves);

const struck = (attacker: RosterEntry, move: string, target: RosterEntry, setUp: (battle: BattleState) => void = () => {}) => {
  const battle = duel(attacker, target);
  setUp(battle);
  return damageTo(playTurn(battle, move, 'splash'), 1);
};

test('Laser Focus makes the next turn hit a critical one, and only that turn', () => {
  const battle = duel(mon(68, ['laser-focus', 'tackle']), snorlax());
  playTurn(battle, 'laser-focus', 'splash');
  const crits = [0, 1].map(() => playTurn(battle, 'tackle', 'splash').some((event) => event.type === 'damage' && event.side === 1 && event.crit));
  assert.deepEqual(crits, [true, false]);
});

test('Dark Aura and Fairy Aura power up their type by a third, and Aura Break turns that into a quarter less', () => {
  const withAuras = (move: string, auras: string[]) =>
    struck(mon(282, [move]), move, avalugg(), (battle) => {
      const fighters = [activeOf(battle, 0), activeOf(battle, 1)];
      auras.forEach((aura, index) => { fighters[index].ability = aura; });
    });
  near(ratio(withAuras('dark-pulse', ['dark-aura']), withAuras('dark-pulse', [])), 4 / 3);
  near(ratio(withAuras('moonblast', ['fairy-aura']), withAuras('moonblast', [])), 4 / 3);
  near(ratio(withAuras('dark-pulse', ['dark-aura', 'aura-break']), withAuras('dark-pulse', [])), 0.75);
});

test('Charge doubles the next Electric move only, and the move after it is back to normal', () => {
  const battle = duel(mon(26, ['charge', 'thunderbolt', 'tackle']), avalugg());
  const fresh = duel(mon(26, ['thunderbolt', 'tackle']), avalugg());
  const plainBolt = damageTo(playTurn(fresh, 'thunderbolt', 'splash'), 1);
  const plainTackle = damageTo(playTurn(fresh, 'tackle', 'splash'), 1);
  playTurn(battle, 'charge', 'splash');
  assert.equal(damageTo(playTurn(battle, 'tackle', 'splash'), 1), plainTackle);
  near(ratio(damageTo(playTurn(battle, 'thunderbolt', 'splash'), 1), plainBolt), 2);
  assert.equal(damageTo(playTurn(battle, 'thunderbolt', 'splash'), 1), plainBolt);
});

test('Mud Sport cuts Electric moves to a third and Water Sport does the same to Fire moves', () => {
  const sport = (attacker: RosterEntry, move: string, room: string | null) =>
    struck(attacker, move, avalugg(), (battle) => {
      if (room) battle.field.rooms[room] = 5;
    });
  near(ratio(sport(mon(26, ['thunderbolt']), 'thunderbolt', 'mudsport'), sport(mon(26, ['thunderbolt']), 'thunderbolt', null)), 1 / 3, 0.05);
  assert.equal(sport(mon(26, ['tackle']), 'tackle', 'mudsport'), sport(mon(26, ['tackle']), 'tackle', null));
  near(ratio(sport(mon(6, ['flamethrower']), 'flamethrower', 'watersport'), sport(mon(6, ['flamethrower']), 'flamethrower', null)), 1 / 3, 0.05);
  assert.equal(sport(mon(6, ['tackle']), 'tackle', 'watersport'), sport(mon(6, ['tackle']), 'tackle', null));
});

test('a critical hit ignores a lowered attack and a raised defense, and keeps a raised attack and a lowered defense', () => {
  const hit = (crit: boolean, boosts: { atk?: number; def?: number }) =>
    struck(mon(68, ['tackle']), 'tackle', snorlax(), (battle) => {
      Object.assign(activeOf(battle, 0).boosts, { atk: boosts.atk ?? 0 });
      Object.assign(activeOf(battle, 1).boosts, { def: boosts.def ?? 0 });
      if (crit) activeOf(battle, 0).volatiles.laserFocus = battle.turn;
    });
  const critical = hit(true, {});
  assert.equal(hit(true, { atk: -2 }), critical);
  assert.equal(hit(true, { def: 2 }), critical);
  near(ratio(hit(true, { atk: 2 }), critical), 2);
  near(ratio(hit(true, { def: -2 }), critical), 2);
  near(ratio(hit(false, { atk: -2 }), hit(false, {})), 0.5);
  near(ratio(hit(false, { def: 2 }), hit(false, {})), 0.5);
});

test('Vessel of Ruin on a foe weakens special moves by a quarter', () => {
  const ruined = (ability: string | null) => struck(mon(65, ['psychic']), 'psychic', avalugg(), (battle) => { activeOf(battle, 1).ability = ability; });
  near(ratio(ruined('vessel-of-ruin'), ruined(null)), 0.75);
});

test('in Wonder Room a physical move meets the Special Defense and a special move the Defense', () => {
  const roomed = (attacker: RosterEntry, move: string, room: boolean) =>
    struck(attacker, move, blissey(), (battle) => {
      if (room) battle.field.rooms.wonderroom = 5;
    });
  const tackle = mon(68, ['tackle'], { battleLevel: 20 });
  const psychic = mon(65, ['psychic'], { battleLevel: 20 });
  assert.ok(roomed(tackle, 'tackle', true) < roomed(tackle, 'tackle', false) / 3);
  assert.ok(roomed(psychic, 'psychic', true) > roomed(psychic, 'psychic', false) * 3);
});

test('in snow an Ice type takes a third less from physical moves', () => {
  const snowed = (weather: 'snow' | null) => struck(mon(68, ['tackle']), 'tackle', avalugg(), (battle) => {
    battle.field.weather = weather;
    battle.field.weatherTurns = 5;
  });
  near(ratio(snowed('snow'), snowed(null)), 2 / 3, 0.05);
});

test('Hydro Steam grows by half in the sun instead of weakening', () => {
  const steamed = (weather: 'sun' | null) => struck(mon(9, ['hydro-steam']), 'hydro-steam', avalugg(), (battle) => {
    battle.field.weather = weather;
    battle.field.weatherTurns = 5;
  });
  near(ratio(steamed('sun'), steamed(null)), 1.5);
});

test('after Glaive Rush its user takes double damage for the rest of that turn and the next one', () => {
  const battle = duel(mon(445, ['glaive-rush', 'splash']), avalugg(['tackle']));
  const taken = [playTurn(battle, 'glaive-rush', 'tackle'), playTurn(battle, 'splash', 'tackle'), playTurn(battle, 'splash', 'tackle')].map((events) => damageTo(events, 0));
  near(ratio(taken[0], taken[2]), 2);
  near(ratio(taken[1], taken[2]), 2);
});

test('a burned attacker with Guts hits half again as hard instead of being halved', () => {
  const gutsy = (burned: boolean) => struck(mon(68, ['tackle']), 'tackle', snorlax(), (battle) => {
    activeOf(battle, 0).ability = 'guts';
    if (burned) activeOf(battle, 0).status = { kind: 'brn', turns: 0 };
  });
  near(ratio(gutsy(true), gutsy(false)), 1.5);
});

test('an added effect fires only when the roll falls under its chance', () => {
  const clawed = (roll: number) => {
    const battle = duel(mon(68, ['crush-claw']), snorlax(), roll);
    playTurn(battle, 'crush-claw', 'splash');
    return activeOf(battle, 1).boosts.def;
  };
  assert.deepEqual([clawed(0.49), clawed(0.5)], [-1, 0]);
});

test('Shield Dust keeps the added effects away, and Dynamic Punch confuses whoever it hits', () => {
  const punched = (ability: string | null) => {
    const battle = duel(mon(68, ['dynamic-punch']), snorlax(), 0.4);
    activeOf(battle, 1).ability = ability;
    const events = playTurn(battle, 'dynamic-punch', 'splash');
    return events.some((event) => event.type === 'volatile' && event.side === 1 && event.kind === 'confusion');
  };
  assert.deepEqual([punched(null), punched('shield-dust')], [true, false]);
});

test('a crashing move that misses or meets an ability that stops it costs its user half its HP', () => {
  const crash = (roll: number, ability: string | null, types?: string[]) => {
    const battle = duel(mon(68, ['high-jump-kick']), snorlax(), roll);
    activeOf(battle, 1).ability = ability;
    if (types) activeOf(battle, 1).types = types;
    const events = playTurn(battle, 'high-jump-kick', 'splash');
    const half = Math.floor(activeOf(battle, 0).stats.hp / 2);
    return events.flatMap((event) => (event.type === 'hurt' && event.side === 0 && event.cause === 'crash' ? [event.amount === half] : []));
  };
  assert.deepEqual(crash(0.95, null), [true]);
  assert.deepEqual(crash(0.5, 'wonder-guard', ['psychic']), [true]);
  assert.deepEqual(crash(0.5, null), []);
});

test('Skill Link lands every hit of a move that rolls each one', () => {
  const bomb = (ability: string | null) => {
    let target: BattleFighter | null = null;
    const firstHitThenMisses = () => (target && target.hp < TANK_HP ? 0.95 : 0);
    const battle = duel(mon(68, ['population-bomb']), avalugg(), firstHitThenMisses);
    target = activeOf(battle, 1);
    activeOf(battle, 0).ability = ability;
    return playTurn(battle, 'population-bomb', 'splash').filter((event) => event.type === 'damage' && event.side === 1).length;
  };
  assert.deepEqual([bomb(null), bomb('skill-link')], [1, 10]);
});

const behindSubstitute = (move: string, substitute: number) => {
  const battle = duel(mon(68, [move]), snorlax());
  activeOf(battle, 1).volatiles.substitute = substitute;
  const events = playTurn(battle, move, 'splash');
  return { events, target: activeOf(battle, 1) };
};

test('a hit weaker than a substitute chips it and leaves it standing', () => {
  const { events, target } = behindSubstitute('tackle', 500);
  const chips = events.flatMap((event) => (event.type === 'subDamage' && event.side === 1 ? [event.amount] : []));
  assert.equal(chips.length, 1);
  assert.equal(target.volatiles.substitute, 500 - chips[0]);
  assert.ok(!events.some((event) => event.type === 'volatileEnd'));
  assert.equal(target.hp, target.stats.hp);
});

test('a hit that breaks a substitute ends it with a message and spares the fighter behind it', () => {
  const { events, target } = behindSubstitute('tackle', 1);
  assert.ok(events.some((event) => event.type === 'subDamage' && event.side === 1 && event.amount === 1));
  assert.ok(events.some((event) => event.type === 'volatileEnd' && event.side === 1 && event.kind === 'substitute'));
  assert.equal(target.volatiles.substitute, undefined);
  assert.equal(target.hp, target.stats.hp);
});

test('every hit of a multi-hit move on a substitute counts, and an added effect does not reach past it', () => {
  const kicked = behindSubstitute('double-kick', 500);
  assert.ok(kicked.events.some((event) => event.type === 'hits' && event.side === 1 && event.count === 2));
  assert.equal(behindSubstitute('nuzzle', 500).target.status, null);
  const bare = duel(mon(68, ['nuzzle']), snorlax());
  playTurn(bare, 'nuzzle', 'splash');
  assert.equal(activeOf(bare, 1).status?.kind, 'par');
});

const oneHitDamage = (move: string) => damageTo(playTurn(duel(mon(68, [move]), snorlax()), move, 'splash'), 1);

test('False Swipe hurts a healthy foe exactly like Tackle', () => {
  assert.equal(oneHitDamage('false-swipe'), oneHitDamage('tackle'));
});

const intoEndure = (move: string, foeHp: number, userHp: number | null = null) => {
  const battle = duel(mon(68, [move]), [snorlax(['endure']), snorlax()]);
  activeOf(battle, 1).hp = foeHp;
  if (userHp !== null) activeOf(battle, 0).hp = userHp;
  const events = playTurn(battle, move, 'endure');
  return { events, user: activeOf(battle, 0), foe: activeOf(battle, 1) };
};

test('Endure holds on at 1 HP against a hit that would land exactly on zero, and says so', () => {
  const exact = oneHitDamage('tackle');
  const held = intoEndure('tackle', exact);
  assert.equal(held.foe.hp, 1);
  assert.ok(held.events.some((event) => event.type === 'endured' && event.side === 1));
  const roomy = intoEndure('tackle', exact + 10);
  assert.equal(roomy.foe.hp, 10);
  assert.ok(!roomy.events.some((event) => event.type === 'endured'));
});

test('a recoil move and a drain move that deal no damage to an enduring foe at 1 HP do nothing else', () => {
  const recoil = intoEndure('double-edge', 1);
  assert.ok(!recoil.events.some((event) => event.type === 'hurt' && event.side === 0));
  const drained = intoEndure('drain-punch', 1, 10);
  assert.equal(drained.user.hp, 10);
});

test('Dragon Tail drags out an enduring foe at 1 HP that it hits for no damage', () => {
  assert.ok(intoEndure('dragon-tail', 1).events.some((event) => event.type === 'dragged' && event.side === 1));
});

test('Dragon Tail drags out a foe it hurts but not one it knocks out', () => {
  const tail = (foeHp: number | null) => {
    const battle = duel(mon(68, ['dragon-tail']), [snorlax(), snorlax()]);
    if (foeHp !== null) activeOf(battle, 1).hp = foeHp;
    return playTurn(battle, 'dragon-tail', 'splash').some((event) => event.type === 'dragged' && event.side === 1);
  };
  assert.deepEqual([tail(null), tail(1)], [true, false]);
});

test('Rage raises its user Attack when a foe hits it', () => {
  const battle = duel(mon(68, ['rage']), avalugg(['tackle']));
  activeOf(battle, 1).stats.spd = 1;
  playTurn(battle, 'rage', 'tackle');
  assert.equal(activeOf(battle, 0).boosts.atk, 1);
});

test('Rage raises its user Attack on a hit that deals no damage, but not on a hit its substitute takes', () => {
  const ragingAfter = (foeMove: string, setUp: (user: BattleFighter) => void) => {
    const battle = duel(mon(68, ['rage']), avalugg([foeMove]));
    activeOf(battle, 1).stats.spd = 1;
    setUp(activeOf(battle, 0));
    const events = playTurn(battle, 'rage', foeMove);
    return { atk: activeOf(battle, 0).boosts.atk, lost: damageTo(events, 0) };
  };
  assert.deepEqual(ragingAfter('false-swipe', (user) => (user.hp = 1)), { atk: 1, lost: 0 });
  assert.deepEqual(ragingAfter('tackle', (user) => (user.volatiles.substitute = 999)), { atk: 0, lost: 0 });
});

test('Rage Fist counts a hit that deals no damage, but not a hit its substitute takes', () => {
  const rageFist = (foeMove: string, setUp: (user: BattleFighter) => void = () => {}) => {
    const battle = duel(mon(68, ['rage-fist']), avalugg([foeMove]));
    activeOf(battle, 1).stats.spd = 999;
    setUp(activeOf(battle, 0));
    return damageTo(playTurn(battle, 'rage-fist', foeMove), 1);
  };
  const unhit = rageFist('splash');
  near(ratio(rageFist('false-swipe', (user) => (user.hp = 1)), unhit), 2);
  assert.equal(rageFist('tackle', (user) => (user.volatiles.substitute = 999)), unhit);
});

test('a Fire move or a thawing move frees a frozen target that survives it, and other moves leave it frozen', () => {
  const thawed = (attacker: RosterEntry, move: string, foeHp: number | null = null) => {
    const battle = duel(attacker, [snorlax(), snorlax()]);
    const target = activeOf(battle, 1);
    target.status = { kind: 'frz', turns: 0 };
    target.stats.spd = 1;
    if (foeHp !== null) target.hp = foeHp;
    const events = playTurn(battle, move, 'splash');
    return { cured: events.some((event) => event.type === 'cure' && event.side === 1), status: target.status?.kind ?? null };
  };
  assert.deepEqual(thawed(mon(6, ['flamethrower']), 'flamethrower'), { cured: true, status: null });
  assert.deepEqual(thawed(mon(9, ['scald']), 'scald'), { cured: true, status: null });
  assert.deepEqual(thawed(mon(68, ['tackle']), 'tackle'), { cured: false, status: 'frz' });
  assert.equal(thawed(mon(6, ['flamethrower']), 'flamethrower', 1).cured, false);
});

test('touching a foe that heats up Beak Blast burns the attacker, a move that does not touch it does not', () => {
  const heated = (move: string) => {
    const battle = duel(mon(68, [move]), avalugg(['beak-blast']));
    playTurn(battle, move, 'beak-blast');
    return activeOf(battle, 0).status?.kind ?? null;
  };
  assert.deepEqual([heated('tackle'), heated('ember')], ['brn', null]);
});

test('Rapid Spin clears its side of hazards unless its user faints on the way', () => {
  const spun = (userHp: number | null) => {
    const battle = duel([mon(68, ['rapid-spin']), snorlax()], [mon(143, ['splash'], { heldItem: 'rocky-helmet' }), snorlax()]);
    battle.sides[0].hazards.stealthrock = true;
    if (userHp !== null) activeOf(battle, 0).hp = userHp;
    playTurn(battle, 'rapid-spin', 'splash');
    return !!battle.sides[0].hazards.stealthrock;
  };
  assert.deepEqual([spun(null), spun(1)], [false, true]);
});

const feltBy = (events: BattleEvent[], side: number): string[] =>
  events.flatMap((event) => (event.type === 'heal' && event.side === side ? ['heal'] : event.type === 'hurt' && event.side === side ? [String(event.cause)] : []));

test('a draining move heals its user before Rough Skin answers the contact, so a drainer at 1 HP survives it', () => {
  const battle = duel(mon(68, ['drain-punch']), snorlax());
  const user = activeOf(battle, 0);
  user.hp = 1;
  activeOf(battle, 1).ability = 'rough-skin';
  const events = playTurn(battle, 'drain-punch', 'splash');
  const healed = Math.round(damageTo(events, 1) / 2);
  const scraped = Math.floor(user.stats.hp / 8);
  assert.ok(healed >= scraped, `healed ${healed}, scraped ${scraped}`);
  assert.deepEqual(feltBy(events, 0), ['heal', 'ability']);
  assert.equal(user.hp, 1 + healed - scraped);
});

test('each hit of a two-hit draining move heals its user before the foe answers that hit', () => {
  const battle = duel(mon(68, ['drain-punch']), snorlax());
  const user = activeOf(battle, 0);
  user.hp = 1;
  user.ability = 'parental-bond';
  activeOf(battle, 1).ability = 'rough-skin';
  const events = playTurn(battle, 'drain-punch', 'splash');
  const hits = events.flatMap((event) => (event.type === 'damage' && event.side === 1 ? [event.amount] : []));
  assert.equal(hits.length, 2);
  assert.deepEqual(feltBy(events, 0), ['heal', 'ability', 'heal', 'ability']);
  assert.deepEqual(events.flatMap((event) => (event.type === 'heal' && event.side === 0 ? [event.amount] : [])), hits.map((hit) => Math.round(hit / 2)));
});

test('a draining move heals its user by half of what a substitute absorbs', () => {
  const battle = duel(mon(68, ['drain-punch']), snorlax());
  const user = activeOf(battle, 0);
  user.hp = 1;
  activeOf(battle, 1).volatiles.substitute = 500;
  const events = playTurn(battle, 'drain-punch', 'splash');
  const absorbed = events.flatMap((event) => (event.type === 'subDamage' && event.side === 1 ? [event.amount] : []));
  assert.equal(absorbed.length, 1);
  assert.equal(user.hp, 1 + Math.round(absorbed[0] / 2));
});

test('a draining move rounds up what it heals from a substitute, and to the nearest from the fighter behind it', () => {
  const healedFrom = (prepare: (target: BattleFighter) => void) => {
    const battle = duel(mon(36, ['draining-kiss']), snorlax());
    const user = activeOf(battle, 0);
    user.hp = 1;
    prepare(activeOf(battle, 1));
    playTurn(battle, 'draining-kiss', 'splash');
    return user.hp - 1;
  };
  assert.equal(healedFrom((target) => Object.assign(target.volatiles, { substitute: 3 })), 3);
  assert.equal(healedFrom((target) => Object.assign(target, { hp: 3 })), 2);
});

test('a drainer at 1 HP falls to the Liquid Ooze of its target before the Rocky Helmet of that target answers', () => {
  const drain = (userHp: number | null) => {
    const battle = duel([mon(68, ['drain-punch']), snorlax()], [mon(73, ['splash'], { heldItem: 'rocky-helmet' }), snorlax()]);
    if (userHp !== null) activeOf(battle, 0).hp = userHp;
    activeOf(battle, 1).ability = 'liquid-ooze';
    const events = playTurn(battle, 'drain-punch', 'splash');
    return { fainted: events.some((event) => event.type === 'faint' && event.side === 0), felt: feltBy(events, 0) };
  };
  assert.deepEqual(drain(1), { fainted: true, felt: ['ooze'] });
  assert.deepEqual(drain(null), { fainted: false, felt: ['ooze', 'item'] });
});
