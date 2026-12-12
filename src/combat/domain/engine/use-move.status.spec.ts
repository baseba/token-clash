import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleEvent, BattleFighter, BattleState } from '../battle-types.js';
import { createBattle, validActions } from '../battle.js';
import { useMove } from './use-move.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const MAXED = { atk: 6, def: 6, satk: 6, sdef: 6, spd: 6 };
const mon = (id: string, finalID: number, moves: string[]): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves });
const battleOf = (slots: 1 | 2, mine: any[], theirs: any[]) =>
  createBattle({ id: 'use-move-status', slots, random: () => 0.5, sides: [{ trainerId: 'a', name: 'A', entries: mine }, { trainerId: 'b', name: 'B', entries: theirs }] });
const duel = (mine: any, theirs: any) => battleOf(1, [mine], [theirs]);
const fighterOf = (battle: BattleState, sideIndex: number, slot = 0) => battle.sides[sideIndex].team[slot];
const use = (battle: BattleState, fighter: BattleFighter, key: string, priority?: number): BattleEvent[] => {
  const moveSlot = fighter.moves.findIndex((move) => move.key === key);
  assert.notEqual(moveSlot, -1, key);
  const before = battle.events.length;
  useMove(battle, fighter, { type: 'move', move: moveSlot }, priority ?? fighter.moves[moveSlot].priority);
  return battle.events.slice(before);
};
const nothingFrom = (events: BattleEvent[], sideIndex: number) => events.filter((event) => event.type === 'nothing' && event.side === sideIndex);
const immune = (events: BattleEvent[], sideIndex: number) => events.some((event) => event.type === 'immune' && event.side === sideIndex);
const showedAbility = (events: BattleEvent[], sideIndex: number) => events.some((event) => event.type === 'ability' && event.side === sideIndex);
const damaged = (events: BattleEvent[], sideIndex: number, slot: number) => events.some((event) => event.type === 'damage' && event.side === sideIndex && event.slot === slot);

test('a move for the whole team raises its user in singles', () => {
  const battle = duel(mon('user', 143, ['howl']), mon('foe', 143, ['splash']));
  const user = fighterOf(battle, 0);
  use(battle, user, 'howl');
  assert.equal(user.boosts.atk, 1);
});

test('a move for the whole team raises the user and each ally, except an ally whose ability blocks status moves', () => {
  const battle = battleOf(2, [mon('user', 143, ['howl']), mon('ally', 143, ['splash'])], [mon('foe', 143, ['splash']), mon('other', 143, ['splash'])]);
  const [user, ally] = battle.sides[0].team;
  use(battle, user, 'howl');
  assert.deepEqual([user.boosts.atk, ally.boosts.atk], [1, 1]);

  const golden = battleOf(2, [mon('user', 143, ['howl']), mon('gholdengo', 1000, ['splash'])], [mon('foe', 143, ['splash']), mon('other', 143, ['splash'])]);
  const [howler, gholdengo] = golden.sides[0].team;
  gholdengo.ability = 'good-as-gold';
  const events = use(golden, howler, 'howl');
  assert.ok(events.some((event) => event.type === 'ability' && event.side === 0 && event.slot === 1));
  assert.ok(events.some((event) => event.type === 'immune' && event.side === 0 && event.slot === 1));
  assert.deepEqual([howler.boosts.atk, gholdengo.boosts.atk], [1, 0]);
});

test('Mold Breaker, Teravolt and Turboblaze carry a move for the whole team past the Contrary or Simple of an ally', () => {
  const attackAfterHowl = (userAbility: string, allyAbility: string) => {
    const battle = battleOf(2, [mon('user', 143, ['howl']), mon('ally', 143, ['splash'])], [mon('foe', 143, ['splash']), mon('other', 143, ['splash'])]);
    const [user, ally] = battle.sides[0].team;
    user.ability = userAbility;
    ally.ability = allyAbility;
    use(battle, user, 'howl');
    return { user: user.boosts.atk, ally: ally.boosts.atk };
  };
  assert.deepEqual(attackAfterHowl('inner-focus', 'contrary'), { user: 1, ally: -1 });
  assert.deepEqual(attackAfterHowl('inner-focus', 'simple'), { user: 1, ally: 2 });
  for (const breaker of ['mold-breaker', 'teravolt', 'turboblaze']) {
    for (const allyAbility of ['contrary', 'simple']) assert.deepEqual(attackAfterHowl(breaker, allyAbility), { user: 1, ally: 1 }, `${breaker} with a ${allyAbility} ally`);
  }
});

