import { test } from 'node:test';
import assert from 'node:assert/strict';
import { speciesIdByName } from '../../catalog/domain/creatures.js';
import { rng, type Random } from '../../shared/domain/random.js';
import { offeredAt, REWARD_KINDS, restRewards, type RestContext, type Reward, type RewardTarget, type RewardTier } from './rewards.js';

const NO_EVS = { hp: 0, atk: 0, def: 0, satk: 0, sdef: 0, spd: 0 };

function member(uid: string, name: string, level: number, final: string): RewardTarget {
  return { uid, speciesId: speciesIdByName(name) as number, finalId: speciesIdByName(final) as number, level, known: [], abilities: [], evs: { ...NO_EVS }, ivs: { hp: 31, atk: 10, def: 31, satk: 31, sdef: 31, spd: 31 }, nature: null, shiny: false, item: null };
}

const party = [member('a', 'Charmander', 18, 'Charizard'), member('b', 'Abra', 15, 'Alakazam'), member('c', 'Machop', 20, 'Machamp'), member('d', 'Kadabra', 34, 'Alakazam')];
const rest = (context: Partial<RestContext> = {}): RestContext => ({ floor: 0, boss: false, cap: 40, minTier: 'common', recruitable: true, ...context });
const rests = (context: RestContext): Reward[][] => Array.from({ length: 300 }, (_, seed) => restRewards(party, context, rng(seed)));
const share = (context: RestContext, matches: (reward: Reward) => boolean): number => {
  const rewards = rests(context).flat();
  return rewards.filter(matches).length / rewards.length;
};
const ofTier = (tier: RewardTier) => (reward: Reward) => reward.tier === tier;
const always = (value: number): Random => () => value;

test('a rest asked for more rewards than there are kinds offers every kind once and stops', () => {
  const rewards = restRewards(party, rest({ floor: 10, count: REWARD_KINDS.length + 7 }), rng(1));
  assert.equal(rewards.length, REWARD_KINDS.length);
  assert.equal(new Set(rewards.map((reward) => reward.kind)).size, REWARD_KINDS.length);
});

test('a calm room asked for more rewards than it has common kinds offers each of them once and stops', () => {
  const rewards = restRewards(party, rest({ maxTier: 'common', count: 12 }), rng(1));
  assert.equal(rewards.length, 10);
  assert.equal(new Set(rewards.map((reward) => reward.kind)).size, 10);
  assert.ok(rewards.every((reward) => reward.tier === 'common'));
});

test('a promised tier binds only the last slot, and only until some reward already keeps the promise', () => {
  const tiers = rests(rest({ floor: 10, minTier: 'rare', count: 3 })).map((rewards) => rewards.map((reward) => reward.tier).join(' '));
  assert.ok(tiers.some((drawn) => drawn.startsWith('common')), 'the first slots can still be common');
  assert.ok(tiers.includes('rare common common') && tiers.includes('common rare common'), 'one rare reward keeps the promise for the last slot');
  assert.ok(tiers.every((drawn) => drawn.split(' ').some((tier) => tier !== 'common')));
});

test('a favoured kind doubles the weight of its tier while it is still to be drawn', () => {
  const single = rest({ count: 1 });
  assert.ok(share({ ...single, favored: ['stone'] }, ofTier('epic')) > 1.5 * share(single, ofTier('epic')));
  assert.ok(share({ ...single, favored: ['tm', 'stone'] }, ofTier('common')) < 0.8 * share(single, ofTier('common')));
});

test('a favoured kind is picked within its tier about seven times in ten', () => {
  const stones = share(rest({ minTier: 'epic', maxTier: 'epic', count: 1, favored: ['stone'] }), (reward) => reward.kind === 'stone');
  assert.ok(stones > 0.5 && stones < 0.95, `${stones}`);
});

