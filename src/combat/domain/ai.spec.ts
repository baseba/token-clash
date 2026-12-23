import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, submit, validActions, needsAction } from './battle.js';
import { dexNumber, PERFECT_IVS, speciesData } from '../../catalog/domain/creatures.js';
import { DEX_LIMIT } from '../../catalog/domain/pokedex.js';
import { rng } from '../../shared/domain/random.js';
import { buildFighter } from './fighter.js';
import { moveData } from './moves.js';
import { activeOf } from './engine/state.js';
import { AI_LEVELS, AI_PROFILES, aiFrame, scoreMoves, aiPool, aiTeamPool, buildAiTeam, buildAiRandomParty, aiPicks, aiRerollCandidates, aiRerollIndex, beliefOf, chooseAction, chooseOrder, estimateDamage, playToTheEnd } from './ai.js';
import { SHOP_ITEMS } from '../../catalog/domain/shop.js';

const DRAGONITE = 149;

const fullyEvolved = (id) => {
  const d = speciesData(id);
  return d.chainLen == null || d.stage == null || d.stage >= d.chainLen - 1;
};

test('every difficulty builds six distinct Pokémon from generations 1 to 9 with moves that work', () => {
  for (const difficulty of AI_LEVELS) {
    for (let seed = 0; seed < 5; seed++) {
      const team = buildAiTeam({ difficulty, random: rng(`${difficulty}:${seed}`) });
      assert.equal(team.length, 6, difficulty);
      assert.equal(new Set(team.map((e) => dexNumber(e.finalID))).size, 6, difficulty);
      for (const e of team) {
        assert.ok(e.finalID >= 1 && dexNumber(e.finalID) <= DEX_LIMIT, `${difficulty}: #${e.finalID}`);
        const f = buildFighter(e);
        assert.ok(f.moves.length >= 1 && f.moves.every((m) => m.supported), `${difficulty}: ${f.name}`);
        assert.ok(fullyEvolved(e.finalID), `${difficulty}: ${f.name} no está evolucionado`);
      }
    }
  }
});

test('the AI team rolls the same dice as the random mode', () => {
  for (const difficulty of AI_LEVELS) {
    const team = buildAiTeam({ difficulty, random: rng(`d:${difficulty}`) });
    for (const e of team) {
      assert.deepEqual(e.ivs, { hp: 31, atk: 31, def: 31, satk: 31, sdef: 31, spd: 31 }, difficulty);
      assert.equal(e.nature, undefined, difficulty);
    }
  }
});

test('every AI draws its team from all the fully evolved Pokémon, whatever their base stat total', () => {
  const bst = (id) => speciesData(id).stats.reduce((a, x) => a + x, 0);
  const pool = aiTeamPool();
  assert.ok(pool.every(fullyEvolved));
  assert.ok(pool.length > aiPool().length / 3);
  assert.ok(pool.some((id) => bst(id) < 400) && pool.some((id) => bst(id) >= 600));
  for (const difficulty of AI_LEVELS) {
    const drawn = new Set([0, 1, 2, 3, 4, 5, 6, 7].flatMap((seed) => buildAiTeam({ difficulty, random: rng(`any:${difficulty}:${seed}`) }).map((entry) => entry.finalID)));
    assert.ok([...drawn].every((id) => pool.includes(id)), difficulty);
    assert.ok([...drawn].some((id) => bst(id) < 450), difficulty);
  }
});

test('each Pokémon of an AI team is drawn by rarity: a legendary is the least likely, and nothing stops two from coming', () => {
  const teams = Array.from({ length: 1500 }, (_, seed) => buildAiRandomParty({ random: rng(`rarity:${seed}`) }).map((entry) => entry.rarity));
  const share = (rarity) => teams.flat().filter((drawn) => drawn === rarity).length / teams.flat().length;
  for (const [rarity, expected] of [['common', 0.2], ['uncommon', 0.4], ['rare', 0.35], ['legendary', 0.05]] as const)
    assert.ok(Math.abs(share(rarity) - expected) < 0.02, `${rarity}: ${share(rarity)}`);
  assert.ok(teams.some((team) => team.filter((rarity) => rarity === 'legendary').length >= 2));
});

