import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from './battle.js';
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