test('Mold Breaker stops ignoring abilities once its status move is over', () => {
  const afterHowl = battleOf(2, [mon('user', 143, ['howl']), mon('ally', 143, ['splash'])], [mon('foe', 143, ['earthquake']), mon('other', 143, ['splash'])]);
  const [howler, floating] = afterHowl.sides[0].team;
  howler.ability = 'mold-breaker';
  floating.ability = 'levitate';
  use(afterHowl, howler, 'howl');
  assert.ok(!damaged(use(afterHowl, fighterOf(afterHowl, 1), 'earthquake'), 0, 1));

  const afterGrowl = battleOf(2, [mon('user', 143, ['growl']), mon('ally', 143, ['earthquake'])], [mon('foe', 143, ['splash']), mon('other', 143, ['splash'])]);
  const [growler, ally] = afterGrowl.sides[0].team;
  growler.ability = 'mold-breaker';
  for (const foe of afterGrowl.sides[1].team) foe.ability = 'levitate';
  use(afterGrowl, growler, 'growl');
  const quake = use(afterGrowl, ally, 'earthquake');
  assert.ok(!damaged(quake, 1, 0) && !damaged(quake, 1, 1));

  const afterLeer = duel(mon('user', 143, ['leer']), mon('foe', 143, ['swords-dance']));
  const contrary = fighterOf(afterLeer, 1);
  fighterOf(afterLeer, 0).ability = 'mold-breaker';
  contrary.ability = 'contrary';
  use(afterLeer, fighterOf(afterLeer, 0), 'leer');
  use(afterLeer, contrary, 'swords-dance');
  assert.deepEqual([contrary.boosts.def, contrary.boosts.atk], [-1, -2]);
});

test('Mold Breaker, Teravolt and Turboblaze carry a status move past the ability of its target', () => {
  const outcome = (userAbility: string, key: string, foeAbility: string) => {
    const battle = duel(mon('user', 143, [key]), mon('foe', 143, ['splash']));
    const [user, foe] = [fighterOf(battle, 0), fighterOf(battle, 1)];
    user.ability = userAbility;
    foe.ability = foeAbility;
    use(battle, user, key);
    return { userDefense: user.boosts.def, foeDefense: foe.boosts.def, foeStatus: foe.status?.kind ?? null };
  };
  const untouched = { userDefense: 0, foeDefense: 0, foeStatus: null };
  assert.deepEqual(outcome('inner-focus', 'leer', 'contrary'), { ...untouched, foeDefense: 1 });
  assert.deepEqual(outcome('inner-focus', 'leer', 'big-pecks'), untouched);
  assert.deepEqual(outcome('inner-focus', 'leer', 'clear-body'), untouched);
  assert.deepEqual(outcome('inner-focus', 'leer', 'mirror-armor'), { ...untouched, userDefense: -1 });
  assert.deepEqual(outcome('inner-focus', 'thunder-wave', 'limber'), untouched);
  for (const breaker of ['mold-breaker', 'teravolt', 'turboblaze']) {
    for (const foeAbility of ['contrary', 'big-pecks', 'clear-body', 'mirror-armor'])
      assert.deepEqual(outcome(breaker, 'leer', foeAbility), { ...untouched, foeDefense: -1 }, `${breaker} into ${foeAbility}`);
    assert.deepEqual(outcome(breaker, 'thunder-wave', 'limber'), { ...untouched, foeStatus: 'par' }, `${breaker} into limber`);
  }
});