test('a Pokémon of 600 that is no legendary, like Dragonite, counts as rare for the AI', () => {
  const others = aiTeamPool().filter((id) => id !== DRAGONITE).map((finalID) => ({ finalID }));
  assert.deepEqual(aiRerollCandidates(others as any).map((entry) => [entry.finalID, entry.rarity]), [[DRAGONITE, 'rare']]);
});

test('the AI builds its team and picks its three without looking at yours', () => {
  const water = [7, 8, 9, 54, 55, 60].map((finalID) => ({ finalID }));
  const fire = [4, 5, 6, 37, 38, 58].map((finalID) => ({ finalID }));
  for (const difficulty of AI_LEVELS) {
    const a = buildAiTeam({ difficulty, foes: water, random: rng(`t:${difficulty}`) } as any);
    const b = buildAiTeam({ difficulty, foes: fire, random: rng(`t:${difficulty}`) } as any);
    assert.deepEqual(a, b, difficulty);
    assert.deepEqual(aiPicks({ difficulty, own: a, foes: water, random: rng(9) } as any), aiPicks({ difficulty, own: a, foes: fire, random: rng(9) } as any), difficulty);
  }
});

test('the hard AIs do not always bring the same team', () => {
  const pool = new Set(aiTeamPool());
  const teams = [0, 1, 2, 3].map((seed) => buildAiTeam({ difficulty: 'veryhard', random: rng(`v:${seed}`) }).map((e) => e.finalID).sort().join());
  assert.ok(new Set(teams).size > 1);
  for (const t of teams) for (const id of t.split(',')) assert.ok(pool.has(Number(id)));
});

test('the random party of the AI comes from fully evolved Pokémon of generations 1 to 9 too', () => {
  const party = buildAiRandomParty({ random: rng(3) });
  assert.equal(party.length, 6);
  assert.ok(party.every((e) => dexNumber(e.finalID) <= DEX_LIMIT && e.level === 100 && fullyEvolved(e.finalID)));
});

test('the AI draws from every generation, up to the ninth', () => {
  const pool = aiPool();
  assert.equal(DEX_LIMIT, 1025);
  for (const id of [658, 724, 887, 959]) assert.ok(pool.includes(id), `#${id}`);
});

test('the AI always takes three distinct Pokémon to the battle', () => {
  const own = buildAiTeam({ difficulty: 'hard', random: rng(5) });
  const foes = buildAiTeam({ difficulty: 'easy', random: rng(6) });
  for (const difficulty of AI_LEVELS) {
    const picks = aiPicks({ difficulty, own, foes, random: rng(7) } as any);
    assert.equal(picks.length, 3);
    assert.equal(new Set(picks).size, 3);
    assert.ok(picks.every((i) => i >= 0 && i < own.length));
  }
});

const mon = (id, finalID, moves, extra: any = {}): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 }, learned: moves, moveset: moves, ...extra });
const duel = (a, b, seed = 1) => createBattle({ id: 'x', random: rng(seed), sides: [{ trainerId: 'ai:a', name: 'A', entries: a }, { trainerId: 'ai:b', name: 'B', entries: b }] });
const moveKey = (b, s, action) => b.sides[s].team[b.sides[s].slots[0].fighter].moves[action.move]?.key;

test('from medium up, the AI never wastes a turn on a move the rival is immune to', () => {
  const pika = mon('p', 25, ['thunderbolt', 'quick-attack']);
  const sandslash = mon('s', 28, ['scratch'], { abilityChoice: 'sand-veil' });
  for (const difficulty of ['mid', 'hard', 'veryhard'] as const) {
    for (let seed = 0; seed < 20; seed++) {
      const b = duel([pika], [sandslash], seed);
      assert.equal(moveKey(b, 0, chooseAction(b, 0, difficulty, rng(seed))), 'quick-attack', difficulty);
    }
  }
});

test('the hard AIs go for the knock out', () => {
  const machamp = mon('m', 68, ['cross-chop', 'bulk-up', 'leer']);
  const snorlax = mon('s', 143, ['body-slam']);
  const b = duel([machamp], [snorlax]);
  b.sides[1].team[0].hp = 20;
  assert.equal(moveKey(b, 0, chooseAction(b, 0, 'veryhard', rng(1))), 'cross-chop');
});

