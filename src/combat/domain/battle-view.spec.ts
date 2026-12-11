import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleEvent } from './battle-types.js';
import { createBattle, publicState, submit, viewEvents } from './battle.js';
import { rng } from '../../shared/domain/random.js';

const STATS = { hp: 180, atk: 90, def: 80, satk: 70, sdef: 60, spd: 50 };

test('a rival sees a form change and new stats only as percentages, while the owner sees the real numbers', () => {
  const events: BattleEvent[] = [
    { type: 'form', side: 1, hp: 90, max: 180, form: 'zen', stats: STATS, types: ['fire', 'psychic'], sprite: '555' },
    { type: 'stats', side: 1, name: 'Darmanitan', stats: STATS },
  ];
  assert.deepEqual(viewEvents(events, 0), [
    { type: 'form', side: 1, hp: 50, max: 100, pct: true, form: 'zen', stats: { hp: 100 }, types: ['fire', 'psychic'], sprite: '555' },
    { type: 'stats', side: 1, name: 'Darmanitan', stats: { hp: 100 } },
  ]);
  assert.deepEqual(viewEvents(events, 1), events);
});

test('a pending Wish on the lead shows on its side of the public state', () => {
  const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
  const mon = (id: string): any => ({ id, finalID: 143, baseID: 143, rarity: 'rare', level: 50, ivs: IV, learned: ['tackle'], moveset: ['tackle'] });
  const battle = createBattle({ id: 'wish', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [mon('a')] }, { trainerId: 'b', name: 'B', entries: [mon('b')] }] });
  battle.sides[0].slots[0].wish = { at: 2, amount: 50, name: 'Snorlax' };
  const [wishing, waiting] = publicState(battle, 1).sides;
  assert.equal(wishing.wish, true);
  assert.equal('wish' in waiting, false);
});

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let counter = 0;
const mon = (finalID: number, moves: string[], extra: object = {}): any => ({ id: `v${counter++}`, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves, ...extra });
const duel = (mine: unknown, theirs: unknown) =>
  createBattle({ id: 'view', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [mine].flat() as any }, { trainerId: 'b', name: 'B', entries: [theirs].flat() as any }] });
const play = (battle: ReturnType<typeof duel>, mine: number, theirs: number) => {
  submit(battle, 0, { type: 'move', move: mine });
  return submit(battle, 1, { type: 'move', move: theirs }) ?? [];
};

test('a rival sees a hit that did no damage as zero percent, and a scratch as at least one', () => {
  const nothing: BattleEvent = { type: 'damage', side: 1, slot: 0, hp: 200, max: 200, amount: 0, eff: 1, crit: false };
  const scratch: BattleEvent = { type: 'damage', side: 1, slot: 0, hp: 999, max: 1000, amount: 1, eff: 1, crit: false };
  assert.deepEqual(viewEvents([nothing, scratch], 0).map((event) => 'amount' in event && event.amount), [0, 1]);
});

test('the field shows the rooms in play and whether an ability is hiding the weather', () => {
  const battle = duel(mon(55, ['rain-dance', 'trick-room'], { abilityChoice: 'cloud-nine' }), mon(143, ['splash']));
  play(battle, 0, 0);
  play(battle, 1, 0);
  const { field } = publicState(battle, null);
  assert.equal(field.weather, 'rain');
  assert.equal(field.weatherSuppressed, true);
  assert.ok(field.rooms.trickroom);
});

test('each side shows the conditions that protect it', () => {
  const battle = duel(mon(16, ['tailwind']), mon(143, ['splash']));
  play(battle, 0, 0);
  assert.deepEqual(publicState(battle, 1).sides.map((side) => Object.keys(side.conds)), [['tailwind'], []]);
});

test('the intro is only replayed while the first turn is still being chosen', () => {
  const battle = duel([mon(130, ['u-turn'], { abilityChoice: 'intimidate' }), mon(143, ['splash']), mon(143, ['splash'])], mon(143, ['splash']));
  assert.ok(publicState(battle, null).intro.length > 0);
  play(battle, 0, 0);
  assert.equal(battle.phase, 'switchout');
  assert.equal(battle.turn, 1);
  assert.deepEqual(publicState(battle, null).intro, []);
});
