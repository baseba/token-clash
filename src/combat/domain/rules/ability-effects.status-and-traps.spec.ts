import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleEvent, BattleFighter, BattleState } from '../battle-types.js';
import { type Action, createBattle, submit, validActions } from '../battle.js';
import { abilityInfo } from '../../../catalog/domain/abilities.js';
import { run } from '../engine/ability-engine.js';
import { fighterAt } from '../engine/state.js';

const SNORLAX = 143;
const SHEDINJA = 292;
const MAGNEMITE = 81;
const CHIKORITA = 152;

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };

interface Pick {
  species?: number;
  moves?: string[];
  ability?: string | null;
}

let entries = 0;
const entry = ({ species = SNORLAX, moves = ['splash'] }: Pick): any => ({
  id: `status-and-traps-${(entries += 1)}`,
  finalID: species,
  baseID: species,
  rarity: 'rare',
  level: 50,
  ivs: IV,
  learned: moves,
  moveset: moves,
});

function duel(mine: Pick[], theirs: Pick[], random: () => number = () => 0.5): BattleState {
  const teams = [mine, theirs];
  const battle = createBattle({
    id: 'status-and-traps',
    random,
    sides: teams.map((picks, sideIndex) => ({ trainerId: `trainer-${sideIndex}`, name: `Trainer ${sideIndex}`, entries: picks.map(entry) })),
  });
  battle.sides.forEach((side, sideIndex) => side.team.forEach((fighter, index) => (fighter.ability = teams[sideIndex][index].ability ?? null)));
  return battle;
}

const lead = (battle: BattleState, sideIndex: number): BattleFighter => fighterAt(battle, { side: sideIndex, slot: 0 });

function action(battle: BattleState, sideIndex: number, choice: string | number): Action {
  if (typeof choice === 'number') return { type: 'switch', to: choice };
  const index = lead(battle, sideIndex).moves.findIndex((move) => move.key === choice);
  assert.notEqual(index, -1, choice);
  return { type: 'move', move: index };
}

function playTurn(battle: BattleState, mine: string | number, theirs: string | number): BattleEvent[] {
  const first = action(battle, 0, mine);
  const second = action(battle, 1, theirs);
  submit(battle, 0, first);
  return submit(battle, 1, second) ?? [];
}

const shown = (events: BattleEvent[], sideIndex: number, key: string): boolean =>
  events.some((event) => event.type === 'ability' && event.side === sideIndex && event.ability === abilityInfo(key)?.name);
const damageTo = (events: BattleEvent[], sideIndex: number): number =>
  events.reduce((sum, event) => (event.type === 'damage' && event.side === sideIndex ? sum + event.amount : sum), 0);
const canSwitch = (battle: BattleState, sideIndex: number): boolean => validActions(battle, sideIndex).some((choice) => choice.type === 'switch');

test('Intimidate says nothing when no foe stands on the field', () => {
  const battle = duel([{ ability: 'intimidate' }], [{}, {}]);
  lead(battle, 1).hp = 0;
  battle.events = [];
  run(battle, lead(battle, 0), 'onStart');
  assert.deepEqual(battle.events, []);
});

test('Shadow Tag traps a foe unless the foe has Shadow Tag too', () => {
  for (const [ability, trapped] of [[null, true], ['shadow-tag', false]] as const) {
    const battle = duel([{ ability: 'shadow-tag' }], [{ ability }, {}]);
    assert.equal(canSwitch(battle, 1), !trapped, String(ability));
  }
});

test('Magnet Pull traps Steel foes only', () => {
  for (const [species, trapped] of [[MAGNEMITE, true], [SNORLAX, false]] as const) {
    const battle = duel([{ ability: 'magnet-pull' }], [{ species }, {}]);
    assert.equal(canSwitch(battle, 1), !trapped, String(species));
  }
});

test('Wonder Guard stops a hit that is not super effective and says so', () => {
  const battle = duel([{ moves: ['water-gun'] }], [{ species: SHEDINJA, ability: 'wonder-guard' }]);
  const events = playTurn(battle, 'water-gun', 'splash');
  assert.equal(damageTo(events, 1), 0);
  assert.ok(shown(events, 1, 'wonder-guard'));
  assert.ok(events.some((event) => event.type === 'immune' && event.side === 1));
});

test('Wonder Guard lets status moves through', () => {
  const battle = duel([{ moves: ['thunder-wave'] }], [{ species: SHEDINJA, ability: 'wonder-guard' }]);
  playTurn(battle, 'thunder-wave', 'splash');
  assert.equal(lead(battle, 1).status?.kind, 'par');
});

test('Levitate keeps its holder off the Spikes', () => {
  for (const [ability, hurt] of [[null, true], ['levitate', false]] as const) {
    const battle = duel([{}, { ability }], [{}]);
    battle.sides[0].hazards.spikes = 1;
    const events = playTurn(battle, 1, 'splash');
    assert.equal(events.some((event) => event.type === 'hurt' && event.side === 0 && event.cause === 'spikes'), hurt, String(ability));
  }
});

const sporeRoll = (roll: number, attacker: Pick = {}, move = 'tackle') => {
  const battle = duel([{ ...attacker, moves: [move] }], [{ ability: 'effect-spore' }], () => roll);
  playTurn(battle, move, 'splash');
  return lead(battle, 0).status?.kind ?? null;
};