test('the very hard AI switches out of a fight it cannot win', () => {
  const venusaur = mon('v', 3, ['vine-whip']);
  const blastoise = mon('b', 9, ['surf']);
  const charizard = mon('c', 6, ['flamethrower'], { level: 70 });
  const b = duel([venusaur, blastoise], [charizard]);
  const action = chooseAction(b, 0, 'veryhard', rng(1));
  assert.deepEqual(action, { type: 'switch', to: 1 });
});

test('a Pokémon that just came in mid-battle fights at least one turn before the AI calls it back', () => {
  const venusaur = mon('v', 3, ['vine-whip']);
  const blastoise = mon('b', 9, ['surf']);
  const charizard = mon('c', 6, ['flamethrower'], { level: 70 });
  for (const difficulty of ['hard', 'veryhard'] as const) {
    for (let seed = 0; seed < 10; seed++) {
      const b = duel([venusaur, blastoise], [charizard]);
      b.turn = 4;
      b.sides[0].team[0].activeTurns = 0;
      assert.equal(chooseAction(b, 0, difficulty, rng(seed))?.type, 'move', `${difficulty} ${seed}`);
    }
  }
  const settled = duel([venusaur, blastoise], [charizard]);
  settled.turn = 4;
  settled.sides[0].team[0].activeTurns = 2;
  assert.deepEqual(chooseAction(settled, 0, 'veryhard', rng(1)), { type: 'switch', to: 1 });
});

function aiVsAi(levelA, levelB, seed) {
  const random = rng(`fight:${seed}`);
  const a = buildAiTeam({ difficulty: levelA, random }).slice(0, 3);
  const bTeam = buildAiTeam({ difficulty: levelB, random }).slice(0, 3);
  const b = createBattle({ id: `f${seed}`, random, sides: [{ trainerId: `ai:${levelA}`, name: 'A', entries: a }, { trainerId: `ai:${levelB}`, name: 'B', entries: bTeam }] });
  const levels = [levelA, levelB];
  for (let guard = 0; guard < 500 && b.status === 'active'; guard++) {
    for (const s of [0, 1]) {
      if (!needsAction(b, s)) continue;
      const action = chooseAction(b, s, levels[s], random);
      assert.ok(validActions(b, s).some((v) => JSON.stringify(v) === JSON.stringify(action)), `${levels[s]}: ${JSON.stringify(action)}`);
      submit(b, s, action);
    }
  }
  assert.equal(b.status, 'finished');
  return b.winner;
}

test('battles between AIs always end, with legal actions only', () => {
  for (const x of AI_LEVELS) for (const y of AI_LEVELS) aiVsAi(x, y, `${x}-${y}`);
});

test('a battle between AIs plays out to the end at once, with each side deciding at its own level', () => {
  for (const [levelA, levelB] of [['easy', 'skynet'], ['veryhard', 'mid']] as const) {
    for (const slots of [1, 2] as const) {
      const random = rng(`play-out-${levelA}-${levelB}-${slots}`);
      const sides = [levelA, levelB].map((level, side) => ({ trainerId: `ai:${level}`, name: `${side}`, entries: buildAiTeam({ difficulty: level, random }).slice(0, slots === 2 ? 4 : 3) }));
      const battle = createBattle({ id: `play-out-${slots}`, random, slots, sides });
      const asked = new Set<number>();
      playToTheEnd(battle, (seat) => {
        asked.add(seat);
        return [levelA, levelB][seat];
      }, random);
      assert.equal(battle.status, 'finished', `${levelA} vs ${levelB}, ${slots} slots`);
      assert.deepEqual([...asked].sort(), [0, 1]);
    }
  }
});

test('the very hard AI beats the easy one most of the time', () => {
  let wins = 0;
  const games = 20;
  for (let i = 0; i < games; i++) if (aiVsAi('veryhard', 'easy', i) === 0) wins++;
  assert.ok(wins >= games * 0.7, `${wins}/${games}`);
});

