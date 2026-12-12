import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from './battle.js';
import { PERFECT_IVS } from '../../catalog/domain/creatures.js';
import { rng } from '../../shared/domain/random.js';
import { activeOf } from './engine/state.js';
import { chooseAction, chooseOrder } from './ai.js';

const mon = (id: string, finalID: number, moves: string[]): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, learned: moves, moveset: moves });

test('a very hard AI behind on its last Pokémon takes a draw with Explosion over playing on', () => {
  const battle = createBattle({ id: 'draw', random: rng(1), sides: [{ trainerId: 'ai:a', name: 'A', entries: [mon('golem', 76, ['explosion', 'tackle'])] }, { trainerId: 'ai:b', name: 'B', entries: [mon('snorlax', 143, ['splash'])] }] });
  const [golem, snorlax] = [activeOf(battle, 0), activeOf(battle, 1)];
  snorlax.revealedMoves.add('splash');
  golem.hp = Math.floor(golem.stats.hp * 0.3);
  snorlax.hp = Math.floor(snorlax.stats.hp * 0.6);
  assert.deepEqual(chooseAction(battle, 0, 'veryhard', rng(1)), { type: 'move', move: 0 });
});

test('when the search sees no difference, the very hard AI keeps the move it scores best, a move without PP left out', () => {
  const battle = createBattle({ id: 'tie', random: rng(1), sides: [{ trainerId: 'ai:a', name: 'A', entries: [mon('snorlax', 143, ['self-destruct', 'giga-impact', 'strength'])] }, { trainerId: 'ai:b', name: 'B', entries: [mon('steelix', 208, ['splash'])] }] });
  const [snorlax, steelix] = [activeOf(battle, 0), activeOf(battle, 1)];
  snorlax.pp['self-destruct'] = 0;
  steelix.revealedMoves.add('splash');
  steelix.volatiles.substitute = 9999;
  assert.deepEqual(chooseAction(battle, 0, 'veryhard', rng(1)), { type: 'move', move: 2 });
});

test('in a one-slot battle, from medium up, the order is the knock out the AI would choose on its own', () => {
  for (const level of ['mid', 'hard', 'veryhard'] as const) {
    const battle = createBattle({ id: 'one', random: rng(1), sides: [{ trainerId: 'ai:a', name: 'A', entries: [mon('machamp', 68, ['cross-chop', 'bulk-up', 'leer'])] }, { trainerId: 'ai:b', name: 'B', entries: [mon('snorlax', 143, ['body-slam'])] }] });
    activeOf(battle, 1).hp = 20;
    assert.deepEqual(chooseOrder(battle, 0, level, rng(1)), [{ type: 'move', move: 0 }], level);
  }
});

test('the very hard AI plays the turn on after U-turn in a one-slot battle, so it stays in when the Earthquake that follows would knock out whoever comes in', () => {
  const battle = createBattle({ id: 'pivot', random: rng(1), sides: [{ trainerId: 'ai:a', name: 'A', entries: [mon('scyther', 123, ['u-turn', 'wing-attack']), mon('jolteon', 135, ['thunderbolt']), mon('raichu', 26, ['thunderbolt'])] }, { trainerId: 'ai:b', name: 'B', entries: [mon('golem', 76, ['earthquake'])] }] });
  activeOf(battle, 1).revealedMoves.add('earthquake');
  assert.deepEqual(chooseAction(battle, 0, 'veryhard', rng(1)), { type: 'move', move: 1 }, 'Earthquake cannot touch Scyther, and U-turn hits Golem harder than Wing Attack');
});

const duel = (mine: any[], theirs: any[]) => createBattle({ id: 'drag', random: rng(1), sides: [{ trainerId: 'ai:a', name: 'A', entries: mine }, { trainerId: 'ai:b', name: 'B', entries: theirs }] });
const [CHARIZARD, RHYDON, CLEFABLE, SHUCKLE] = [6, 112, 36, 213];

test('the very hard AI drags a foe onto its Stealth Rock without having seen who would come in, and plays the same whoever that is', () => {
  for (const drag of ['roar', 'whirlwind']) {
    const choice = (hidden: number, rocks: boolean) => {
      const battle = duel([mon('snorlax', 143, ['dragon-rage', drag])], [mon('foe', 143, ['splash']), mon('hidden', hidden, ['splash'])]);
      activeOf(battle, 1).revealedMoves.add('splash');
      battle.sides[1].hazards.stealthrock = rocks;
      return chooseAction(battle, 0, 'veryhard', () => 0);
    };
    assert.deepEqual(choice(CHARIZARD, true), { type: 'move', move: 1 }, `${drag}: the rocks take an eighth of the health of a fighter of no known type, more than the 40 of Dragon Rage`);
    assert.deepEqual(choice(RHYDON, true), { type: 'move', move: 1 }, `${drag}: the rocks would take half of a Charizard and next to nothing of a Rhydon`);
    assert.deepEqual(choice(CHARIZARD, false), { type: 'move', move: 0 }, `${drag}: with no rocks there is nothing to gain`);
  }
});

