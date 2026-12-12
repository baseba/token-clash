import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, submit } from './battle.js';
import { rng } from '../../shared/domain/random.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let count = 0;
const mon = (finalID: number, moves: string[], extra: Record<string, unknown> = {}): any => ({ id: `m${count++}`, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves, ...extra });
const battleRolling = (a: any, b: any, random: () => number) => createBattle({ id: 'x', random, sides: [{ trainerId: 'a', name: 'A', entries: [a] }, { trainerId: 'b', name: 'B', entries: [b] }] });
const battle = (a: any, b: any, seed = 1) => battleRolling(a, b, rng(seed));
const active = (b: any, side: number) => b.sides[side].team[b.sides[side].slots[0].fighter];
const turn = (b: any, mine: string, theirs: string) => {
  submit(b, 0, { type: 'move', move: active(b, 0).moves.findIndex((move: any) => move.key === mine) });
  return submit(b, 1, { type: 'move', move: active(b, 1).moves.findIndex((move: any) => move.key === theirs) }) ?? [];
};
const dealt = (events: any[], side: number) => events.filter((event) => event.side === side && event.type === 'damage').reduce((sum, event) => sum + event.amount, 0);
const snorlax = (extra = {}) => mon(143, ['splash'], { abilityChoice: 'thick-fat', ...extra });
const holding = (heldItem?: string) => (heldItem ? { heldItem } : {});
const hitFor = (attacker: any, move: string, defender: any = snorlax()) => dealt(turn(battle(attacker, defender, 3), move, 'splash'), 1);
const itemShown = (events: any[], side: number) => events.some((event) => event.type === 'item' && event.side === side);
const itemHurt = (events: any[], side: number) => events.some((event) => event.type === 'hurt' && event.side === side && event.cause === 'item');
const machamp = (moves: string[], extra = {}) => mon(68, moves, { abilityChoice: 'guts', ...extra });

test('a battle with no items has no item in it', () => {
  const b = battle(mon(6, ['flamethrower']), snorlax());
  assert.equal('item' in active(b, 0), false);
});

test('a type booster and a Life Orb make attacks stronger; the Orb costs a tenth of its HP each time', () => {
  const plain = dealt(turn(battle(mon(6, ['flamethrower']), snorlax(), 3), 'flamethrower', 'splash'), 1);
  const charcoal = dealt(turn(battle(mon(6, ['flamethrower'], { heldItem: 'charcoal' }), snorlax(), 3), 'flamethrower', 'splash'), 1);
  const orb = battle(mon(6, ['flamethrower'], { heldItem: 'life-orb' }), snorlax(), 3);
  const events = turn(orb, 'flamethrower', 'splash');
  assert.ok(charcoal > plain && dealt(events, 1) > charcoal, `${plain} ${charcoal} ${dealt(events, 1)}`);
  assert.ok(itemShown(events, 0));
  assert.ok(itemHurt(events, 0));
  assert.equal(active(orb, 0).hp, active(orb, 0).stats.hp - Math.floor(active(orb, 0).stats.hp / 10));
});

test('Leftovers heal at the end of the turn; a Sitrus Berry heals once at half HP and is gone', () => {
  const b = battle(mon(6, ['splash']), snorlax({ heldItem: 'leftovers' }));
  active(b, 1).hp = 100;
  assert.ok(itemShown(turn(b, 'splash', 'splash'), 1));
  assert.equal(active(b, 1).hp, 100 + Math.floor(active(b, 1).stats.hp / 16));
  const berry = battle(mon(68, ['tackle']), snorlax({ heldItem: 'sitrus-berry' }));
  const target = active(berry, 1);
  target.hp = Math.floor(target.stats.hp / 2) + 10;
  const events = turn(berry, 'tackle', 'splash');
  assert.ok(events.some((event: any) => event.type === 'item' && event.usedUp));
  assert.equal(target.item, null);
});

test('a Focus Sash keeps a Pokémon at full HP standing with 1 HP, once', () => {
  const b = battle(mon(68, ['close-combat']), mon(10, ['splash'], { heldItem: 'focus-sash', battleLevel: 20 }));
  turn(b, 'close-combat', 'splash');
  assert.equal(active(b, 1).hp, 1);
  assert.equal(active(b, 1).item, null);
});

test('a Muscle Band powers up physical attacks only and Wise Glasses special attacks only', () => {
  const charizard = (heldItem?: string) => mon(6, ['tackle', 'water-gun'], holding(heldItem));
  assert.ok(hitFor(charizard('muscle-band'), 'tackle') > hitFor(charizard(), 'tackle'));
  assert.equal(hitFor(charizard('muscle-band'), 'water-gun'), hitFor(charizard(), 'water-gun'));
  assert.ok(hitFor(charizard('wise-glasses'), 'water-gun') > hitFor(charizard(), 'water-gun'));
  assert.equal(hitFor(charizard('wise-glasses'), 'tackle'), hitFor(charizard(), 'tackle'));
});

