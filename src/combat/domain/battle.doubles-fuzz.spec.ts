import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../../shared/domain/random.js';
import { type Action, type BattleEvent, type BattleSideInput, type BattleState, choices, createBattle, needsAction, submit, TURN_LIMIT } from './battle.js';
import { buildAiTeam } from './ai.js';

const SEEDS = 200;

const over = (battle: BattleState): boolean => battle.status === 'finished';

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

function fuzz(seed: number): BattleEvent[] {
  const duo = seed % 3 === 0;
  const team = (seat: number) => buildAiTeam({ difficulty: 'easy', random: rng(`fuzz-${seed}-${seat}`) });
  const sides = [0, 1].map((side): BattleSideInput => ({
    trainerId: `t${side}`,
    name: `Side ${side}`,
    entries: team(side).slice(0, duo ? 2 : 4),
    ...(duo ? { partner: { trainerId: `p${side}`, name: `Partner ${side}`, entries: team(side + 2).slice(0, 2) } } : {}),
  }));
  const battle = createBattle({ id: `fuzz-${seed}`, slots: 2, random: rng(seed), sides });
  const random = rng(`fuzz-orders-${seed}`);
  const events: BattleEvent[] = [...battle.intro];
  for (let rounds = 0; !over(battle) && rounds < 2000; rounds++)
    for (let seat = 0; seat < battle.seats.length; seat++) {
      if (over(battle) || !needsAction(battle, seat)) continue;
      events.push(...(submit(battle, seat, ...anyOrder(battle, seat, random)) ?? []));
      for (const side of battle.sides) for (const fighter of side.team) assert.ok(fighter.hp >= 0 && fighter.hp <= fighter.stats.hp, `seed ${seed}: ${fighter.name} ${fighter.hp}`);
    }
  assert.ok(over(battle), `seed ${seed} never ended`);
  assert.ok(battle.turn <= TURN_LIMIT + 1, `seed ${seed} ran past the turn limit`);
  return events;
}

test('two hundred seeded doubles battles with random legal orders end cleanly with every HP in range', () => {
  for (let seed = 1; seed <= SEEDS; seed++) {
    const events = fuzz(seed);
    for (const event of events) {
      if ('side' in event && typeof event.side === 'number') assert.ok(event.side === 0 || event.side === 1, `seed ${seed}: ${JSON.stringify(event)}`);
      if ('slot' in event) assert.ok(event.slot === 0 || event.slot === 1, `seed ${seed}: ${JSON.stringify(event)}`);
    }
  }
});
