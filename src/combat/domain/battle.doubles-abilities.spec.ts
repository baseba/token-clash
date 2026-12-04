import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type Action, createBattle, submit } from './battle.js';
import { rng } from '../../shared/domain/random.js';
import { fighterAt } from './engine/state.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let counter = 0;
const mon = (finalID: number, ability: string, moves: string[] = ['splash']): any => ({
  id: `ab${counter++}`, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves, abilityChoice: ability,
});

const LEAD = { side: 0, slot: 0 };
const PARTNER = { side: 0, slot: 1 };
const LEFT = { side: 1, slot: 0 };
const RIGHT = { side: 1, slot: 1 };
const FIRST: Action = { type: 'move', move: 0 };

function facing(lead: any, left: any, right: any, partner: any = mon(143, 'thick-fat')) {
  return createBattle({
    id: 'abilities',
    slots: 2,
    random: rng(5),
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [lead, partner, mon(143, 'thick-fat'), mon(143, 'thick-fat')] },
      { trainerId: 'b', name: 'Beto', entries: [left, right, mon(143, 'thick-fat'), mon(143, 'thick-fat')] },
    ],
  });
}

test('Forewarn reveals the move only on the foe it was read from', () => {
  const battle = facing(mon(97, 'forewarn'), mon(143, 'thick-fat', ['hyper-beam', 'splash']), mon(143, 'thick-fat', ['hyper-beam']));
  assert.ok(fighterAt(battle, LEFT).revealedMoves.has('hyper-beam'));
  assert.ok(!fighterAt(battle, RIGHT).revealedMoves.has('hyper-beam'));
});

test('Trace copies the first foe it can and reveals that foe only', () => {
  const battle = facing(mon(137, 'trace'), mon(143, 'thick-fat'), mon(143, 'thick-fat'));
  assert.equal(fighterAt(battle, { side: 0, slot: 0 }).ability, 'thick-fat');
  assert.ok(fighterAt(battle, LEFT).revealedAbilities.has('thick-fat'));
  assert.ok(!fighterAt(battle, RIGHT).revealedAbilities.has('thick-fat'));
});

const playSplashes = (battle: ReturnType<typeof facing>) => {
  submit(battle, 0, FIRST, FIRST);
  return submit(battle, 1, FIRST, FIRST) ?? [];
};

test('Intimidate lowers the Attack of both foes', () => {
  const battle = facing(mon(130, 'intimidate'), mon(143, 'thick-fat'), mon(143, 'thick-fat'));
  assert.deepEqual([fighterAt(battle, LEFT).boosts.atk, fighterAt(battle, RIGHT).boosts.atk], [-1, -1]);
  assert.equal(fighterAt(battle, PARTNER).boosts.atk, 0);
});

test('Supersweet Syrup lowers the evasion of both foes', () => {
  const battle = facing(mon(1011, 'supersweet-syrup'), mon(143, 'thick-fat'), mon(143, 'thick-fat'));
  assert.deepEqual([fighterAt(battle, LEFT).boosts.eva, fighterAt(battle, RIGHT).boosts.eva], [-1, -1]);
});

test('Download weighs the defenses of both foes together', () => {
  const alone = facing(mon(137, 'download'), mon(143, 'thick-fat'), mon(143, 'thick-fat'));
  assert.deepEqual([fighterAt(alone, LEAD).boosts.atk, fighterAt(alone, LEAD).boosts.satk], [1, 0]);
  const shared = facing(mon(137, 'download'), mon(143, 'thick-fat'), mon(91, 'shell-armor'));
  assert.deepEqual([fighterAt(shared, LEAD).boosts.atk, fighterAt(shared, LEAD).boosts.satk], [0, 1]);
});

test('Trace skips a foe it cannot copy and copies the other', () => {
  const battle = facing(mon(137, 'trace'), mon(292, 'wonder-guard'), mon(143, 'thick-fat'));
  assert.equal(fighterAt(battle, LEAD).ability, 'thick-fat');
  assert.ok(fighterAt(battle, RIGHT).revealedAbilities.has('thick-fat'));
});

test('Bad Dreams hurts every sleeping foe at the end of the turn', () => {
  const battle = facing(mon(491, 'bad-dreams'), mon(143, 'thick-fat'), mon(143, 'thick-fat'));
  for (const at of [LEFT, RIGHT]) fighterAt(battle, at).status = { kind: 'slp', turns: 3 };
  const hurt = playSplashes(battle).flatMap((event) => (event.type === 'hurt' && event.cause === 'ability' ? [[event.side, event.slot]] : []));
  assert.deepEqual(hurt, [[1, 0], [1, 1]]);
});

test('Pastel Veil cures the poison of the ally beside it when it enters', () => {
  const battle = facing(mon(143, 'thick-fat'), mon(143, 'thick-fat'), mon(143, 'thick-fat'));
  battle.sides[0].team[2].ability = 'pastel-veil';
  const partner = fighterAt(battle, PARTNER);
  partner.status = { kind: 'psn', turns: 0 };
  submit(battle, 0, { type: 'switch', to: 2 }, FIRST);
  const events = submit(battle, 1, FIRST, FIRST) ?? [];
  assert.equal(partner.status, null);
  assert.ok(events.some((event) => event.type === 'ability' && event.side === 0 && event.slot === 0));
});