test('a rest offers at most one reward of each family, unless the rumour favours it', () => {
  const families = [['tm', 'tutor', 'eggMove', 'powerTm', 'mushroom', 'memory', 'gem', 'supportTm', 'quickClaw', 'teraShard'], ['candy', 'expCandy', 'expShare', 'candyJar'], ['vitamin', 'feather', 'machoBrace', 'vitaminBag', 'weights', 'bottleCap', 'goldCap'], ['commonItem', 'rareItem', 'epicItem']];
  const most = (context: RestContext, family: string[]) => Math.max(...rests(context).map((rewards) => rewards.filter((reward) => family.includes(reward.kind)).length));
  for (const family of families) assert.equal(most(rest({ floor: 10 }), family), 1, family[0]);
  assert.ok(most(rest({ floor: 10, favored: ['tm', 'tutor', 'memory'] }), families[0]) > 1);
});

test('a kind offered in the last two stops waits, and comes back after them', () => {
  const kindsAfter = (floor: number) => new Set(rests(rest({ floor: 10, offered: [{ floor, kind: 'tm', detail: null }, { floor, kind: 'mint', detail: null }] })).flat().map((reward) => reward.kind));
  for (const floor of [8, 9, 10]) assert.ok(!kindsAfter(floor).has('tm') && !kindsAfter(floor).has('mint'), `${floor}`);
  assert.ok(kindsAfter(7).has('tm') && kindsAfter(7).has('mint'));
});

test('a move offered in the last eight floors is not offered again under any kind', () => {
  const context = rest({ floor: 20, favored: ['tm', 'tutor', 'memory', 'powerTm'] });
  const movesOf = (rewards: Reward[]) => rewards.flatMap((reward) => ('move' in reward ? [reward.move] : []));
  const [move] = movesOf(rests(context).flat());
  const movesAfter = (floor: number) => movesOf(rests({ ...context, offered: [{ floor, kind: 'gem', detail: move }] }).flat());
  assert.ok(!movesAfter(12).includes(move));
  assert.ok(movesAfter(11).includes(move));
  for (const rewards of rests(context)) assert.equal(new Set(movesOf(rewards)).size, movesOf(rewards).length);
});

test('a held item offered in the last eight floors gives way to another of its tier', () => {
  const context = rest({ floor: 20, favored: ['rareItem'] });
  const itemsOf = (from: RestContext) => rests(from).flat().flatMap((reward) => (reward.kind === 'rareItem' && 'item' in reward ? [reward.item] : []));
  const [item] = itemsOf(context);
  const itemsAfter = (floor: number) => itemsOf({ ...context, offered: [{ floor, kind: 'rareItem', detail: item }] });
  assert.ok(itemsAfter(12).length > 0 && !itemsAfter(12).includes(item));
  assert.ok(itemsAfter(11).includes(item));
});

test('what a stop offered is remembered with its floor, its kind and the move or item it gave', () => {
  const base = { id: 'r', tier: 'rare' as const, fits: [], reasons: {} };
  assert.deepEqual(offeredAt(7, [{ ...base, kind: 'tm', move: 'surf' }, { ...base, kind: 'rareItem', item: 'leftovers' }, { ...base, kind: 'mint' }]), [
    { floor: 7, kind: 'tm', detail: 'surf' },
    { floor: 7, kind: 'rareItem', detail: 'leftovers' },
    { floor: 7, kind: 'mint', detail: null },
  ]);
});

test('a roll on the edge between two tiers goes to the lower one, and one at the favoured chance to any kind of the tier', () => {
  const atEdge = restRewards(party, rest({ floor: 25, minTier: 'rare', count: 1, favored: ['stone'] }), always(0.5));
  assert.deepEqual(atEdge.map((reward) => reward.tier), ['rare']);
  const atChance = restRewards(party, rest({ minTier: 'epic', maxTier: 'epic', count: 1, favored: ['stone'] }), always(0.7));
  assert.deepEqual(atChance.map((reward) => [reward.tier, reward.kind === 'stone']), [['epic', false]]);
});