test('a status move sent back by Magic Coat ignores abilities only when the fighter behind the coat has Mold Breaker', () => {
  const sentBack = (foeAbility: string) => {
    const battle = duel(mon('user', 143, ['growl']), mon('foe', 143, ['splash']));
    const [user, foe] = [fighterOf(battle, 0), fighterOf(battle, 1)];
    user.ability = 'clear-body';
    foe.ability = foeAbility;
    foe.volatiles.magicCoat = battle.turn;
    use(battle, user, 'growl');
    return [user.boosts.atk, foe.boosts.atk];
  };
  assert.deepEqual(sentBack('inner-focus'), [0, 0]);
  assert.deepEqual(sentBack('mold-breaker'), [-1, 0]);
});

test('a move called by Instruct from a Mold Breaker user still answers to the ability of the fighter that repeats it', () => {
  const battle = duel(mon('user', 143, ['instruct']), mon('foe', 143, ['swords-dance']));
  const [user, foe] = [fighterOf(battle, 0), fighterOf(battle, 1)];
  user.ability = 'mold-breaker';
  foe.ability = 'contrary';
  use(battle, foe, 'swords-dance');
  use(battle, user, 'instruct');
  assert.equal(foe.boosts.atk, -4);
});

test('Clangorous Soul does nothing and costs no HP when every stat is already maxed', () => {
  const battle = duel(mon('kommo-o', 784, ['clangorous-soul']), mon('snorlax', 143, ['splash']));
  const kommo = fighterOf(battle, 0);
  Object.assign(kommo.boosts, MAXED);
  assert.equal(nothingFrom(use(battle, kommo, 'clangorous-soul'), 0).length, 1);
  assert.equal(kommo.hp, kommo.stats.hp);
});

test('No Retreat raises every stat and traps its user, and fails the second time', () => {
  const battle = battleOf(1, [mon('falinks', 870, ['no-retreat']), mon('bench', 143, ['splash'])], [mon('snorlax', 143, ['splash'])]);
  const falinks = fighterOf(battle, 0);
  assert.ok(validActions(battle, 0).some((action) => action.type === 'switch'));
  use(battle, falinks, 'no-retreat');
  assert.equal(falinks.boosts.atk, 1);
  assert.ok(!validActions(battle, 0).some((action) => action.type === 'switch'));
  assert.equal(nothingFrom(use(battle, falinks, 'no-retreat'), 0).length, 1);
  assert.equal(falinks.boosts.atk, 1);
});

test('Charge charges its user even when Special Defense cannot rise', () => {
  const battle = duel(mon('pikachu', 25, ['charge']), mon('snorlax', 143, ['splash']));
  const pikachu = fighterOf(battle, 0);
  pikachu.boosts.sdef = 6;
  const events = use(battle, pikachu, 'charge');
  assert.ok(events.some((event) => event.type === 'volatile' && event.kind === 'charge'));
  assert.deepEqual(nothingFrom(events, 0), []);
});

test('Growth raises Attack and Special Attack by one, or by two in sun, and the sun leaves other boosting moves alone', () => {
  const growthIn = (weather: string | null) => {
    const battle = duel(mon('venusaur', 3, ['growth']), mon('snorlax', 143, ['splash']));
    if (weather) Object.assign(battle.field, { weather, weatherTurns: 5 });
    const venusaur = fighterOf(battle, 0);
    use(battle, venusaur, 'growth');
    return [venusaur.boosts.atk, venusaur.boosts.satk];
  };
  assert.deepEqual(growthIn(null), [1, 1]);
  assert.deepEqual(growthIn('sun'), [2, 2]);

  const swordsDance = duel(mon('venusaur', 3, ['swords-dance']), mon('snorlax', 143, ['splash']));
  Object.assign(swordsDance.field, { weather: 'sun', weatherTurns: 5 });
  use(swordsDance, fighterOf(swordsDance, 0), 'swords-dance');
  assert.deepEqual([fighterOf(swordsDance, 0).boosts.atk, fighterOf(swordsDance, 0).boosts.satk], [2, 0]);
});

