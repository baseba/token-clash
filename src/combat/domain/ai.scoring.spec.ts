import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STRUGGLE_MOVE, createBattle, validActions } from './battle.js';
import { rng } from '../../shared/domain/random.js';
import { moveData } from './moves.js';
import { activeOf } from './engine/state.js';
import { AI_PROFILES, chooseAction, estimateDamage, scoreMoves } from './ai.js';

const mon = (id: string, finalID: number, moves: string[]): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 }, learned: moves, moveset: moves });
const duel = (mine: any[], theirs: any[]) => createBattle({ id: 'scoring', random: rng(1), sides: [{ trainerId: 'ai:a', name: 'A', entries: mine }, { trainerId: 'ai:b', name: 'B', entries: theirs }] });

function scoresFor(battle, level: keyof typeof AI_PROFILES): Record<string, number> {
  const me = activeOf(battle, 0);
  const scored = scoreMoves(battle, 0, me, activeOf(battle, 1), AI_PROFILES[level], () => 0);
  return Object.fromEntries(scored.map(({ action, score }) => [me.moves[action.move].key, score]));
}

test('a burned attacker expects half the damage from a physical move, unless it has Guts', () => {
  const battle = duel([mon('machamp', 68, ['cross-chop', 'focus-blast'])], [mon('snorlax', 143, ['tackle'])]);
  const machamp = activeOf(battle, 0);
  const estimate = (move: string) => estimateDamage(battle, machamp, activeOf(battle, 1), moveData(move));
  const [physical, special] = [estimate('cross-chop'), estimate('focus-blast')];
  machamp.status = { kind: 'brn', turns: 0 };
  assert.equal(estimate('cross-chop'), physical / 2);
  assert.equal(estimate('focus-blast'), special);
  machamp.ability = 'guts';
  assert.equal(estimate('cross-chop'), physical);
});

test('from medium up, the AI heals only when hurt, and wants it more the less health it has', () => {
  const battle = duel([mon('snorlax', 143, ['recover', 'tackle'])], [mon('machamp', 68, ['tackle'])]);
  const snorlax = activeOf(battle, 0);
  snorlax.stats.hp = 400;
  const recoverAt = (share: number) => {
    snorlax.hp = snorlax.stats.hp * share;
    return scoresFor(battle, 'mid').recover;
  };
  assert.ok(recoverAt(1) < 50);
  assert.ok(recoverAt(0.4) > recoverAt(0.5));
  assert.ok(recoverAt(0.5) > recoverAt(0.7) + 20);
  assert.equal(recoverAt(0.6), recoverAt(0.5));
  assert.equal(recoverAt(0.8), recoverAt(0.7));
});

test('from medium up, the AI only puts up Aurora Veil in hail or snow', () => {
  const battle = duel([mon('articuno', 144, ['aurora-veil', 'tackle'])], [mon('machamp', 68, ['tackle'])]);
  const veil = (weather: string | null) => {
    battle.field.weather = weather as any;
    return scoresFor(battle, 'mid')['aurora-veil'];
  };
  assert.ok(veil('hail') > 90);
  assert.equal(veil('snow'), veil('hail'));
  assert.ok(veil('rain') < veil('hail') - 50);
  assert.equal(veil(null), veil('rain'));
});

test('from medium up, the AI stops raising stats already at the top, but not a move that still raises another', () => {
  const battle = duel([mon('gyarados', 130, ['swords-dance', 'dragon-dance', 'shell-smash', 'tackle'])], [mon('snorlax', 143, ['tackle'])]);
  const gyarados = activeOf(battle, 0);
  const fresh = scoresFor(battle, 'mid');
  gyarados.boosts.atk = 6;
  const attackMaxed = scoresFor(battle, 'mid');
  assert.ok(attackMaxed['swords-dance'] < fresh['swords-dance'] - 50);
  assert.equal(attackMaxed['dragon-dance'], fresh['dragon-dance']);
  assert.equal(attackMaxed['shell-smash'], fresh['shell-smash']);
  gyarados.boosts.satk = 6;
  gyarados.boosts.spd = 6;
  const allMaxed = scoresFor(battle, 'mid');
  assert.ok(allMaxed['dragon-dance'] < fresh['dragon-dance'] - 50);
  assert.ok(allMaxed['shell-smash'] < fresh['shell-smash'] - 50, 'the stats Shell Smash lowers do not count');
});

