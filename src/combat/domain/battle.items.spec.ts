import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, submit } from './battle.js';
import { rng } from '../../shared/domain/random.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let count = 0;
const mon = (finalID: number, moves: string[], extra: Record<string, unknown> = {}): any => ({ id: `m${count++}`, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves, ...extra });
const battle = (a: any, b: any, seed = 1) => createBattle({ id: 'x', random: rng(seed), sides: [{ trainerId: 'a', name: 'A', entries: [a] }, { trainerId: 'b', name: 'B', entries: [b] }] });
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
  assert.ok(events.some((event: any) => event.type === 'item' && event.side === 0));
  assert.equal(active(orb, 0).hp, active(orb, 0).stats.hp - Math.floor(active(orb, 0).stats.hp / 10));
});

test('Leftovers heal at the end of the turn; a Sitrus Berry heals once at half HP and is gone', () => {
  const b = battle(mon(6, ['splash']), snorlax({ heldItem: 'leftovers' }));
  active(b, 1).hp = 100;
  turn(b, 'splash', 'splash');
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
});