test('Electric Terrain sets the terrain without saying it did nothing', () => {
  const battle = duel(mon('pikachu', 25, ['electric-terrain']), mon('snorlax', 143, ['splash']));
  const events = use(battle, fighterOf(battle, 0), 'electric-terrain');
  assert.equal(battle.field.terrain, 'electric');
  assert.deepEqual(nothingFrom(events, 0), []);
});

test('Recover heals half the HP, and does nothing at full HP', () => {
  const battle = duel(mon('snorlax', 143, ['recover']), mon('rival', 143, ['splash']));
  const snorlax = fighterOf(battle, 0);
  snorlax.hp = 1;
  assert.deepEqual(nothingFrom(use(battle, snorlax, 'recover'), 0), []);
  assert.equal(snorlax.hp, 1 + Math.floor(snorlax.stats.hp / 2));
  snorlax.hp = snorlax.stats.hp;
  assert.equal(nothingFrom(use(battle, snorlax, 'recover'), 0).length, 1);
});

test('the weather healing moves heal two thirds in their weather, a quarter in another, and half without one', () => {
  const cases: [string, string | null, number][] = [
    ['synthesis', null, 1 / 2],
    ['synthesis', 'sun', 2 / 3],
    ['synthesis', 'harshsun', 2 / 3],
    ['synthesis', 'rain', 1 / 4],
    ['synthesis', 'sand', 1 / 4],
    ['synthesis', 'winds', 1 / 2],
    ['shore-up', 'sand', 2 / 3],
    ['shore-up', 'sun', 1 / 4],
    ['shore-up', null, 1 / 2],
  ];
  for (const [key, weather, share] of cases) {
    const battle = duel(mon('venusaur', 3, [key]), mon('snorlax', 143, ['splash']));
    Object.assign(battle.field, { weather, weatherTurns: 5 });
    const user = fighterOf(battle, 0);
    user.hp = 1;
    assert.deepEqual(nothingFrom(use(battle, user, key), 0), [], `${key} in ${weather}`);
    assert.equal(user.hp, 1 + Math.floor(user.stats.hp * share), `${key} in ${weather}`);
  }
  const healthy = duel(mon('venusaur', 3, ['synthesis']), mon('snorlax', 143, ['splash']));
  assert.equal(nothingFrom(use(healthy, fighterOf(healthy, 0), 'synthesis'), 0).length, 1);
});

test('Rest puts its user to sleep for three turns and restores all its HP', () => {
  const battle = duel(mon('snorlax', 143, ['rest']), mon('rival', 143, ['splash']));
  const snorlax = fighterOf(battle, 0);
  snorlax.hp = 1;
  const events = use(battle, snorlax, 'rest');
  assert.deepEqual(snorlax.status, { kind: 'slp', turns: 3 });
  assert.ok(events.some((event) => event.type === 'status' && event.side === 0 && event.status === 'slp'));
  assert.equal(snorlax.hp, snorlax.stats.hp);
  assert.deepEqual(nothingFrom(events, 0), []);
});

test('Rest fails at full HP, while asleep, with Insomnia and on Electric Terrain', () => {
  const restFails = (prepare: (battle: BattleState, snorlax: BattleFighter) => void, key = 'rest') => {
    const battle = duel(mon('snorlax', 143, ['rest', 'sleep-talk']), mon('rival', 143, ['splash']));
    const snorlax = fighterOf(battle, 0);
    snorlax.hp = 1;
    prepare(battle, snorlax);
    const before = snorlax.hp;
    const events = use(battle, snorlax, key);
    assert.equal(snorlax.hp, before);
    return nothingFrom(events, 0).length === 1;
  };
  assert.ok(restFails((_battle, snorlax) => (snorlax.hp = snorlax.stats.hp)));
  assert.ok(restFails((_battle, snorlax) => (snorlax.status = { kind: 'slp', turns: 5 }), 'sleep-talk'));
  assert.ok(restFails((_battle, snorlax) => (snorlax.ability = 'insomnia')));
  assert.ok(restFails((battle) => Object.assign(battle.field, { terrain: 'electric', terrainTurns: 5 })));
});