test('from medium up, the AI does not lower a stat already at the bottom', () => {
  const battle = duel([mon('snorlax', 143, ['growl', 'tackle'])], [mon('machamp', 68, ['tackle'])]);
  const fresh = scoresFor(battle, 'mid').growl;
  assert.ok(fresh > 90);
  activeOf(battle, 1).boosts.atk = -6;
  assert.ok(scoresFor(battle, 'mid').growl < fresh - 50);
});

test('from medium up, the AI does not seed, confuse or infatuate a foe that already has it or is immune', () => {
  const battle = duel([mon('venusaur', 3, ['leech-seed', 'confuse-ray', 'attract', 'protect'])], [mon('machamp', 68, ['tackle'])]);
  const machamp = activeOf(battle, 1);
  const fresh = scoresFor(battle, 'mid');
  const wasted = (scores: Record<string, number>, move: string) => scores[move] < fresh[move] - 50;
  machamp.volatiles.leechSeed = true as any;
  const seeded = scoresFor(battle, 'mid');
  assert.deepEqual(['leech-seed', 'confuse-ray', 'attract', 'protect'].map((move) => wasted(seeded, move)), [true, false, false, false]);
  delete machamp.volatiles.leechSeed;
  machamp.volatiles.confusion = 3 as any;
  const confused = scoresFor(battle, 'mid');
  assert.deepEqual(['leech-seed', 'confuse-ray', 'attract', 'protect'].map((move) => wasted(confused, move)), [false, true, false, false]);
  delete machamp.volatiles.confusion;
  machamp.volatiles.attract = activeOf(battle, 0) as any;
  const infatuated = scoresFor(battle, 'mid');
  assert.deepEqual(['leech-seed', 'confuse-ray', 'attract', 'protect'].map((move) => wasted(infatuated, move)), [false, false, true, false]);
  const grass = scoresFor(duel([mon('venusaur', 3, ['leech-seed', 'confuse-ray', 'attract', 'protect'])], [mon('victreebel', 71, ['tackle'])]), 'mid');
  assert.ok(wasted(grass, 'leech-seed'));
  assert.equal(grass['confuse-ray'], fresh['confuse-ray']);
});

test('from medium up, the AI ranks Leech Seed over a stat drop, and a stat drop over confusion', () => {
  const scores = scoresFor(duel([mon('venusaur', 3, ['leech-seed', 'growl', 'confuse-ray'])], [mon('machamp', 68, ['tackle'])]), 'mid');
  assert.ok(scores['leech-seed'] > 100);
  assert.ok(scores['leech-seed'] > scores.growl);
  assert.ok(scores.growl > scores['confuse-ray']);
});

test('from medium up, the AI keeps Explosion for a knock out and does not count the Hyper Beam recharge when it knocks out', () => {
  const battle = duel([mon('golem', 76, ['explosion', 'rock-slide', 'hyper-beam'])], [mon('snorlax', 143, ['tackle'])]);
  const fresh = scoresFor(battle, 'mid');
  assert.ok(fresh.explosion < fresh['rock-slide']);
  const snorlax = activeOf(battle, 1);
  snorlax.hp = estimateDamage(battle, activeOf(battle, 0), snorlax, moveData('hyper-beam'));
  const exact = scoresFor(battle, 'mid');
  assert.equal(exact['hyper-beam'], exact['rock-slide'], 'an estimate that matches the health left is a knock out');
  assert.equal(exact.explosion, exact['rock-slide'] - 30);
});

test('from medium up, the AI only paralyzes a foe faster than its own Pokémon', () => {
  const battle = duel([mon('jolteon', 135, ['thunder-wave', 'tackle'])], [mon('snorlax', 143, ['tackle'])]);
  const [jolteon, snorlax] = [activeOf(battle, 0), activeOf(battle, 1)];
  const paralysis = (speedGap: number) => {
    snorlax.stats.spd = jolteon.stats.spd + speedGap;
    return scoresFor(battle, 'mid')['thunder-wave'];
  };
  assert.ok(paralysis(10) > 100);
  assert.ok(paralysis(0) < 100);
  assert.equal(paralysis(-10), paralysis(0));
});

test('from medium up, the AI puts up a screen only when the foe hits for more than a quarter of its health', () => {
  const battle = duel([mon('alakazam', 65, ['reflect', 'psychic'])], [mon('machamp', 68, ['cross-chop'])]);
  const alakazam = activeOf(battle, 0);
  const hit = estimateDamage(battle, activeOf(battle, 1), alakazam, moveData('cross-chop'));
  const reflect = (share: number) => {
    alakazam.hp = hit / share;
    return scoresFor(battle, 'mid').reflect;
  };
  assert.equal(reflect(0.25), reflect(0.1));
  assert.ok(reflect(0.5) > reflect(0.25));
});

