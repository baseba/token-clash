import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveOrigins, speciesData, speciesIdByName } from '../../catalog/domain/creatures.js';
import { rng } from '../../shared/domain/random.js';
import { moveData } from '../../combat/domain/moves.js';
import { alwaysDamages } from '../../combat/domain/random-party.js';
import { idealNature, restRewards, statShift, train, trainingAfter, TWIST_REWARDS, type RestContext, type Reward, type RewardKind, type RewardTarget, type RewardTier, type TrainingChange } from './rewards.js';

const NO_EVS = { hp: 0, atk: 0, def: 0, satk: 0, sdef: 0, spd: 0 };
const PERFECT_IVS = { hp: 31, atk: 31, def: 31, satk: 31, sdef: 31, spd: 31 };

function member(uid: string, name: string, level: number, final = name, known: string[] = []): RewardTarget {
  return { uid, speciesId: speciesIdByName(name) as number, finalId: speciesIdByName(final) as number, level, known, abilities: [], evs: { ...NO_EVS }, ivs: { ...PERFECT_IVS, atk: 10 }, nature: null, shiny: false, item: null };
}

const rest = (context: Partial<RestContext> = {}): RestContext => ({ floor: 20, boss: false, cap: 40, minTier: 'common', recruitable: true, ...context });
const offers = (party: readonly RewardTarget[], context: RestContext, seeds = 150): Reward[] => Array.from({ length: seeds }, (_, seed) => restRewards(party, context, rng(seed))).flat();
const kindsOf = (rewards: readonly Reward[]): string[] => [...new Set(rewards.map((reward) => reward.kind))].sort();
const countOf = (rewards: readonly Reward[], kind: RewardKind): number => rewards.filter((reward) => reward.kind === kind).length;

const climbers = [member('a', 'Charmander', 18, 'Charizard'), member('b', 'Abra', 15, 'Alakazam'), member('c', 'Machop', 20, 'Machamp'), member('d', 'Kadabra', 34, 'Alakazam')];

test('every reward kind comes in its own tier', () => {
  const tiers: Record<RewardTier, RewardKind[]> = {
    common: ['candy', 'commonItem', 'expCandy', 'expShare', 'feather', 'gem', 'idealMint', 'mushroom', 'vitamin', 'weights'],
    rare: ['bottleCap', 'capsule', 'eggMove', 'machoBrace', 'memory', 'mint', 'quickClaw', 'rareItem', 'shinyCharm', 'supportTm', 'tm', 'tutor', 'vitaminBag'],
    epic: ['candyJar', 'egg', 'epicItem', 'goldCap', 'goldenEgg', 'linkingCord', 'patch', 'powerTm', 'stone', 'teraShard'],
  };
  for (const [tier, kinds] of Object.entries(tiers) as [RewardTier, RewardKind[]][]) {
    const rewards = offers(climbers, rest({ minTier: tier, maxTier: tier, count: 1 }), 200);
    assert.deepEqual(kindsOf(rewards), kinds, tier);
    assert.ok(rewards.every((reward) => reward.tier === tier), tier);
  }
});

test('a rumour offers each of its favoured kinds more often than the rest of its tier', () => {
  const rumours = [
    ['caps', [['bottleCap', 'rare'], ['goldCap', 'epic'], ['weights', 'common']]],
    ['items', [['commonItem', 'common'], ['rareItem', 'rare'], ['epicItem', 'epic'], ['quickClaw', 'rare']]],
    ['meteor', [['stone', 'epic'], ['linkingCord', 'epic'], ['candyJar', 'epic']]],
    ['breeding', [['egg', 'epic'], ['goldenEgg', 'epic'], ['eggMove', 'rare']]],
    ['training', [['vitamin', 'common'], ['feather', 'common'], ['idealMint', 'common'], ['mint', 'rare'], ['machoBrace', 'rare'], ['vitaminBag', 'rare']]],
  ] as const;
  for (const [twist, kinds] of rumours)
    for (const [kind, tier] of kinds) {
      const calm = offers(climbers, rest({ minTier: tier, maxTier: tier, count: 1 }));
      const rumoured = offers(climbers, rest({ minTier: tier, maxTier: tier, count: 1, ...TWIST_REWARDS[twist] }));
      assert.ok(countOf(rumoured, kind) > 2 * countOf(calm, kind), `${twist} ${kind}`);
    }
});

test('common rewards grow scarcer as the climb goes up', () => {
  const party = [member('a', 'Charmander', 30, 'Charizard'), member('b', 'Squirtle', 30, 'Blastoise'), member('c', 'Machop', 30, 'Machamp')];
  const commonShare = (floor: number) => {
    const rewards = offers(party, rest({ floor, cap: 50 }), 200);
    return rewards.filter((reward) => reward.tier === 'common').length / rewards.length;
  };
  assert.ok(commonShare(40) < commonShare(3));
});

