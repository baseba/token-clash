import { test } from 'node:test';
import assert from 'node:assert/strict';
import { speciesIdByName } from '../../catalog/domain/creatures.js';
import { HELD_ITEMS } from '../../catalog/domain/held-items.js';
import { rng, type Random } from '../../shared/domain/random.js';
import { cordEvolution, restRewards, statChoices, stoneEvolution, type RestContext, type Reward, type RewardKind, type RewardTarget, type RewardTier } from './rewards.js';

const NO_EVS = { hp: 0, atk: 0, def: 0, satk: 0, sdef: 0, spd: 0 };
const PERFECT_IVS = { hp: 31, atk: 31, def: 31, satk: 31, sdef: 31, spd: 31 };
const FULL_EVS = { ...NO_EVS, hp: 252, atk: 252, def: 6 };

function member(uid: string, name: string, level: number, final = name, known: string[] = []): RewardTarget {
  return { uid, speciesId: speciesIdByName(name) as number, finalId: speciesIdByName(final) as number, level, known, abilities: [], evs: { ...NO_EVS }, ivs: { ...PERFECT_IVS, atk: 10 }, nature: null, shiny: false, item: null };
}

function offers(party: readonly RewardTarget[], kind: RewardKind, tier: RewardTier, context: Partial<RestContext> = {}): Reward[] {
  const rest: RestContext = { floor: 20, boss: false, cap: 40, recruitable: true, minTier: tier, maxTier: tier, count: 1, favored: [kind], ...context };
  return Array.from({ length: 200 }, (_, seed) => restRewards(party, rest, rng(seed))).flat().filter((reward) => reward.kind === kind);
}

function offer(party: readonly RewardTarget[], kind: RewardKind, tier: RewardTier, context: Partial<RestContext> = {}): Reward {
  const found = offers(party, kind, tier, context)[0];
  assert.ok(found, `no ${kind} offered`);
  return found;
}

const levelsOf = (reward: Reward): number => ('levels' in reward ? reward.levels : 0);

test('a move reward says if the move is of its own type, adds power to a type it already hits, or brings new coverage', () => {
  const party = [member('m', 'Machop', 20, 'Machamp'), member('c', 'Charmander', 20, 'Charizard', ['rock-smash', 'ember']), member('s', 'Squirtle', 20, 'Blastoise', ['tackle']), member('p', 'Pikachu', 20, 'Pikachu', ['brick-break']), member('k', 'Magikarp', 20, 'Gyarados')];
  const brickBreak = offers(party, 'tm', 'rare').find((reward) => 'move' in reward && reward.move === 'brick-break');
  assert.deepEqual(brickBreak && [brickBreak.id, brickBreak.fits, brickBreak.reasons], [
    '20:tm:brick-break',
    ['m', 'c', 's'],
    { m: 'De su tipo · Poder 75', c: 'Otro tipo · Poder 75', s: 'Cobertura nueva · Poder 75', p: 'Ya lo conoce', k: 'No lo aprende' },
  ]);
  const bulkUp = offers(party, 'supportTm', 'rare').find((reward) => 'move' in reward && reward.move === 'bulk-up');
  assert.equal(bulkUp?.reasons.m, 'Movimiento de apoyo');
  const nastyPlot = offers(party, 'mushroom', 'common').find((reward) => 'move' in reward && reward.move === 'nasty-plot');
  assert.equal(nastyPlot?.reasons.p, 'Lo aprendería pronto · Movimiento de apoyo');
});

test('every move reward kind is offered, and only with a move someone can learn', () => {
  const party = [member('a', 'Charmander', 30, 'Charizard'), member('b', 'Squirtle', 30, 'Blastoise'), member('c', 'Pikachu', 30), member('d', 'Machop', 20, 'Machamp')];
  const kinds = [['tm', 'rare'], ['tutor', 'rare'], ['eggMove', 'rare'], ['memory', 'rare'], ['supportTm', 'rare'], ['quickClaw', 'rare'], ['gem', 'common'], ['mushroom', 'common'], ['powerTm', 'epic'], ['teraShard', 'epic']] as const;
  for (const [kind, tier] of kinds) assert.ok(offers(party, kind, tier).length, kind);
  const magikarp = [member('k', 'Magikarp', 20, 'Gyarados', ['splash', 'tackle', 'flail'])];
  for (const [kind, tier] of kinds) for (const reward of offers(magikarp, kind, tier)) assert.ok('move' in reward && typeof reward.move === 'string' && reward.fits.length, `${kind} ${reward.id}`);
});