test('an Expert Belt powers up super effective hits only', () => {
  const charizard = (heldItem?: string) => mon(6, ['rock-smash', 'tackle'], holding(heldItem));
  assert.ok(hitFor(charizard('expert-belt'), 'rock-smash') > hitFor(charizard(), 'rock-smash'));
  assert.equal(hitFor(charizard('expert-belt'), 'tackle'), hitFor(charizard(), 'tackle'));
});

test('a Scope Lens on top of Focus Energy makes every hit critical', () => {
  const critsAfterFocusEnergy = (heldItem?: string) => {
    const battleState = battle(mon(6, ['focus-energy', 'tackle'], holding(heldItem)), snorlax(), 3);
    turn(battleState, 'focus-energy', 'splash');
    return [1, 2, 3, 4].flatMap(() =>
      turn(battleState, 'tackle', 'splash')
        .filter((event: any) => event.type === 'damage' && event.side === 1)
        .map((event: any) => event.crit),
    );
  };
  assert.deepEqual(critsAfterFocusEnergy('scope-lens'), [true, true, true, true]);
  assert.ok(critsAfterFocusEnergy().includes(false));
});

test('a Wide Lens makes a 95% accurate move never miss', () => {
  const missesOverSeeds = (heldItem?: string) => {
    let misses = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const events = turn(battle(mon(6, ['rock-tomb'], holding(heldItem)), snorlax(), seed), 'rock-tomb', 'splash');
      if (events.some((event) => event.type === 'miss' && event.side === 0)) misses++;
    }
    return misses;
  };
  assert.equal(missesOverSeeds('wide-lens'), 0);
  assert.ok(missesOverSeeds() > 0);
});

test('a Shell Bell heals an eighth of the damage dealt, but not at full HP', () => {
  const battleState = battle(mon(6, ['tackle'], holding('shell-bell')), snorlax(), 3);
  active(battleState, 0).hp = 100;
  const events = turn(battleState, 'tackle', 'splash');
  assert.ok(itemShown(events, 0));
  assert.equal(active(battleState, 0).hp, 100 + Math.floor(dealt(events, 1) / 8));
  const fullHp = battle(mon(6, ['tackle'], holding('shell-bell')), snorlax(), 3);
  const fullHpEvents = turn(fullHp, 'tackle', 'splash');
  assert.equal(itemShown(fullHpEvents, 0), false);
  assert.equal(active(fullHp, 0).hp, active(fullHp, 0).stats.hp);
});

test('a Lum Berry cures a status as soon as it lands and is gone', () => {
  const battleState = battle(mon(25, ['thunder-wave']), snorlax({ heldItem: 'lum-berry' }), 3);
  const events = turn(battleState, 'thunder-wave', 'splash');
  assert.ok(events.some((event) => event.type === 'status' && event.side === 1 && event.status === 'par'));
  assert.ok(events.some((event) => event.type === 'item' && event.side === 1 && event.usedUp));
  assert.ok(events.some((event) => event.type === 'cure' && event.side === 1 && event.status === 'par'));
  assert.equal(active(battleState, 1).status, null);
  assert.equal(active(battleState, 1).item, null);
});

test('a Focus Band sometimes keeps a Pokémon standing with 1 HP and stays held', () => {
  let survivors = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const battleState = battle(mon(68, ['close-combat']), mon(10, ['splash'], { heldItem: 'focus-band', battleLevel: 20 }), seed);
    const events = turn(battleState, 'close-combat', 'splash');
    if (active(battleState, 1).hp !== 1) continue;
    survivors++;
    assert.ok(itemShown(events, 1));
    assert.equal(active(battleState, 1).item, 'focus-band');
  }
  assert.ok(survivors > 0 && survivors < 20, `${survivors}`);
});

test('an Eviolite toughens a Pokémon that can still evolve, not a fully evolved one', () => {
  const taken = (finalID: number, heldItem?: string) => hitFor(mon(68, ['tackle']), 'tackle', mon(finalID, ['splash'], holding(heldItem)));
  assert.ok(taken(25, 'eviolite') < taken(25));
  assert.equal(taken(26, 'eviolite'), taken(26));
  assert.equal(taken(99999, 'eviolite'), taken(99999));
});

test('a type booster leaves moves of other types alone', () => {
  const charizard = (heldItem?: string) => mon(6, ['tackle'], holding(heldItem));
  assert.equal(hitFor(charizard('charcoal'), 'tackle'), hitFor(charizard(), 'tackle'));
});