test('Acupressure on its user works behind a Substitute of its own', () => {
  const battle = duel(mon('snorlax', 143, ['acupressure']), mon('rival', 143, ['splash']));
  const snorlax = fighterOf(battle, 0);
  snorlax.volatiles.substitute = 50;
  const events = use(battle, snorlax, 'acupressure');
  assert.ok(events.some((event) => event.type === 'boost' && event.side === 0 && event.by === 2));
});

test('a status move stops at the target Substitute', () => {
  const battle = duel(mon('pikachu', 25, ['thunder-wave']), mon('snorlax', 143, ['splash']));
  fighterOf(battle, 1).volatiles.substitute = 50;
  assert.ok(use(battle, fighterOf(battle, 0), 'thunder-wave').some((event) => event.type === 'nothing' && event.reason === 'substitute'));
  assert.equal(fighterOf(battle, 1).status, null);
});

test('Mold Breaker gets a reflectable move past Magic Bounce', () => {
  const battle = duel(mon('snorlax', 143, ['growl']), mon('espeon', 196, ['splash']));
  fighterOf(battle, 0).ability = 'mold-breaker';
  fighterOf(battle, 1).ability = 'magic-bounce';
  use(battle, fighterOf(battle, 0), 'growl');
  assert.deepEqual([fighterOf(battle, 0).boosts.atk, fighterOf(battle, 1).boosts.atk], [0, -1]);
});

test('Thunder Wave on a Ground type is stopped by the type before the target ability', () => {
  const battle = duel(mon('pikachu', 25, ['thunder-wave']), mon('snorlax', 143, ['splash']));
  const snorlax = fighterOf(battle, 1);
  snorlax.types = ['ground'];
  snorlax.ability = 'volt-absorb';
  const events = use(battle, fighterOf(battle, 0), 'thunder-wave');
  assert.ok(immune(events, 1));
  assert.ok(!showedAbility(events, 1));
  assert.equal(snorlax.status, null);
});

test('a status move with raised priority cannot touch a Dark foe but still reaches a Dark ally', () => {
  const battle = duel(mon('sableye', 302, ['thunder-wave']), mon('umbreon', 197, ['splash']));
  assert.ok(immune(use(battle, fighterOf(battle, 0), 'thunder-wave', 1), 1));
  assert.equal(fighterOf(battle, 1).status, null);

  const doubles = battleOf(2, [mon('sableye', 302, ['teeter-dance']), mon('ally', 197, ['splash'])], [mon('foe', 197, ['splash']), mon('other', 143, ['splash'])]);
  const [sableye, ally] = doubles.sides[0].team;
  const [darkFoe, otherFoe] = doubles.sides[1].team;
  const events = use(doubles, sableye, 'teeter-dance', 1);
  assert.ok(ally.volatiles.confusion);
  assert.ok(otherFoe.volatiles.confusion);
  assert.equal(darkFoe.volatiles.confusion, undefined);
  assert.ok(events.some((event) => event.type === 'immune' && event.side === 1 && event.slot === 0));
});

test('Good as Gold blocks a status move and shows the ability', () => {
  const battle = duel(mon('pikachu', 25, ['thunder-wave']), mon('gholdengo', 1000, ['splash']));
  fighterOf(battle, 1).ability = 'good-as-gold';
  const events = use(battle, fighterOf(battle, 0), 'thunder-wave');
  assert.ok(showedAbility(events, 1));
  assert.ok(immune(events, 1));
  assert.equal(fighterOf(battle, 1).status, null);
});

test('Magic Coat sends a reflectable move back but lets the rest through', () => {
  const bounced = duel(mon('snorlax', 143, ['thunder-wave']), mon('espeon', 196, ['splash']));
  fighterOf(bounced, 1).volatiles.magicCoat = bounced.turn;
  const events = use(bounced, fighterOf(bounced, 0), 'thunder-wave');
  assert.ok(events.some((event) => event.type === 'bounced' && event.side === 1));
  assert.equal(fighterOf(bounced, 0).status?.kind, 'par');
  assert.equal(fighterOf(bounced, 1).status, null);

  const copied = duel(mon('snorlax', 143, ['psych-up']), mon('espeon', 196, ['splash']));
  const espeon = fighterOf(copied, 1);
  espeon.volatiles.magicCoat = copied.turn;
  espeon.boosts.atk = 2;
  use(copied, fighterOf(copied, 0), 'psych-up');
  assert.equal(fighterOf(copied, 0).boosts.atk, 2);
});