test('a candy says how many levels it gives, and stops at the level cap', () => {
  const candy = offer([member('a', 'Bulbasaur', 5, 'Venusaur'), member('b', 'Pikachu', 20)], 'candy', 'common', { cap: 20 });
  assert.deepEqual([candy.fits, candy.reasons], [['a'], { a: 'Nv 5 → 7', b: 'Ya está en el tope (Nv 20)' }]);
});

test('Exp. Candies and Exp. Shares give one level and Candy Jars three, one more with sweet rumours, even with one Pokémon below the cap', () => {
  const party = [member('a', 'Charmander', 12, 'Charizard'), member('b', 'Pikachu', 12), member('c', 'Eevee', 20)];
  const levels = (kind: RewardKind, tier: RewardTier, candyBonus = 0) => {
    const reward = offer(party, kind, tier, { cap: 20, candyBonus });
    assert.deepEqual([reward.fits, reward.reasons.c], [['a', 'b'], 'Ya está en el tope (Nv 20)'], kind);
    return levelsOf(reward);
  };
  assert.deepEqual([levels('expCandy', 'common'), levels('expCandy', 'common', 1)], [1, 2]);
  assert.deepEqual([levels('expShare', 'common'), levels('expShare', 'common', 1)], [1, 2]);
  assert.deepEqual([levels('candyJar', 'epic'), levels('candyJar', 'epic', 1)], [3, 4]);
  assert.equal(offer(party, 'candyJar', 'epic', { cap: 20, candyBonus: 1 }).reasons.a, 'Nv 12 → 16 · ¡evoluciona en Charmeleon!');
  assert.ok(offers([member('a', 'Charmander', 12, 'Charizard'), member('c', 'Eevee', 20)], 'expCandy', 'common', { cap: 20 }).length > 0);
});

const newborns = [{ ...member('a', 'Machop', 1, 'Machamp'), ivs: { ...PERFECT_IVS, hp: 30 } }, { ...member('b', 'Abra', 1, 'Alakazam'), ivs: PERFECT_IVS, nature: 'timid', evs: FULL_EVS }];

test('a training reward says what it raises, even when the battle stats stay the same, and why it does not fit', () => {
  const reasons = (kind: RewardKind, tier: RewardTier) => {
    const reward = offer(newborns, kind, tier);
    assert.deepEqual(reward.fits, ['a'], kind);
    return reward.reasons;
  };
  assert.deepEqual(reasons('weights', 'common'), { a: 'Sus IVs suben hasta 8', b: 'Todos sus IVs ya son 31' });
  assert.deepEqual(reasons('machoBrace', 'rare'), { a: '+192 EVs', b: 'No le queda espacio para esos EVs' });
  assert.deepEqual(reasons('vitaminBag', 'rare'), { a: 'Ataque 6 → 7', b: 'No le queda espacio para esos EVs' });
  assert.deepEqual(reasons('goldCap', 'epic'), { a: '1 IVs suben a 31', b: 'Todos sus IVs ya son 31' });
  assert.equal(reasons('idealMint', 'common').b, 'Ya es Miedosa');
  const cap = offers(newborns, 'bottleCap', 'rare').find((reward) => 'stat' in reward && reward.stat === 'hp');
  assert.deepEqual(cap && [cap.id, cap.reasons], ['20:bottleCap:hp', { a: 'IV de PS: 30 → 31', b: 'Todos sus IVs ya son 31' }]);
});