const holderAfter = (heldItem: string, setUp: (foe: any) => void) => {
  const battleState = battle(machamp(['false-swipe'], holding(heldItem)), snorlax(), 3);
  active(battleState, 0).hp = 100;
  setUp(active(battleState, 1));
  return { events: turn(battleState, 'false-swipe', 'splash'), holder: active(battleState, 0), foe: active(battleState, 1) };
};
const orbCost = (holder: any) => Math.floor(holder.stats.hp / 10);

test('a Life Orb still costs a tenth of its HP when the hit deals no damage, while a Shell Bell heals nothing', () => {
  const orb = holderAfter('life-orb', (foe) => (foe.hp = 1));
  assert.equal(orb.foe.hp, 1);
  assert.ok(itemShown(orb.events, 0));
  assert.equal(orb.holder.hp, 100 - orbCost(orb.holder));
  const bell = holderAfter('shell-bell', (foe) => (foe.hp = 1));
  assert.equal(itemShown(bell.events, 0), false);
  assert.equal(bell.holder.hp, 100);
});

test('a Life Orb still costs a tenth of its HP when a substitute takes the hit, while a Shell Bell heals nothing', () => {
  const orb = holderAfter('life-orb', (foe) => (foe.volatiles.substitute = 999));
  assert.equal(orb.foe.hp, orb.foe.stats.hp);
  assert.ok(itemShown(orb.events, 0));
  assert.equal(orb.holder.hp, 100 - orbCost(orb.holder));
  const bell = holderAfter('shell-bell', (foe) => (foe.volatiles.substitute = 999));
  assert.equal(itemShown(bell.events, 0), false);
  assert.equal(bell.holder.hp, 100);
});

test('Sheer Force spares its user the Life Orb cost and the Shell Bell healing on a move with a secondary effect, not on any other move', () => {
  const after = (heldItem: string, move: string) => {
    const battleState = battle(mon(34, [move], holding(heldItem)), snorlax(), 3);
    Object.assign(active(battleState, 0), { ability: 'sheer-force', hp: 100 });
    return { events: turn(battleState, move, 'splash'), holder: active(battleState, 0) };
  };
  const forced = after('life-orb', 'flamethrower');
  assert.ok(dealt(forced.events, 1) > 0);
  assert.equal(itemShown(forced.events, 0), false);
  assert.equal(forced.holder.hp, 100);
  const plain = after('life-orb', 'earthquake');
  assert.equal(plain.holder.hp, 100 - orbCost(plain.holder));
  const bell = after('shell-bell', 'flamethrower');
  assert.ok(dealt(bell.events, 1) > 0);
  assert.equal(itemShown(bell.events, 0), false);
  assert.equal(bell.holder.hp, 100);
  assert.ok(after('shell-bell', 'earthquake').holder.hp > 100);
});

test('Leftovers do nothing at full HP', () => {
  const battleState = battle(mon(6, ['splash']), snorlax({ heldItem: 'leftovers' }));
  assert.equal(itemShown(turn(battleState, 'splash', 'splash'), 1), false);
});

test('Leftovers do nothing for a Pokémon that Bad Dreams knocks out at the end of the turn', () => {
  const battleState = battle(mon(491, ['splash'], { abilityChoice: 'bad-dreams' }), snorlax({ heldItem: 'leftovers' }));
  const sleeper = active(battleState, 1);
  sleeper.status = { kind: 'slp', turns: 3 };
  sleeper.hp = 1;
  const events = turn(battleState, 'splash', 'splash');
  assert.equal(sleeper.hp, 0);
  assert.equal(itemShown(events, 1), false);
});

test('a Sitrus Berry waits until HP is at half or less, then heals a quarter of max HP', () => {
  const tackle = hitFor(machamp(['tackle']), 'tackle');
  const afterHitLeaving = (hpLeft: number) => {
    const battleState = battle(machamp(['tackle']), snorlax({ heldItem: 'sitrus-berry' }), 3);
    const holder = active(battleState, 1);
    holder.stats.hp = 300;
    holder.hp = hpLeft + tackle;
    turn(battleState, 'tackle', 'splash');
    return holder;
  };
  const aboveHalf = afterHitLeaving(151);
  assert.equal(aboveHalf.hp, 151);
  assert.equal(aboveHalf.item, 'sitrus-berry');
  const atHalf = afterHitLeaving(150);
  assert.equal(atHalf.hp, 225);
  assert.equal(atHalf.item, null);
});

test('a Sitrus Berry is not eaten by a Pokémon the hit knocks out', () => {
  const battleState = battle(machamp(['tackle']), snorlax({ heldItem: 'sitrus-berry' }), 3);
  active(battleState, 1).hp = 1;
  assert.equal(itemShown(turn(battleState, 'tackle', 'splash'), 1), false);
});