test('from medium up, the AI calls rain for a Water type and sun for a Fire type, and neither for anyone else', () => {
  const weather = (species: number) => scoresFor(duel([mon('setter', species, ['sunny-day', 'rain-dance'])], [mon('machamp', 68, ['tackle'])]), 'mid');
  const [fire, water, normal] = [weather(6), weather(9), weather(143)];
  assert.ok(fire['sunny-day'] > 100);
  assert.ok(water['rain-dance'] > 100);
  assert.deepEqual([fire['rain-dance'], water['sunny-day'], normal['sunny-day'], normal['rain-dance']].map((score) => score < 100), [true, true, true, true]);
});

test('from medium up, the AI raises its own stats with at least 60% health against a foe that takes less than half', () => {
  const battle = duel([mon('gyarados', 130, ['swords-dance', 'tackle'])], [mon('machamp', 68, ['cross-chop'])]);
  const gyarados = activeOf(battle, 0);
  const hit = estimateDamage(battle, activeOf(battle, 1), gyarados, moveData('cross-chop'));
  const swordsDance = (healthShare: number, threat: number) => {
    gyarados.hp = hit / threat;
    gyarados.stats.hp = gyarados.hp / healthShare;
    return scoresFor(battle, 'mid')['swords-dance'];
  };
  assert.ok(swordsDance(0.6, 0.2) > 100);
  assert.ok(swordsDance(0.59, 0.2) < 100);
  assert.ok(swordsDance(1, 0.49) > 100);
  assert.ok(swordsDance(1, 0.5) < 100);
});

test("the AI counts on its own ability when it weighs how hard the foe hits", () => {
  const battle = duel([mon('alakazam', 65, ['reflect', 'psychic'])], [mon('dugtrio', 51, ['earthquake'])]);
  const exposed = scoresFor(battle, 'mid').reflect;
  activeOf(battle, 0).ability = 'levitate';
  assert.ok(scoresFor(battle, 'mid').reflect < exposed);
});

test("from medium up, an attack the foe's ability blocks scores like one its type blocks", () => {
  const battle = duel([mon('dugtrio', 51, ['earthquake', 'tackle'])], [mon('weezing', 110, ['tackle'])]);
  activeOf(battle, 1).ability = 'levitate';
  const levitating = scoresFor(battle, 'mid').earthquake;
  const flying = scoresFor(duel([mon('dugtrio', 51, ['earthquake', 'tackle'])], [mon('pidgeot', 18, ['tackle'])]), 'mid').earthquake;
  assert.equal(levitating, flying);
  assert.ok(levitating < 50);
});

function race(level: keyof typeof AI_PROFILES, { threat, speedGap, healthLeft }: { threat: number; speedGap: number; healthLeft: number }): Record<string, number> {
  const battle = duel([mon('raticate', 20, ['quick-attack', 'tackle'])], [mon('machamp', 68, ['cross-chop'])]);
  const [raticate, machamp] = [activeOf(battle, 0), activeOf(battle, 1)];
  raticate.volatiles.acted = true;
  raticate.hp = estimateDamage(battle, machamp, raticate, moveData('cross-chop')) / threat;
  machamp.stats.spd = raticate.stats.spd + speedGap;
  machamp.hp = estimateDamage(battle, raticate, machamp, moveData('tackle')) * healthLeft;
  return scoresFor(battle, level);
}

test('from medium up, a priority knock out is worth more against a foe that would strike first and knock out', () => {
  const priorityEdge = (situation: { threat: number; speedGap: number; healthLeft: number }) => {
    const scores = race('mid', situation);
    return scores['quick-attack'] - scores.tackle;
  };
  const doomed = { threat: 2, speedGap: 10, healthLeft: 0.5 };
  assert.equal(priorityEdge(doomed), 20);
  assert.equal(priorityEdge({ ...doomed, threat: 1 }), 20);
  assert.equal(priorityEdge({ ...doomed, speedGap: 0 }), 20);
  assert.equal(priorityEdge({ ...doomed, healthLeft: 1 }), 20);
  assert.equal(priorityEdge({ ...doomed, threat: 0.5 }), 0);
  assert.equal(priorityEdge({ ...doomed, speedGap: -10 }), 0);
  assert.equal(priorityEdge({ ...doomed, healthLeft: 3 }), 0);
});