test('EV rewards count only the EVs they add, and a vitamin says when no room is left at all', () => {
  const party = [{ ...member('a', 'Machop', 1, 'Machamp'), evs: { ...NO_EVS, hp: 100 } }, newborns[1]];
  assert.equal(offer(party, 'vitaminBag', 'rare').reasons.a, '+128 EVs');
  const vitamin = offers(party, 'vitamin', 'common').find((reward) => 'stat' in reward && reward.stat === 'atk');
  assert.deepEqual(vitamin && [vitamin.id, vitamin.reasons], ['20:vitamin:atk', { a: '+64 EVs de Ataque', b: 'Ya tiene 510 EVs' }]);
});

test('choosing another stat for a vitamin, a Wing or a Bottle Cap judges again who it serves and how', () => {
  const party = [{ ...member('a', 'Machop', 1, 'Machamp'), evs: { ...NO_EVS, atk: 252 } }, { ...member('b', 'Pikachu', 1), evs: FULL_EVS }];
  const vitamin = statChoices('vitamin', party);
  assert.deepEqual([vitamin.atk.fits, vitamin.atk.reasons], [[], { a: 'Ataque ya tiene 252 EVs', b: 'Ya tiene 510 EVs' }]);
  assert.deepEqual([vitamin.spd.fits, vitamin.spd.reasons.a], [['a'], '+64 EVs de Velocidad']);
  assert.deepEqual(Object.keys(vitamin.spd.statsAfter), ['a']);
  assert.ok(vitamin.spd.statsAfter.a.spd >= 5);
  assert.deepEqual(statChoices('feather', party).def.reasons, { a: 'Defensa: +24 EVs', b: 'Defensa ya no tiene espacio para EVs' });
  const caps = statChoices('bottleCap', party);
  assert.deepEqual([caps.atk.fits, caps.hp.fits, caps.hp.reasons.a], [['a', 'b'], [], 'Su IV de PS ya es 31']);
});

test('a Wing needs two Pokémon with room for its EVs', () => {
  const party = [member('a', 'Charmander', 12, 'Charizard'), { ...member('b', 'Pikachu', 12), evs: FULL_EVS }, member('c', 'Eevee', 12)];
  const wing = offers(party, 'feather', 'common').find((reward) => 'stat' in reward && reward.stat === 'satk');
  assert.deepEqual(wing && [wing.id, wing.fits, wing.reasons], ['20:feather:satk', ['a', 'c'], { a: 'At. Esp.: +24 EVs', b: 'At. Esp. ya no tiene espacio para EVs', c: 'At. Esp. 19 → 20' }]);
  assert.equal(offers(party.slice(0, 2), 'feather', 'common').length, 0);
});

test('a Mint fits everyone, a Shiny Charm who is not shiny yet, and an Egg the whole party', () => {
  const party = [member('a', 'Pikachu', 10), { ...member('b', 'Eevee', 10), shiny: true }];
  assert.deepEqual(offer(party, 'mint', 'rare').reasons, { a: 'Cambia su naturaleza', b: 'Cambia su naturaleza' });
  assert.deepEqual(offer(party, 'mint', 'rare').fits, ['a', 'b']);
  const charm = offer(party, 'shinyCharm', 'rare');
  assert.deepEqual([charm.fits, charm.reasons], [['a'], { a: 'Se vuelve shiny', b: 'Ya es shiny' }]);
  assert.deepEqual(offer(party, 'egg', 'epic').fits, ['a', 'b']);
  assert.deepEqual(offer(party, 'goldenEgg', 'epic').fits, ['a', 'b']);
});

test('an Ability Capsule counts the regular abilities it unlocks', () => {
  const party = [member('a', 'Eevee', 20, 'Vaporeon'), { ...member('b', 'Pikachu', 20), abilities: ['static'] }];
  const capsule = offer(party, 'capsule', 'rare');
  assert.deepEqual([capsule.fits, capsule.reasons], [['a'], { a: 'Desbloquea 2 habilidades', b: 'Ya tiene sus habilidades' }]);
  assert.deepEqual(offer(party, 'patch', 'epic').reasons, { a: 'Desbloquea 1 habilidad', b: 'Desbloquea 1 habilidad' });
});