test('a Focus Sash only works at full HP against a hit that would knock it out', () => {
  const caterpie = () => mon(10, ['splash'], { heldItem: 'focus-sash', battleLevel: 20 });
  const hurtBelowFull = battle(machamp(['close-combat']), caterpie());
  active(hurtBelowFull, 1).hp -= 1;
  turn(hurtBelowFull, 'close-combat', 'splash');
  assert.equal(active(hurtBelowFull, 1).hp, 0);
  assert.equal(active(hurtBelowFull, 1).item, 'focus-sash');
  const tackle = hitFor(machamp(['tackle']), 'tackle');
  const sturdy = battle(machamp(['tackle']), snorlax({ heldItem: 'focus-sash' }), 3);
  turn(sturdy, 'tackle', 'splash');
  assert.equal(active(sturdy, 1).hp, active(sturdy, 1).stats.hp - tackle);
  assert.equal(active(sturdy, 1).item, 'focus-sash');
});

test('a Focus Sash saves a Pokémon at full HP from a hit of exactly its HP', () => {
  const tackle = hitFor(machamp(['tackle']), 'tackle');
  const battleState = battle(machamp(['tackle']), snorlax({ heldItem: 'focus-sash' }), 3);
  const holder = active(battleState, 1);
  holder.stats.hp = tackle;
  holder.hp = tackle;
  turn(battleState, 'tackle', 'splash');
  assert.equal(holder.hp, 1);
  assert.equal(holder.item, null);
});

test('a Focus Sash cannot save a Pokémon whose max HP is 1', () => {
  const battleState = battle(mon(6, ['flamethrower']), mon(292, ['splash'], { heldItem: 'focus-sash', abilityChoice: 'wonder-guard' }), 3);
  const shedinja = active(battleState, 1);
  shedinja.stats.hp = 1;
  shedinja.hp = 1;
  const events = turn(battleState, 'flamethrower', 'splash');
  assert.equal(shedinja.hp, 0);
  assert.equal(itemShown(events, 1), false);
});

test('a Focus Band holds on a roll under 10% only, and only against a knockout blow', () => {
  const lucky = () => 0.05;
  const caterpieHit = (random: () => number, hp?: number) => {
    const battleState = battleRolling(machamp(['close-combat']), mon(10, ['splash'], { heldItem: 'focus-band', battleLevel: 20 }), random);
    if (hp !== undefined) active(battleState, 1).hp = hp;
    const events = turn(battleState, 'close-combat', 'splash');
    return { hp: active(battleState, 1).hp, shown: itemShown(events, 1) };
  };
  assert.deepEqual(caterpieHit(lucky), { hp: 1, shown: true });
  assert.deepEqual(caterpieHit(() => 0.1), { hp: 0, shown: false });
  assert.deepEqual(caterpieHit(lucky, 1), { hp: 0, shown: false });
  const snorlaxHit = (hpBeforeHit: (tackle: number, max: number) => number) => {
    const probe = battleRolling(machamp(['tackle']), snorlax(), lucky);
    const tackle = dealt(turn(probe, 'tackle', 'splash'), 1);
    const battleState = battleRolling(machamp(['tackle']), snorlax({ heldItem: 'focus-band' }), lucky);
    const holder = active(battleState, 1);
    holder.hp = hpBeforeHit(tackle, holder.stats.hp);
    const events = turn(battleState, 'tackle', 'splash');
    return { hp: holder.hp, shown: itemShown(events, 1) };
  };
  const glancing = snorlaxHit((_tackle, max) => max);
  assert.equal(glancing.shown, false);
  assert.ok(glancing.hp > 1);
  assert.deepEqual(snorlaxHit((tackle) => tackle), { hp: 1, shown: true });
});

test('a Rocky Helmet hurts a contact attacker by a sixth of its max HP and spares the rest', () => {
  const contact = battle(machamp(['tackle']), snorlax({ heldItem: 'rocky-helmet' }), 3);
  const events = turn(contact, 'tackle', 'splash');
  const attacker = active(contact, 0);
  assert.ok(itemShown(events, 1));
  assert.ok(itemHurt(events, 0));
  assert.equal(attacker.hp, attacker.stats.hp - Math.floor(attacker.stats.hp / 6));
  const ranged = battle(mon(6, ['flamethrower']), snorlax({ heldItem: 'rocky-helmet' }), 3);
  assert.equal(itemShown(turn(ranged, 'flamethrower', 'splash'), 1), false);
  assert.equal(active(ranged, 0).hp, active(ranged, 0).stats.hp);
});

test('a Rocky Helmet does nothing to an attacker that Rough Skin already knocked out', () => {
  const battleState = battle(machamp(['tackle']), mon(445, ['splash'], { heldItem: 'rocky-helmet', abilityChoice: 'rough-skin' }), 3);
  active(battleState, 0).hp = 1;
  const events = turn(battleState, 'tackle', 'splash');
  assert.equal(active(battleState, 0).hp, 0);
  assert.equal(itemShown(events, 1), false);
});