test("the AI decides on what it has seen, never on the rival's hidden moves, bench or choice", () => {
  const gengar = mon('g', 94, ['shadow-ball', 'sludge-bomb', 'hypnosis', 'thunderbolt']);
  const rivals = [
    [mon('a', 143, ['body-slam']), mon('b', 65, ['psychic'])],
    [mon('a', 143, ['earthquake', 'crunch', 'rest']), mon('b', 6, ['flamethrower'])],
  ];
  for (const difficulty of ['easy', 'mid', 'hard', 'veryhard'] as const) {
    for (let seed = 0; seed < 5; seed++) {
      const picks = rivals.map((rival) => {
        const b = duel([gengar], rival, seed);
        return JSON.stringify(chooseAction(b, 0, difficulty, rng(seed)));
      });
      assert.equal(picks[0], picks[1], `${difficulty}:${seed}`);
      const b = duel([gengar], rivals[1], seed);
      const before = JSON.stringify(chooseAction(b, 0, difficulty, rng(seed)));
      submit(b, 1, validActions(b, 1)[0]);
      assert.equal(JSON.stringify(chooseAction(b, 0, difficulty, rng(seed))), before, `${difficulty}:${seed} con elección pendiente`);
    }
  }
});

test('a move the rival has used is known, and the AI plays around it', () => {
  const b = duel([mon('p', 25, ['thunderbolt', 'quick-attack'])], [mon('g', 130, ['bite', 'surf'])]);
  const gyarados = b.sides[1].team[0];
  gyarados.revealedMoves.add('surf');
  assert.ok(gyarados.moves.some((m) => m.key === 'surf'));
  assert.equal(moveKey(b, 0, chooseAction(b, 0, 'veryhard', rng(1))), 'thunderbolt');
});

test('each AI level wears its own frame, which the shop never sells', () => {
  const frames = AI_LEVELS.map(aiFrame);
  assert.equal(new Set(frames).size, AI_LEVELS.length);
  assert.ok(frames.every((frame) => !SHOP_ITEMS.some((item) => item.kind === 'frame' && item.key === frame)));
});

test('each harder AI keeps the modules of the easier one and adds its own, like the trainer flags of the games', () => {
  const order = ['easy', 'mid', 'hard', 'veryhard'] as const;
  for (let i = 1; i < order.length; i++) {
    const [easier, harder] = [AI_PROFILES[order[i - 1]], AI_PROFILES[order[i]]];
    assert.ok(easier.modules.every((module) => harder.modules.includes(module)), order[i]);
    assert.ok(harder.modules.length > easier.modules.length, order[i]);
    assert.ok(harder.noise <= easier.noise && harder.switchFailure <= easier.switchFailure, order[i]);
  }
  assert.deepEqual([...AI_PROFILES.mid.modules], ['checkBadMove', 'tryToFaint', 'checkViability']);
});

test('a move that cannot do anything scores under the base, a knock out over it', () => {
  const jolteon = mon('j', 135, ['thunder-wave', 'thunderbolt']);
  const b = duel([jolteon], [mon('t', 121, ['surf'])]);
  b.sides[1].team[0].status = { kind: 'par', turns: 0 };
  b.sides[1].team[0].hp = 10;
  const scores = Object.fromEntries(scoreMoves(b, 0, activeOf(b, 0), activeOf(b, 1), AI_PROFILES.mid, () => 0).map((x) => [moveKey(b, 0, x.action), x.score]));
  assert.ok(scores['thunder-wave'] < 100);
  assert.ok(scores.thunderbolt > 100 + 30);
});

const UNKNOWN_SPECIES = 2000;
const rosterEntry = (finalID: number, learned: string[] = []): any => ({ id: `entry-${finalID}`, finalID, baseID: finalID, rarity: 'rare', shiny: false, level: 100, ivs: PERFECT_IVS, learned });

test('a hard AI rerolls and leaves out the Pokémon it knows nothing about, as the weakest', () => {
  const own = [rosterEntry(6), rosterEntry(UNKNOWN_SPECIES), rosterEntry(25)];
  assert.equal(aiRerollIndex({ difficulty: 'hard', own, random: () => 0 }), 1);
  assert.deepEqual(aiPicks({ difficulty: 'hard', own, random: () => 0, count: 2 }), [0, 2]);
});