test('Effect Spore poisons, paralyzes or puts to sleep a contact attacker by the roll', () => {
  const cases = [
    [0.05, 'psn'],
    [0.09, 'par'],
    [0.18, 'par'],
    [0.19, 'slp'],
    [0.25, 'slp'],
    [0.3, null],
  ] as const;
  for (const [roll, status] of cases) assert.equal(sporeRoll(roll), status, String(roll));
});

test('Effect Spore spares non-contact hits, Grass types and Overcoat', () => {
  assert.equal(sporeRoll(0.05, {}, 'water-gun'), null);
  assert.equal(sporeRoll(0.05, { species: CHIKORITA }), null);
  assert.equal(sporeRoll(0.05, { ability: 'overcoat' }), null);
});

test('Synchronize passes a burn, a paralysis or a poisoning back to the foe that caused it', () => {
  for (const [move, status] of [['will-o-wisp', 'brn'], ['thunder-wave', 'par'], ['poison-powder', 'psn'], ['toxic', 'tox']] as const) {
    const battle = duel([{ ability: 'synchronize' }], [{ moves: [move] }]);
    const events = playTurn(battle, 'splash', move);
    assert.equal(lead(battle, 1).status?.kind, status, move);
    assert.ok(shown(events, 0, 'synchronize'), move);
  }
});

test('Synchronize does not pass sleep back', () => {
  const battle = duel([{ ability: 'synchronize' }], [{ moves: ['spore'] }]);
  const events = playTurn(battle, 'splash', 'spore');
  assert.equal(lead(battle, 0).status?.kind, 'slp');
  assert.equal(lead(battle, 1).status, null);
  assert.ok(!shown(events, 0, 'synchronize'));
});

test('Synchronize stays quiet about a status no foe caused', () => {
  const battle = duel([{ ability: 'synchronize' }], [{}]);
  const holder = lead(battle, 0);
  for (const source of [null, holder]) {
    battle.events = [];
    run(battle, holder, 'onAfterSetStatus', 'par', source);
    assert.deepEqual(battle.events, []);
  }
});

test('Illuminate keeps the accuracy up and sees through evasion', () => {
  const dropped = duel([{ moves: ['sand-attack'] }], [{ ability: 'illuminate' }]);
  playTurn(dropped, 'sand-attack', 'splash');
  assert.equal(lead(dropped, 1).boosts.acc, 0);
  for (const [ability, lands] of [[null, false], ['illuminate', true]] as const) {
    const battle = duel([{ moves: ['tackle'], ability }], [{}]);
    lead(battle, 1).boosts.eva = 6;
    assert.equal(damageTo(playTurn(battle, 'tackle', 'splash'), 1) > 0, lands, String(ability));
  }
});

test('Trace copies the foe ability and says which', () => {
  const battle = duel([{}, { ability: 'trace' }], [{ ability: 'huge-power' }]);
  const events = playTurn(battle, 1, 'splash');
  assert.equal(lead(battle, 0).ability, 'huge-power');
  assert.ok(events.some((event) => event.type === 'ability' && event.side === 0 && event.note === 'trace' && event.copied === abilityInfo('huge-power')?.name));
});

test('Trace finds nothing to copy from a foe with Trace, with no ability, or with one that does nothing in battle', () => {
  for (const ability of ['trace', null, 'run-away']) {
    const battle = duel([{}, { ability: 'trace' }], [{ ability }]);
    const events = playTurn(battle, 1, 'splash');
    assert.equal(lead(battle, 0).ability, 'trace', String(ability));
    assert.ok(!shown(events, 0, 'trace'), String(ability));
  }
});

test('Huge Power doubles the damage of physical moves only', () => {
  const hit = (move: string, ability: string | null) => {
    const battle = duel([{ moves: [move], ability }], [{}]);
    return damageTo(playTurn(battle, move, 'splash'), 1);
  };
  assert.ok(hit('tackle', 'huge-power') > 1.8 * hit('tackle', null));
  assert.equal(hit('water-gun', 'huge-power'), hit('water-gun', null));
});

test('Poison Point poisons a contact attacker', () => {
  const battle = duel([{ moves: ['tackle'] }], [{ ability: 'poison-point' }], () => 0.1);
  playTurn(battle, 'tackle', 'splash');
  assert.equal(lead(battle, 0).status?.kind, 'psn');
});

const statusEvents = (events: BattleEvent[], sideIndex: number) => events.flatMap((event) => (event.type === 'status' && event.side === sideIndex ? [event.status] : []));

test('Magma Armor stops freezing and nothing else', () => {
  const cases = [
    { move: 'ice-beam', roll: 0.05, ability: null, statuses: ['frz'] },
    { move: 'ice-beam', roll: 0.05, ability: 'magma-armor', statuses: [] },
    { move: 'will-o-wisp', roll: 0.5, ability: 'magma-armor', statuses: ['brn'] },
  ];
  for (const { move, roll, ability, statuses } of cases) {
    const battle = duel([{ moves: [move] }], [{ ability }], () => roll);
    assert.deepEqual(statusEvents(playTurn(battle, move, 'splash'), 1), statuses, `${move} against ${ability}`);
  }
});

test('Water Veil stops burns and nothing else', () => {
  for (const [move, status] of [['will-o-wisp', null], ['thunder-wave', 'par']] as const) {
    const battle = duel([{ moves: [move] }], [{ ability: 'water-veil' }]);
    playTurn(battle, move, 'splash');
    assert.equal(lead(battle, 1).status?.kind ?? null, status, move);
  }
});