const trainee: RewardTarget = { ...member('a', 'Machop', 50), ivs: { hp: 0, atk: 31, def: 20, satk: 31, sdef: 31, spd: 10 } };

test('a vitamin says which battle stat it raises and by how much', () => {
  const shifts = (['hp', 'atk', 'def', 'satk', 'sdef', 'spd'] as const).map((stat) => statShift(trainee, train({ kind: 'vitamin', stat }, trainee)));
  assert.deepEqual(shifts, ['PS 130 → 138', 'Ataque 100 → 108', 'Defensa 65 → 73', 'At. Esp. 55 → 63', 'Def. Esp. 55 → 63', 'Velocidad 45 → 53']);
});

test('a stat reward shows the two biggest changes first and counts the rest', () => {
  assert.equal(statShift(trainee, train({ kind: 'goldCap' }, trainee)), 'PS 130 → 145 · Velocidad 45 → 55 y 1 más');
  assert.equal(statShift(trainee, train({ kind: 'machoBrace' }, trainee)), 'PS 130 → 134 · Ataque 100 → 104 y 4 más');
  assert.equal(statShift({ ...trainee, nature: 'hardy' }, { ivs: trainee.ivs, evs: trainee.evs, nature: 'adamant' }), 'Ataque 100 → 110 · At. Esp. 55 → 49');
});

test('a Bottle Cap maxes only its own IV, and Weights add 8 to every IV up to 31', () => {
  assert.deepEqual(train({ kind: 'bottleCap', stat: 'def' }, trainee).ivs, { hp: 0, atk: 31, def: 31, satk: 31, sdef: 31, spd: 10 });
  assert.deepEqual(train({ kind: 'weights' }, { ...trainee, ivs: { ...trainee.ivs, atk: 10 } }).ivs, { hp: 8, atk: 18, def: 28, satk: 31, sdef: 31, spd: 18 });
});

test('an ideal Mint gives the nature chosen for that Pokémon and leaves the others as they are', () => {
  const mint = { kind: 'idealMint', natures: { a: 'adamant' } } as const;
  assert.equal(train(mint, { ...trainee, nature: 'timid' }).nature, 'adamant');
  assert.equal(train(mint, { ...trainee, uid: 'b', nature: 'timid' }).nature, 'timid');
});

test('every stat reward previews the training it gives, and a level or move reward none', () => {
  const changes: TrainingChange[] = [
    { kind: 'vitamin', stat: 'atk' },
    { kind: 'feather', stat: 'def' },
    { kind: 'bottleCap', stat: 'hp' },
    { kind: 'machoBrace' },
    { kind: 'vitaminBag' },
    { kind: 'weights' },
    { kind: 'goldCap' },
    { kind: 'idealMint', natures: { a: 'adamant' } },
  ];
  for (const change of changes) assert.deepEqual(trainingAfter(change, trainee), train(change, trainee), change.kind);
  assert.equal(trainingAfter({ kind: 'candy', levels: 2 }, trainee), null);
  assert.equal(trainingAfter({ kind: 'tm', move: 'thunderbolt' }, trainee), null);
});

test('a tie between both attacks counts as physical, and 80 Speed as fast', () => {
  assert.equal(idealNature(speciesIdByName('Growlithe') as number), 'adamant');
  assert.equal(idealNature(speciesIdByName('Skiploom') as number), 'jolly');
  assert.deepEqual(train({ kind: 'vitaminBag' }, member('a', 'Growlithe', 10)).evs, { ...NO_EVS, atk: 64, spd: 64 });
});

const learners = [member('a', 'Charmander', 30, 'Charizard'), member('b', 'Squirtle', 30, 'Blastoise'), member('c', 'Pikachu', 30), member('d', 'Machop', 20, 'Machamp'), member('e', 'Abra', 15, 'Alakazam')];
const MOVE_TIERS = { tm: 'rare', tutor: 'rare', eggMove: 'rare', supportTm: 'rare', memory: 'rare', quickClaw: 'rare', gem: 'common', mushroom: 'common', powerTm: 'epic', teraShard: 'epic' } as const;
type MoveKind = keyof typeof MOVE_TIERS;
function taught(kind: MoveKind, party: readonly RewardTarget[] = learners): (Reward & { move: string })[] {
  const tier = MOVE_TIERS[kind];
  return offers(party, rest({ floor: 30, minTier: tier, maxTier: tier, count: 1, favored: [kind] })).flatMap((reward) => (reward.kind === kind && 'move' in reward ? [reward] : []));
}

const powerOf = (move: string): number => moveData(move)?.power ?? 0;
const originOf = (reward: Reward & { move: string }, party: readonly RewardTarget[] = learners): string[] =>
  reward.fits.map((uid) => moveOrigins({ finalID: party.find((mon) => mon.uid === uid)?.speciesId ?? 0 }).get(reward.move)?.origin ?? 'none');
const comesFrom = (kind: MoveKind, origins: readonly string[]): boolean => taught(kind).every((reward) => originOf(reward).some((origin) => origins.includes(origin)));