test('a Linking Cord says into what and at which level it would evolve', () => {
  const cord = offer([member('a', 'Charmander', 12, 'Charizard'), member('b', 'Pikachu', 12)], 'linkingCord', 'epic');
  assert.deepEqual([cord.fits, cord.reasons], [['a'], { a: 'Evoluciona en Charmeleon ya (normalmente Nv 16)', b: 'No evoluciona por nivel pronto' }]);
});

test('a Linking Cord only works before the evolution level, and a stone from six levels before the fair one', () => {
  const charmander = (level: number) => cordEvolution({ speciesId: speciesIdByName('Charmander') as number, finalId: speciesIdByName('Charizard') as number, level });
  assert.deepEqual([charmander(15), charmander(16), charmander(20)], [speciesIdByName('Charmeleon'), null, null]);
  const kadabra = (level: number) => stoneEvolution({ speciesId: speciesIdByName('Kadabra') as number, finalId: speciesIdByName('Alakazam') as number, level });
  assert.deepEqual([kadabra(26), kadabra(27)], [null, speciesIdByName('Alakazam')]);
});

test('a held item comes from its own tier, suits who can use it, and says what it boosts or replaces', () => {
  const party = [{ ...member('a', 'Charmander', 20, 'Charizard', ['ember', 'flamethrower', 'fire-fang']), item: 'leftovers' }, member('b', 'Tauros', 20, 'Tauros', ['thunder-wave']), member('c', 'Machop', 20, 'Machamp', ['karate-chop'])];
  const items = [['commonItem', 'common'], ['rareItem', 'rare'], ['epicItem', 'epic']] as const;
  const held = (kind: RewardKind, tier: RewardTier) => offers(party, kind, tier).flatMap((reward) => ('item' in reward ? [reward] : []));
  for (const [kind, tier] of items) {
    const rewards = held(kind, tier);
    assert.ok(rewards.every((reward) => HELD_ITEMS[reward.item]?.tier === tier && reward.id === `20:${kind}:${reward.item}`), kind);
    assert.ok(new Set(rewards.map((reward) => reward.item)).size > 1, kind);
  }
  const common = held('commonItem', 'common');
  assert.ok(common.every((reward) => reward.item !== 'magnet'), 'a status move gives no type to boost');
  const charcoal = common.find((reward) => reward.item === 'charcoal');
  assert.deepEqual(charcoal && [charcoal.fits, charcoal.reasons], [['a'], { a: 'Potencia Ascuas y Lanzallamas · deja Restos', b: 'No tiene ataques de ese tipo', c: 'No tiene ataques de ese tipo' }]);
  const rare = held('rareItem', 'rare');
  const leftovers = rare.find((reward) => reward.item === 'leftovers');
  assert.deepEqual(leftovers && [leftovers.fits, leftovers.reasons], [['b', 'c'], { a: 'Ya lo lleva', b: 'Lo lleva en batalla', c: 'Lo lleva en batalla' }]);
  const eviolite = rare.find((reward) => reward.item === 'eviolite');
  assert.deepEqual(eviolite && [eviolite.fits, eviolite.reasons.b], [['a', 'c'], 'Ya no evoluciona']);
  const evolved = [member('a', 'Charizard', 40, 'Charizard', ['ember']), member('b', 'Tauros', 40)];
  assert.ok(offers(evolved, 'rareItem', 'rare').every((reward) => 'item' in reward && reward.item !== 'eviolite'));
});

test('an item nobody in the party can use is never drawn, so the item reward stays on offer', () => {
  const always = (value: number): Random => () => value;
  const rest = (tier: RewardTier, favored: RewardKind[]): RestContext => ({ floor: 20, boss: false, cap: 40, recruitable: true, minTier: tier, maxTier: tier, count: 1, favored });
  const statusOnly = restRewards([member('b', 'Tauros', 20, 'Tauros', ['thunder-wave'])], rest('common', ['commonItem']), always(0.1));
  assert.deepEqual(statusOnly.map((reward) => reward.kind), ['commonItem']);
  const evolved = restRewards([member('a', 'Charizard', 40, 'Charizard', ['ember']), member('b', 'Tauros', 40)], rest('rare', []), always(0.95));
  assert.deepEqual(evolved.map((reward) => reward.kind), ['rareItem']);
});
