import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type Action, choices, createBattle, submit } from './battle.js';
import { fighterAt } from './engine/state.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let counter = 0;
const mon = (finalID: number, moves: string[] = ['splash']): any => ({ id: `s${counter++}`, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves });

const USER = { side: 0, slot: 0 };
const ALLY = { side: 0, slot: 1 };
const LEFT = { side: 1, slot: 0 };
const RIGHT = { side: 1, slot: 1 };
const FIRST: Action = { type: 'move', move: 0 };

function field(user: string[], rivals: [string[], string[]] = [['splash'], ['splash']]) {
  const battle = createBattle({
    id: 'slots',
    slots: 2,
    random: () => 0.5,
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [mon(143, user), mon(143), mon(1), mon(7)] },
      { trainerId: 'b', name: 'Beto', entries: [mon(143, rivals[0]), mon(143, rivals[1]), mon(10), mon(16)] },
    ],
  });
  const play = (ours: Action[], theirs: Action[] = [FIRST, FIRST]) => {
    submit(battle, 0, ...ours);
    return submit(battle, 1, ...theirs) ?? [];
  };
  return { battle, play };
}

test('Mold Breaker ignores the abilities of every target of a spread move until the move ends', () => {
  const { battle, play } = field(['icy-wind']);
  fighterAt(battle, USER).ability = 'mold-breaker';
  fighterAt(battle, LEFT).ability = 'shield-dust';
  fighterAt(battle, RIGHT).ability = 'shield-dust';
  play([FIRST, FIRST]);
  assert.deepEqual([fighterAt(battle, LEFT).boosts.spd, fighterAt(battle, RIGHT).boosts.spd], [-1, -1]);
});

test('each foe with Pressure costs one more PP', () => {
  const { battle, play } = field(['tackle']);
  fighterAt(battle, LEFT).ability = 'pressure';
  fighterAt(battle, RIGHT).ability = 'pressure';
  const user = fighterAt(battle, USER);
  const before = user.pp.tackle;
  play([{ type: 'move', move: 0, aim: LEFT }, FIRST]);
  assert.equal(user.pp.tackle, before - 3);
});

test('a move imprisoned by either foe cannot be chosen', () => {
  const { battle } = field(['tackle', 'splash'], [['splash'], ['tackle']]);
  fighterAt(battle, RIGHT).volatiles.imprison = true;
  assert.deepEqual(choices(battle, 0)[0].actions.filter((action) => action.type === 'move'), [{ type: 'move', move: 1 }]);
});

test('a trapping ability on either foe keeps the user from switching', () => {
  const { battle } = field(['tackle']);
  assert.ok(choices(battle, 0)[0].actions.some((action) => action.type === 'switch'));
  fighterAt(battle, RIGHT).ability = 'arena-trap';
  assert.ok(!choices(battle, 0)[0].actions.some((action) => action.type === 'switch'));
});

test('Leech Seed heals whoever stands in the slot that planted it', () => {
  const { battle, play } = field(['splash'], [['splash'], ['leech-seed']]);
  const left = fighterAt(battle, LEFT);
  const right = fighterAt(battle, RIGHT);
  left.hp = 50;
  right.hp = 50;
  play([FIRST, FIRST], [FIRST, { type: 'move', move: 0, aim: USER }]);
  assert.deepEqual(fighterAt(battle, USER).volatiles.leechSeed, RIGHT);
  assert.equal(left.hp, 50);
  assert.ok(right.hp > 50);
});

test('Opportunist on either foe copies a boost', () => {
  const { battle, play } = field(['swords-dance']);
  fighterAt(battle, RIGHT).ability = 'opportunist';
  play([FIRST, FIRST]);
  assert.deepEqual([fighterAt(battle, LEFT).boosts.atk, fighterAt(battle, RIGHT).boosts.atk], [0, 2]);
});

test('every other fighter with Dancer follows a dance, the ally included', () => {
  const { battle, play } = field(['swords-dance']);
  fighterAt(battle, ALLY).ability = 'dancer';
  fighterAt(battle, LEFT).ability = 'dancer';
  play([FIRST, FIRST]);
  assert.deepEqual([ALLY, LEFT, RIGHT].map((at) => fighterAt(battle, at).boosts.atk), [2, 2, 0]);
});

test('Snatch from the second foe steals a self move', () => {
  const { battle, play } = field(['swords-dance'], [['splash'], ['snatch']]);
  const events = play([FIRST, FIRST]);
  assert.ok(events.some((event) => event.type === 'snatched' && event.side === 1 && event.slot === 1));
  assert.deepEqual([fighterAt(battle, USER).boosts.atk, fighterAt(battle, RIGHT).boosts.atk], [0, 2]);
});