test('the very hard AI marks down every move when it is slower and about to fall, except a priority knock out', () => {
  const penalty = (situation: { threat: number; speedGap: number; healthLeft: number }) => {
    const [veryHard, hard] = [race('veryhard', situation), race('hard', situation)];
    return { priority: veryHard['quick-attack'] - hard['quick-attack'], plain: veryHard.tackle - hard.tackle };
  };
  const doomed = { threat: 2, speedGap: 10, healthLeft: 0.5 };
  assert.deepEqual(penalty(doomed), { priority: 0, plain: -25 });
  assert.deepEqual(penalty({ ...doomed, healthLeft: 1 }), { priority: 0, plain: -25 });
  assert.deepEqual(penalty({ ...doomed, threat: 1 }), { priority: 0, plain: -25 });
  assert.deepEqual(penalty({ ...doomed, healthLeft: 3 }), { priority: -25, plain: -25 });
  assert.deepEqual(penalty({ ...doomed, speedGap: 0 }), { priority: 0, plain: 0 });
  assert.deepEqual(penalty({ ...doomed, threat: 0.5 }), { priority: 0, plain: 0 });
});

test('the very hard AI favors a move that knocks out in two hits, an exact half included', () => {
  const twoHitBonus = (healthLeft: number) => {
    const situation = { threat: 0.1, speedGap: -10, healthLeft };
    return race('veryhard', situation).tackle - race('hard', situation).tackle;
  };
  assert.equal(twoHitBonus(2), 10);
  assert.equal(twoHitBonus(1.5), 10);
  assert.equal(twoHitBonus(1), 0);
  assert.equal(twoHitBonus(2.5), 0);
});

test('against a foe immune to every attack, the hard AI does not favor the strongest one', () => {
  const battle = duel([mon('snorlax', 143, ['tackle', 'body-slam'])], [mon('gengar', 94, ['tackle'])]);
  assert.deepEqual(scoresFor(battle, 'hard'), scoresFor(battle, 'mid'));
});

test('under 30% health the hard AI marks down status moves, but not healing', () => {
  const battle = duel([mon('venusaur', 3, ['leech-seed', 'recover', 'tackle'])], [mon('snorlax', 143, ['tackle'])]);
  const venusaur = activeOf(battle, 0);
  venusaur.volatiles.acted = true;
  venusaur.stats.hp = 1000;
  const lowHealthPenalty = (share: number) => {
    venusaur.hp = venusaur.stats.hp * share;
    const [hard, mid] = [scoresFor(battle, 'hard'), scoresFor(battle, 'mid')];
    return { leechSeed: hard['leech-seed'] - mid['leech-seed'], recover: hard.recover - mid.recover };
  };
  assert.deepEqual(lowHealthPenalty(0.29), { leechSeed: -20, recover: 0 });
  assert.deepEqual(lowHealthPenalty(0.3), { leechSeed: 0, recover: 0 });
});

test('on its first turn out the hard AI likes to raise its own stats or set up its side, not to lower a foe stat', () => {
  const battle = duel([mon('gyarados', 130, ['swords-dance', 'reflect', 'tailwind', 'growl'])], [mon('snorlax', 143, ['tackle'])]);
  const setupBonus = () => {
    const [hard, mid] = [scoresFor(battle, 'hard'), scoresFor(battle, 'mid')];
    return Object.fromEntries(Object.keys(hard).map((move) => [move, hard[move] - mid[move]]));
  };
  assert.deepEqual(setupBonus(), { 'swords-dance': 15, reflect: 15, tailwind: 15, growl: 0 });
  activeOf(battle, 0).volatiles.acted = true;
  assert.deepEqual(setupBonus(), { 'swords-dance': 0, reflect: 0, tailwind: 0, growl: 0 });
});

test('a very hard AI out of PP still searches ahead, and switches out rather than Struggle into a bad matchup', () => {
  const battle = duel([mon('venusaur', 3, ['vine-whip']), mon('blastoise', 9, ['surf'])], [mon('charizard', 6, ['flamethrower'])]);
  activeOf(battle, 0).pp['vine-whip'] = 0;
  assert.deepEqual(validActions(battle, 0), [{ type: 'move', move: STRUGGLE_MOVE }, { type: 'switch', to: 1 }]);
  assert.deepEqual(chooseAction(battle, 0, 'veryhard', rng(0)), { type: 'switch', to: 1 });
});