test('each move reward draws a move from its own channel, and fits everyone who can learn it through any other', () => {
  assert.ok(comesFrom('tm', ['machine']) && comesFrom('powerTm', ['machine']));
  assert.ok(comesFrom('tutor', ['tutor']) && comesFrom('eggMove', ['egg']));
  assert.ok(comesFrom('supportTm', ['machine', 'tutor']));
  for (const kind of Object.keys(MOVE_TIERS) as MoveKind[])
    for (const reward of taught(kind)) assert.deepEqual(reward.fits, learners.filter((mon) => moveOrigins({ finalID: mon.speciesId }).has(reward.move)).map((mon) => mon.uid), reward.id);
});

test('a support machine can also come from a tutor', () => {
  const geodude = [member('a', 'Geodude', 20, 'Golem')];
  assert.ok(taught('supportTm', geodude).some((reward) => reward.move === 'iron-defense' && originOf(reward, geodude).includes('tutor')));
});

test('no move reward teaches a move the battle does not support', () => {
  const kinds = Object.keys(MOVE_TIERS) as MoveKind[];
  for (const kind of kinds) assert.ok(taught(kind).every((reward) => moveData(reward.move)?.supported), kind);
});

const supports = (move: string): boolean => {
  const data = moveData(move);
  const raisesOwnStats = data?.target === 'self' && Object.values(data.boosts ?? {}).some((stages) => stages > 0);
  return raisesOwnStats || !!(data?.status || data?.screen || data?.heal);
};

test('a support machine raises the user\'s stats, inflicts a status or sets a screen, and never teaches a move that does none of it', () => {
  const moves = taught('supportTm').map((reward) => reward.move);
  assert.ok(moves.every(supports), moves.join(' '));
  assert.ok(moves.includes('swords-dance'));
  assert.ok(moves.includes('thunder-wave'));
  assert.ok(moves.includes('reflect'));
  const machines = taught('tm').map((reward) => reward.move);
  assert.ok(machines.some((move) => !alwaysDamages(move)) && machines.some((move) => alwaysDamages(move)), 'a plain machine teaches both');
});

test('a Mushroom can teach Shell Smash, which raises some stats and lowers others', () => {
  const shellder = [member('a', 'Shellder', 50, 'Cloyster')];
  assert.ok(taught('mushroom', shellder).some((reward) => reward.move === 'shell-smash'));
});

test('a Mushroom never teaches a move the Pokémon already knows', () => {
  const known = ['withdraw', 'water-gun', 'bite', 'rapid-spin'];
  const squirtle = [member('a', 'Squirtle', 20, 'Blastoise', known)];
  const moves = taught('mushroom', squirtle).map((reward) => reward.move);
  assert.ok(moves.length);
  assert.ok(moves.every((move) => !known.includes(move)), moves.join(' '));
});

test('an attack worth teaching hits with at least 60 power, while a Gem or a Quick Claw may teach a weaker one', () => {
  for (const kind of ['tm', 'tutor', 'eggMove', 'memory'] as const) {
    const attacks = taught(kind).map((reward) => reward.move).filter((move) => alwaysDamages(move));
    assert.ok(attacks.every((move) => powerOf(move) >= 60), `${kind} ${attacks.join(' ')}`);
  }
  assert.ok(taught('tm').some((reward) => powerOf(reward.move) === 60));
  assert.ok(taught('memory').some((reward) => powerOf(reward.move) === 60));
  const gems = taught('gem').map((reward) => powerOf(reward.move));
  assert.ok(gems.some((power) => power < 60) && gems.includes(75), gems.join(' '));
  assert.ok(gems.every((power) => power > 0 && power <= 75), gems.join(' '));
  assert.ok(taught('quickClaw').some((reward) => powerOf(reward.move) < 60));
});

test('each move family keeps to its kind of attack', () => {
  const typesOf = (uid: string) => speciesData(learners.find((mon) => mon.uid === uid)?.speciesId ?? 0)?.types ?? [];
  const memories = taught('memory');
  assert.ok(memories.every((reward) => alwaysDamages(reward.move) && reward.fits.some((uid) => !typesOf(uid).includes(moveData(reward.move)?.type ?? ''))));
  assert.ok(memories.some((reward) => powerOf(reward.move) > 75));
  assert.ok(taught('gem').some((reward) => !moveData(reward.move)?.priority));
  assert.ok(taught('quickClaw').every((reward) => (moveData(reward.move)?.priority ?? 0) > 0));
  const shards = taught('teraShard');
  assert.ok(shards.every((reward) => powerOf(reward.move) >= 80 && reward.fits.some((uid) => typesOf(uid).includes(moveData(reward.move)?.type ?? ''))));
  assert.ok(shards.some((reward) => powerOf(reward.move) === 80));
  assert.ok(taught('powerTm').some((reward) => powerOf(reward.move) === 90));
  assert.ok(taught('tutor').length && taught('eggMove').length);
});