test('the AI believes a transformed rival has the stats it copied', () => {
  const battle = duel([mon('ditto', 132, ['transform'])], [mon('snorlax', 143, ['tackle'])]);
  const ditto = battle.sides[0].team[0];
  ditto.seen = true;
  ditto.volatiles.transformed = { types: ['normal'], stats: { ...ditto.stats }, moves: ditto.moves, sprite: ditto.sprite, floats: false, pp: { ...ditto.pp } };
  ditto.stats = { ...ditto.stats, atk: 321 };
  assert.deepEqual(beliefOf(battle, 1).sides[0].team[0].stats, ditto.stats);
});

test('a damage estimate counts on the abilities of the target unless told otherwise', () => {
  const battle = duel([mon('rhydon', 112, ['earthquake'])], [mon('weezing', 110, ['tackle'])]);
  const rhydon = activeOf(battle, 0);
  const weezing = activeOf(battle, 1);
  weezing.ability = 'levitate';
  const earthquake = moveData('earthquake');
  assert.equal(estimateDamage(battle, rhydon, weezing, earthquake), 0);
  assert.ok(estimateDamage(battle, rhydon, weezing, earthquake, false) > 0);
});

test('from medium up, the AI does not set a terrain that is already up', () => {
  const battle = duel([mon('pikachu', 25, ['electric-terrain'])], [mon('snorlax', 143, ['tackle'])]);
  const score = () => scoreMoves(battle, 0, activeOf(battle, 0), activeOf(battle, 1), AI_PROFILES.mid, () => 0)[0].score;
  const fresh = score();
  battle.field.terrain = 'electric';
  assert.ok(score() < fresh - 50);
});

test('from medium up, the AI does not throw a status at a type immune to it, and puts any type to sleep', () => {
  const species = { mew: 151, electabuzz: 125, magmar: 126, arbok: 24, registeel: 379, machamp: 68 };
  const statusScore = (move: string, targetSpecies: number): number => {
    const battle = duel([mon('mew', species.mew, [move])], [mon('target', targetSpecies, ['tackle'])]);
    return scoreMoves(battle, 0, activeOf(battle, 0), activeOf(battle, 1), AI_PROFILES.mid, () => 0)[0].score;
  };
  const immuneTargets: Record<string, number[]> = {
    'thunder-wave': [species.electabuzz],
    'will-o-wisp': [species.magmar],
    'poison-gas': [species.arbok, species.registeel],
    toxic: [species.arbok, species.registeel],
  };
  for (const [move, targets] of Object.entries(immuneTargets)) {
    const open = statusScore(move, species.machamp);
    assert.ok(open > 90, move);
    for (const target of targets) assert.ok(statusScore(move, target) < open - 50, `${move} against ${target}`);
  }
  const sleepScores = Object.values(species).filter((target) => target !== species.mew).map((target) => statusScore('hypnosis', target));
  assert.ok(sleepScores[0] > 100);
  assert.deepEqual(sleepScores, sleepScores.map(() => sleepScores[0]));
});

test('the AI only blows away screens with Defog when the rival has them up, whatever the rival evasion', () => {
  const battle = duel([mon('snorlax', 143, ['tackle'])], [mon('pidgeot', 18, ['defog'])]);
  const score = () => scoreMoves(battle, 1, activeOf(battle, 1), activeOf(battle, 0), AI_PROFILES.mid, () => 0)[0].score;
  const clear = score();
  battle.sides[0].screens = { reflect: 5 };
  const screened = score();
  assert.ok(screened > clear);
  activeOf(battle, 0).boosts.eva = -6;
  assert.equal(score(), screened);
  battle.sides[0].screens = {};
  assert.ok(score() < clear - 50);
});

test('with no foe standing, every move is as good as another', () => {
  const battle = duel([mon('machamp', 68, ['cross-chop', 'bulk-up'])], [mon('snorlax', 143, ['tackle'])]);
  activeOf(battle, 1).hp = 0;
  const scores = scoreMoves(battle, 0, activeOf(battle, 0), activeOf(battle, 1), AI_PROFILES.veryhard, () => 0.5).map((scored) => scored.score);
  assert.deepEqual(scores, [100, 100]);
});