test('the very hard AI drags a foe onto its Stealth Rock from the second side too', () => {
  const battle = duel([mon('foe', 143, ['splash']), mon('hidden', CHARIZARD, ['splash'])], [mon('snorlax', 143, ['dragon-rage', 'roar'])]);
  activeOf(battle, 0).revealedMoves.add('splash');
  battle.sides[0].hazards.stealthrock = true;
  assert.deepEqual(chooseAction(battle, 1, 'veryhard', () => 0), { type: 'move', move: 1 });
});

test('the very hard AI does not take the fighter it has not seen for a copy of the foe it drags out', () => {
  const battle = duel([mon('snorlax', 143, ['seismic-toss', 'roar'])], [mon('butterfree', 12, ['splash']), mon('hidden', 143, ['splash'])]);
  activeOf(battle, 1).revealedMoves.add('splash');
  battle.sides[1].hazards.stealthrock = true;
  assert.deepEqual(chooseAction(battle, 0, 'veryhard', () => 0), { type: 'move', move: 0 }, 'the rocks would take half of another Butterfree, more than Seismic Toss takes, and an eighth of a fighter of no known type');
});

test('the very hard AI does not drag away a foe that poison is about to finish, with the rival bench unseen', () => {
  for (const drag of ['dragon-tail', 'circle-throw']) {
    const battle = duel([mon('snorlax', 143, [drag, 'dragon-rage'])], [mon('blastoise', 9, ['splash']), mon('hidden', 143, ['splash'])]);
    const blastoise = activeOf(battle, 1);
    blastoise.revealedMoves.add('splash');
    blastoise.status = { kind: 'psn', turns: 0 };
    blastoise.hp = 70;
    assert.deepEqual(chooseAction(battle, 0, 'veryhard', () => 0), { type: 'move', move: 1 }, `${drag}: Dragon Rage leaves Blastoise at 30 HP for the poison, which takes 37 at the end of the turn`);
  }
});

test('the very hard AI does not aim a dragging attack at a foe that is immune to it, with the rival bench unseen', () => {
  const battle = duel([mon('blastoise', 9, ['dragon-tail', 'tackle'])], [mon('clefable', CLEFABLE, ['splash']), mon('hidden', 143, ['splash'])]);
  activeOf(battle, 1).revealedMoves.add('splash');
  assert.deepEqual(chooseAction(battle, 0, 'veryhard', () => 0), { type: 'move', move: 1 }, 'Dragon Tail does nothing to a Fairy type, so it drags nobody out');
});

test('the very hard AI gains nothing by dragging out a foe whose health was trained in secret', () => {
  for (const drag of ['roar', 'whirlwind']) {
    for (const evs of [{}, { hp: 252 }]) {
      const battle = duel([mon('snorlax', 143, ['sonic-boom', drag])], [{ ...mon('shuckle', SHUCKLE, ['splash']), ivs: PERFECT_IVS, evs }, mon('hidden', 143, ['splash'])]);
      activeOf(battle, 1).revealedMoves.add('splash');
      assert.deepEqual(chooseAction(battle, 0, 'veryhard', () => 0), { type: 'move', move: 0 }, `${drag} with ${evs.hp ?? 0} health training: Shuckle has lost nothing by leaving the field, and Sonic Boom takes 20`);
    }
  }
});

test('a search that breaks mid-turn does not take the very hard AI down: it plays the move it planned', () => {
  const battle = duel([mon('venusaur', 3, ['solar-beam', 'dragon-rage'])], [mon('snorlax', 143, ['tackle'])]);
  const snorlax = activeOf(battle, 1);
  snorlax.revealedMoves.add('tackle');
  snorlax.hp = 30;
  assert.deepEqual(chooseAction(battle, 0, 'veryhard', () => 0), { type: 'move', move: 1 }, 'the search sees that Dragon Rage wins the battle this turn');
  snorlax.moves[0] = { ...snorlax.moves[0], flags: null };
  assert.deepEqual(chooseAction(battle, 0, 'veryhard', () => 0), { type: 'move', move: 0 }, 'the engine cannot play a move without flags, and the plan likes Solar Beam more');
});
