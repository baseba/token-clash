import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../../shared/domain/random.js';
import type { RosterEntry } from '../../catalog/domain/roster-entry.js';
import { ALL_MOVE_IDS, speciesData } from '../../catalog/domain/creatures.js';
import { type Action, type BattleEvent, type BattleSideInput, type BattleState, choices, createBattle, needsAction, submit, TURN_LIMIT } from './battle.js';
import { buildAiRandomParty, buildAiTeam } from './ai.js';
import { moveData } from './moves.js';

const SEEDS = 200;
const LAST_SPECIES = 1025;
const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const PLAYABLE = ALL_MOVE_IDS.filter((id) => moveData(id)?.supported);
const SIDE_EVENTS = new Set<BattleEvent['type']>([
  'turn', 'sideStart', 'sideEnd', 'hazard', 'hazardEnd', 'teamCured', 'screen', 'screenEnd', 'fieldStart', 'fieldEnd',
  'weather', 'weatherEnd', 'terrain', 'terrainEnd', 'courtChange', 'end', 'revive',
]);

const over = (battle: BattleState): boolean => battle.status === 'finished';

function randomEntry(random: () => number, key: string): RosterEntry {
  let species = 0;
  while (!speciesData(species)) species = 1 + Math.floor(random() * LAST_SPECIES);
  const moves = [...new Set(Array.from({ length: 4 }, () => PLAYABLE[Math.floor(random() * PLAYABLE.length)]))];
  return { id: key, finalID: species, baseID: species, rarity: 'rare', shiny: false, level: 50, ivs: IV, learned: moves, moveset: moves };
}

function party(seed: number, seat: number): RosterEntry[] {
  const random = rng(`fuzz-${seed}-${seat}`);
  switch (seed % 4) {
    case 0:
      return Array.from({ length: 6 }, (_, index) => randomEntry(random, `fuzz-${seed}-${seat}-${index}`));
    case 1:
      return buildAiTeam({ difficulty: 'hard', random });
    case 2:
      return buildAiTeam({ difficulty: 'veryhard', random });
    default:
      return buildAiRandomParty({ random });
  }
}

function anyOrder(battle: BattleState, seat: number, random: () => number): Action[] {
  const taken = new Set<number>();
  return choices(battle, seat).map(({ actions, aims }) => {
    const open = actions.filter((action) => action.type !== 'switch' || !taken.has(action.to));
    const action = open[Math.floor(random() * open.length)];
    if (action.type === 'switch') {
      taken.add(action.to);
      return action;
    }
    const options = aims.find((aim) => aim.move === action.move)?.options ?? [];
    return options.length ? { ...action, aim: options[Math.floor(random() * options.length)] } : action;
  });
}

function checkField(battle: BattleState, seed: number): void {
  for (const side of battle.sides) {
    for (const fighter of side.team) assert.ok(fighter.hp >= 0 && fighter.hp <= fighter.stats.hp, `seed ${seed}: ${fighter.name} ${fighter.hp}`);
    assert.equal(new Set(side.slots.map((slot) => slot.fighter)).size, side.slots.length, `seed ${seed}: a fighter holds two slots`);
    for (const slot of side.slots) assert.equal(side.team[slot.fighter].seat, slot.seat, `seed ${seed}: a slot holds another seat's fighter`);
  }
  if (!over(battle)) assert.ok(battle.seats.some((_, seat) => needsAction(battle, seat)), `seed ${seed}: nobody owes an action on turn ${battle.turn}`);
}

function checkEvents(events: BattleEvent[], seed: number): void {
  for (const event of events) {
    if (!('side' in event) || SIDE_EVENTS.has(event.type)) continue;
    assert.ok(event.side === 0 || event.side === 1, `seed ${seed}: ${JSON.stringify(event)}`);
    assert.ok('slot' in event && (event.slot === 0 || event.slot === 1), `seed ${seed}: a fighter event without its slot ${JSON.stringify(event)}`);
  }
}

function fuzz(seed: number): void {
  const duo = seed % 3 === 0;
  const sides = [0, 1].map((side): BattleSideInput => ({
    trainerId: `t${side}`,
    name: `Side ${side}`,
    entries: party(seed, side).slice(0, duo ? 2 : 4),
    ...(duo ? { partner: { trainerId: `p${side}`, name: `Partner ${side}`, entries: party(seed, side + 2).slice(0, 2) } } : {}),
  }));
  const battle = createBattle({ id: `fuzz-${seed}`, slots: 2, random: rng(seed), sides });
  const random = rng(`fuzz-orders-${seed}`);
  checkEvents(battle.intro, seed);
  checkField(battle, seed);
  for (let rounds = 0; !over(battle) && rounds < 2000; rounds++)
    for (let seat = 0; seat < battle.seats.length; seat++) {
      if (over(battle) || !needsAction(battle, seat)) continue;
      checkEvents(submit(battle, seat, ...anyOrder(battle, seat, random)) ?? [], seed);
      checkField(battle, seed);
    }
  assert.ok(over(battle), `seed ${seed} never ended`);
  assert.ok(battle.turn <= TURN_LIMIT + 1, `seed ${seed} ran past the turn limit`);
}

test('two hundred seeded doubles battles of random parties and legal orders end cleanly, every step consistent', () => {
  for (let seed = 1; seed <= SEEDS; seed++) fuzz(seed);
});