test('a hard AI about to faint likes Explosion more than when it is healthy', () => {
  const battle = duel([mon('golem', 76, ['explosion', 'rock-slide']), mon('machamp', 68, ['cross-chop'])], [mon('snorlax', 143, ['tackle'])]);
  const golem = activeOf(battle, 0);
  const explosion = () => scoreMoves(battle, 0, golem, activeOf(battle, 1), AI_PROFILES.hard, () => 0)[0].score;
  const healthy = explosion();
  golem.hp = Math.floor(golem.stats.hp * 0.2);
  assert.ok(explosion() > healthy);
});

test('an AI on its last fighter does not use Explosion, whose user faints first and loses the battle', () => {
  for (const difficulty of ['mid', 'hard', 'veryhard'] as const) {
    for (let seed = 0; seed < 5; seed++) {
      const battle = duel([mon('golem', 76, ['explosion', 'rock-slide'])], [mon('snorlax', 143, ['tackle'])], seed);
      const [golem, snorlax] = [activeOf(battle, 0), activeOf(battle, 1)];
      golem.hp = Math.floor(golem.stats.hp * 0.2);
      snorlax.hp = Math.ceil(estimateDamage(battle, golem, snorlax, moveData('rock-slide'))) + 1;
      assert.ok(estimateDamage(battle, golem, snorlax, moveData('explosion')) >= snorlax.hp);
      assert.equal(moveKey(battle, 0, chooseAction(battle, 0, difficulty, rng(seed))), 'rock-slide', `${difficulty} ${seed}`);
    }
  }
});

test('an AI about to faint on its last fighter does not use an Explosion that knocks out, even with only a status move besides it', () => {
  for (const difficulty of ['hard', 'veryhard'] as const) {
    const battle = duel([mon('shiftry', 275, ['explosion', 'toxic'])], [mon('snorlax', 143, ['tackle'])]);
    const [shiftry, snorlax] = [activeOf(battle, 0), activeOf(battle, 1)];
    shiftry.hp = Math.floor(shiftry.stats.hp * 0.2);
    snorlax.hp = Math.floor(snorlax.stats.hp / 2);
    assert.ok(estimateDamage(battle, shiftry, snorlax, moveData('explosion')) >= snorlax.hp);
    assert.equal(moveKey(battle, 0, chooseAction(battle, 0, difficulty, () => 0)), 'toxic', difficulty);
  }
});

test('an AI whose last fighter has nothing but Explosion left still uses it', () => {
  for (const difficulty of ['mid', 'hard', 'veryhard'] as const) {
    const battle = duel([mon('golem', 76, ['explosion'])], [mon('snorlax', 143, ['tackle'])]);
    assert.equal(moveKey(battle, 0, chooseAction(battle, 0, difficulty, () => 0)), 'explosion', difficulty);
  }
});

test('an easy AI picks at random, Explosion on its last fighter included', () => {
  const battle = duel([mon('golem', 76, ['explosion', 'rock-slide'])], [mon('snorlax', 143, ['tackle'])]);
  assert.equal(moveKey(battle, 0, chooseAction(battle, 0, 'easy', () => 0)), 'explosion');
});

test('an AI on its last fighter does not use Final Gambit, whose user faints first and loses the battle', () => {
  for (const difficulty of ['mid', 'hard', 'veryhard'] as const) {
    for (let seed = 0; seed < 20; seed++) {
      const battle = duel([mon('machamp', 68, ['final-gambit', 'rock-smash'])], [mon('snorlax', 143, ['tackle'])], seed);
      assert.equal(moveKey(battle, 0, chooseAction(battle, 0, difficulty, rng(seed))), 'rock-smash', `${difficulty} ${seed}`);
    }
  }
});

test('a seat with nothing left to choose this turn gets an empty order', () => {
  const battle = duel([mon('machamp', 68, ['cross-chop'])], [mon('snorlax', 143, ['tackle'])]);
  submit(battle, 0, { type: 'move', move: 0 });
  assert.deepEqual(chooseOrder(battle, 0, 'hard', () => 0), []);
});