test('a move Magic Bounce sends back counts as the bouncer doing, so Defiant answers it', () => {
  const battle = duel(mon('braviary', 628, ['growl']), mon('espeon', 196, ['splash']));
  fighterOf(battle, 0).ability = 'defiant';
  fighterOf(battle, 1).ability = 'magic-bounce';
  use(battle, fighterOf(battle, 0), 'growl');
  assert.equal(fighterOf(battle, 0).boosts.atk, 1);
});

test('a stat-lowering move says it did nothing once the stat cannot drop further', () => {
  const battle = duel(mon('snorlax', 143, ['growl']), mon('rival', 143, ['splash']));
  fighterOf(battle, 1).boosts.atk = -6;
  assert.equal(nothingFrom(use(battle, fighterOf(battle, 0), 'growl'), 0).length, 1);
});

test('Confuse Ray and a repeated Tar Shot land without saying they did nothing', () => {
  const confused = duel(mon('gengar', 94, ['confuse-ray']), mon('snorlax', 143, ['splash']));
  const confuseRay = use(confused, fighterOf(confused, 0), 'confuse-ray');
  assert.ok(fighterOf(confused, 1).volatiles.confusion);
  assert.deepEqual(nothingFrom(confuseRay, 0), []);

  const tarred = duel(mon('coalossal', 839, ['tar-shot']), mon('snorlax', 143, ['splash']));
  use(tarred, fighterOf(tarred, 0), 'tar-shot');
  const again = use(tarred, fighterOf(tarred, 0), 'tar-shot');
  assert.equal(fighterOf(tarred, 1).boosts.spd, -2);
  assert.deepEqual(nothingFrom(again, 0), []);
});

test('Attract on a fighter already in love fails without blaming the genders', () => {
  const battle = duel(mon('snorlax', 143, ['attract']), mon('rival', 143, ['splash']));
  const [user, rival] = [fighterOf(battle, 0), fighterOf(battle, 1)];
  user.gender = 'male';
  rival.gender = 'female';
  rival.volatiles.attract = user;
  const failures = nothingFrom(use(battle, user, 'attract'), 0);
  assert.equal(failures.length, 1);
  const [failure] = failures;
  assert.ok(failure.type === 'nothing');
  assert.equal(failure.reason, undefined);
});

test('Defog clears the hazards on both sides, and does nothing when there is nothing to lower or clear', () => {
  const battle = duel(mon('pidgeot', 18, ['defog']), mon('snorlax', 143, ['splash']));
  battle.sides[0].hazards.spikes = 1;
  battle.sides[1].hazards.stealthrock = true;
  use(battle, fighterOf(battle, 0), 'defog');
  assert.equal(battle.sides[0].hazards.spikes, 0);
  assert.equal(battle.sides[1].hazards.stealthrock, false);

  const clean = duel(mon('pidgeot', 18, ['defog']), mon('snorlax', 143, ['splash']));
  fighterOf(clean, 1).boosts.eva = -6;
  assert.equal(nothingFrom(use(clean, fighterOf(clean, 0), 'defog'), 0).length, 1);
});

test('a status move for an ally reports no target when the ally has fainted', () => {
  const battle = battleOf(2, [mon('user', 143, ['aromatic-mist']), mon('ally', 143, ['splash'])], [mon('foe', 143, ['splash']), mon('other', 143, ['splash'])]);
  const [user, ally] = battle.sides[0].team;
  ally.hp = 0;
  const events = use(battle, user, 'aromatic-mist');
  assert.ok(events.some((event) => event.type === 'notarget' && event.side === 0));
  assert.equal(ally.boosts.sdef, 0);
});
