import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explore, pick, type Command, type Machine } from '../../../test/state-machine.js';
import { abilityOptions, NATURE_KEYS, speciesIdByName } from '../../catalog/domain/creatures.js';
import type { RosterEntry } from '../../catalog/domain/roster-entry.js';
import { MAX_LEVEL, PARTY_LIMIT, ROOM_KINDS, ROOMS } from '../../catalog/domain/tower-cast.js';
import { MOVES_PER_FIGHTER } from '../../combat/domain/fighter.js';
import { rng, shuffled, type Random } from '../../shared/domain/random.js';
import { levelCap } from './floors.js';
import { levelForExp } from './growth.js';
import { lockedAbilities } from './rewards.js';
import { OPEN_STATUSES, REROLLS_PER_REST, TowerRun, type RunStatus, type TowerMon, type TowerRunState } from './tower-run.js';

interface Climb {
  run: TowerRun;
  clock: number;
  battles: number;
  winRate: number;
  quits: boolean;
}

const STATUSES: readonly RunStatus[] = ['drafting', 'climbing', 'resting', 'lost', 'cleared', 'abandoned'];
const TERMINAL: readonly RunStatus[] = ['lost', 'cleared', 'abandoned'];
const roster: RosterEntry[] = ['Charizard', 'Blastoise', 'Venusaur', 'Golem', 'Gengar', 'Dragonite', 'Lapras', 'Butterfree', 'Pidgeot', 'Snorlax', 'Onix', 'Alakazam', 'Arcanine', 'Raichu'].map((name, index) => {
  const finalID = speciesIdByName(name) as number;
  return { id: `e${index}`, finalID, baseID: finalID, rarity: 'common', shiny: false, level: 50, ivs: { hp: 31, atk: 31, def: 31, satk: 31, sdef: 31, spd: 31 } };
});

function assertMon(mon: TowerMon, cap: number): void {
  assert.equal(levelForExp(mon.exp), mon.level, `${mon.uid} sits at the level its experience gives`);
  assert.ok(mon.level >= 1 && mon.level <= Math.min(cap, MAX_LEVEL), `${mon.uid} at level ${mon.level} passes the cap ${cap}`);
  assert.ok(mon.moves.length >= 1 && mon.moves.length <= MOVES_PER_FIGHTER, `${mon.uid} knows between 1 and ${MOVES_PER_FIGHTER} moves`);
  assert.equal(new Set(mon.moves).size, mon.moves.length, `${mon.uid} repeats a move`);
  assert.ok(mon.moves.every((move) => mon.known.includes(move)), `${mon.uid} uses a move it never learned`);
  assert.ok(mon.ability === null || mon.abilities.includes(mon.ability), `${mon.uid} uses a locked ability`);
  const speciesAbilities = abilityOptions({ finalID: mon.speciesId }).map((option) => option.key);
  assert.ok(mon.abilities.every((ability) => speciesAbilities.includes(ability)), `${mon.uid} unlocked an ability its species does not have`);
  assert.ok(mon.nature === null || (NATURE_KEYS as readonly string[]).includes(mon.nature), `${mon.uid} has the unknown nature ${mon.nature}`);
}

function assertTowerRunInvariants(run: TowerRun): void {
  const { status, party } = run;
  assert.ok(STATUSES.includes(status), `unknown status ${status}`);
  assert.equal(run.open, OPEN_STATUSES.includes(status));
  assert.ok(run.floor >= 1 && (run.length === null || run.floor <= run.length), `floor ${run.floor} is outside a tower of ${run.length}`);
  assert.equal(run.cleared, status === 'cleared' ? run.floor : run.floor - 1, 'the floors cleared are the ones below the current floor');
  if (status === 'cleared') assert.equal(run.floor, run.length, 'a run is cleared only on its last floor');
  if (status === 'drafting') assert.ok(run.floor === 1 && party.length === 0 && run.offers.length > 0, 'the lab has no party yet and offers the starters');
  else if (status !== 'abandoned') assert.ok(party.length >= 1, 'a drafted run never runs out of Pokémon');
  assert.ok(party.length <= PARTY_LIMIT, `the party passes ${PARTY_LIMIT}`);
  assert.equal(new Set(party.map((mon) => mon.uid)).size, party.length, 'a Pokémon sits twice in the party');
  for (const mon of party) assertMon(mon, levelCap(status === 'cleared' ? run.floor + 1 : run.floor));
  assert.ok(run.picks >= 0 && run.rerolls >= 0 && run.rerolls <= REROLLS_PER_REST);
  if (run.rewards.length) assert.ok(run.picks > 0 && (status === 'resting' || status === 'abandoned'), 'rewards are only on the table at a rest with picks left');
  if (status === 'climbing' || status === 'lost' || status === 'cleared') assert.ok(run.picks === 0 && run.offers.length === 0, `a ${status} run has nothing to take`);
  if (run.room !== null) assert.ok(ROOMS[run.room].battle && ['climbing', 'lost', 'abandoned'].includes(status), `the ${run.room} room is only held for its battle`);
  if (run.challengeId !== null) assert.equal(status, 'climbing', 'only a climbing run waits for a battle');
  if (run.challengeId !== null) assert.ok(!run.mustChooseRoom, 'a battle starts after choosing the room');
  if (status === 'resting') assert.ok(run.lastResult?.won && run.lastResult.floor === run.floor - 1, 'a rest follows the floor just won');
  if (status === 'lost') assert.ok(run.lastResult && !run.lastResult.won && run.lastResult.floor === run.floor, 'a lost run remembers the floor that beat it');
  if (status === 'cleared') assert.ok(run.lastResult?.won && run.lastResult.floor === run.floor, 'a cleared run won its last floor');
  if (status === 'climbing') assert.ok(run.rolls[run.floor], 'the floor being climbed was rolled');
  assert.ok(run.detourAt === null || run.detourAt <= run.floor);
  assert.ok(run.updatedAt >= run.createdAt);
  assert.equal(run.finishedAt !== null, TERMINAL.includes(status), 'only a finished run has an end time');
  if (run.finishedAt !== null) assert.ok(run.finishedAt >= run.createdAt && run.finishedAt <= run.updatedAt);
}

function climbedCheckpoints(): TowerRunState[] {
  const run = TowerRun.start({ id: 'checkpoints', trainerId: 't1', difficulty: 'mid', length: 10, roster, at: 0, random: rng('checkpoints') });
  const checkpoints: TowerRunState[] = [structuredClone({ ...run })];
  run.draft(run.offers.slice(0, run.starters).map((offer) => offer.id), 1);
  for (let at = 2; run.open; at += 1) {
    checkpoints.push(structuredClone({ ...run }));
    const room = run.rooms().find((candidate) => ROOMS[candidate].battle);
    if (room) run.chooseRoom(room, { at, roster });
    run.enterBattle(`checkpoint${run.floor}`, at);
    run.battleFinished(`checkpoint${run.floor}`, true, { at, roster });
    if (!run.open) break;
    checkpoints.push(structuredClone({ ...run }));
    run.moveOn(at);
  }
  assert.equal(run.status, 'cleared', 'the scripted climb reaches the top');
  return checkpoints;
}

const checkpoints = climbedCheckpoints();
const FRESH_STARTS = 4;
const START_STATES = checkpoints.length + FRESH_STARTS;
const PROFILES = ['climbs', 'quits', 'travelsLight'] as const;

const tick = (climb: Climb) => (climb.clock += 1_000);
const uids = (run: TowerRun) => run.party.map((mon) => mon.uid);
const editable = (run: TowerRun) => run.status === 'climbing' || run.status === 'resting';

function start(random: Random, seed: number): Climb {
  const checkpoint = checkpoints[seed % START_STATES];
  const profile = PROFILES[Math.floor((seed - 1) / START_STATES) % PROFILES.length];
  const run = checkpoint
    ? TowerRun.restore(structuredClone(checkpoint))
    : TowerRun.start({ id: `r${seed}`, trainerId: 't1', difficulty: pick(random, ['easy', 'mid', 'hard'] as const), length: pick(random, [10, 25, null]), roster, at: 0, random });
  if (profile === 'travelsLight' && editable(run)) while (run.party.length > 1) run.release(run.party[0].uid, run.updatedAt);
  return { run, clock: run.updatedAt, battles: 0, winRate: pick(random, [1, 0.8, 0.4]), quits: profile === 'quits' };
}

const commands: readonly Command<Climb>[] = [
  {
    name: 'draft',
    weight: 4,
    issue: (climb, random) => {
      const { run } = climb;
      const ids = shuffled(run.offers, random).map((offer) => offer.id);
      const variant = pick(random, ['valid', 'valid', 'short', 'repeated', 'unknown'] as const);
      const offerIds = { valid: ids.slice(0, run.starters), short: ids.slice(0, run.starters - 1), repeated: [ids[0], ...ids.slice(0, run.starters - 1)], unknown: ['ghost', ...ids.slice(1, run.starters)] }[variant];
      const at = tick(climb);
      return {
        label: `draft(${variant})`,
        legal: run.status === 'drafting' && variant === 'valid',
        apply: () => {
          run.draft(offerIds, at);
          return true;
        },
      };
    },
  },
  {
    name: 'chooseRoom',
    weight: 5,
    issue: (climb, random) => {
      const { run } = climb;
      const rooms = run.rooms();
      const room = rooms.length && random() < 0.8 ? pick(random, rooms) : pick(random, ROOM_KINDS);
      const releaseUid = pick(random, [...uids(run), null, 'ghost']);
      const at = tick(climb);
      return {
        label: `chooseRoom(${room}, ${releaseUid})`,
        legal: rooms.includes(room) && (room !== 'deal' || (run.party.length > 1 && uids(run).includes(releaseUid as string))),
        apply: () => {
          run.chooseRoom(room, { at, roster, releaseUid });
          if (run.status === 'resting') assert.equal(run.rerolls, REROLLS_PER_REST, 'a rest stop starts with its reroll');
          return true;
        },
      };
    },
  },
  {
    name: 'enterBattle',
    weight: 5,
    issue: (climb) => {
      const { run } = climb;
      const challengeId = `b${(climb.battles += 1)}`;
      const at = tick(climb);
      return {
        label: `enterBattle(${challengeId})`,
        legal: run.status === 'climbing' && !run.mustChooseRoom,
        apply: () => {
          run.enterBattle(challengeId, at);
          return true;
        },
      };
    },
  },
  {
    name: 'battleFinished',
    weight: 6,
    issue: (climb, random) => {
      const { run } = climb;
      const challengeId = run.challengeId && random() < 0.85 ? run.challengeId : 'stale';
      const won = random() < climb.winRate;
      const at = tick(climb);
      return {
        label: `battleFinished(${challengeId}, ${won})`,
        legal: run.status === 'climbing' && run.challengeId === challengeId,
        apply: () => run.battleFinished(challengeId, won, { at, roster }),
      };
    },
  },
  {
    name: 'takeReward',
    weight: 3,
    issue: (climb, random) => {
      const { run } = climb;
      const reward = run.rewards.length && random() < 0.85 ? pick(random, run.rewards) : null;
      const fitting = run.party.filter((mon) => reward?.fits.includes(mon.uid));
      const mon = fitting.length && random() < 0.8 ? pick(random, fitting) : random() < 0.9 ? pick(random, run.party) : undefined;
      const choice = {
        uid: mon?.uid ?? 'ghost',
        replace: mon ? pick(random, [...mon.moves, null]) : null,
        ability: mon ? pick(random, [...lockedAbilities(mon, reward?.kind === 'patch'), 'not-an-ability', null]) : null,
        nature: pick(random, [NATURE_KEYS[0], NATURE_KEYS[1], 'not-a-nature', null]),
      };
      const at = tick(climb);
      return {
        label: `takeReward(${reward?.kind ?? 'ghost'}, ${choice.uid})`,
        legal: run.status === 'resting' && run.picks > 0 && reward ? undefined : false,
        apply: () => {
          const picks = run.picks;
          run.takeReward(reward?.id ?? 'ghost', choice, { at, roster });
          assert.equal(run.picks, picks - 1, 'a reward spends one pick');
          assert.ok(!run.rewards.some((candidate) => candidate.id === reward?.id), 'a taken reward leaves the table');
          return true;
        },
      };
    },
  },
  {
    name: 'reroll',
    weight: 3,
    issue: (climb) => {
      const { run } = climb;
      const at = tick(climb);
      const rerolls = run.rerolls;
      return {
        label: 'reroll',
        legal: run.status === 'resting' && run.rewards.length > 0 && rerolls > 0,
        apply: () => {
          run.reroll(at);
          assert.equal(run.rerolls, rerolls - 1, 'a reroll spends one of the rest');
          return true;
        },
      };
    },
  },
  {
    name: 'recruit',
    weight: 6,
    issue: (climb, random) => {
      const { run } = climb;
      const offer = run.offers.length && random() < 0.85 ? pick(random, run.offers) : null;
      const releaseUid = pick(random, [...uids(run), null]);
      const at = tick(climb);
      return {
        label: `recruit(${offer?.id ?? 'ghost'}, ${releaseUid})`,
        legal: run.status === 'resting' && !!offer && (run.party.length < PARTY_LIMIT || uids(run).includes(releaseUid as string)),
        apply: () => {
          run.recruit(offer?.id ?? 'ghost', releaseUid, at);
          assert.equal(run.offers.length, 0, 'recruiting takes the offers off the table');
          return true;
        },
      };
    },
  },
  {
    name: 'release',
    weight: 3,
    issue: (climb, random) => {
      const { run } = climb;
      const uid = pick(random, [...uids(run), 'ghost']);
      const at = tick(climb);
      return {
        label: `release(${uid})`,
        legal: editable(run) && run.party.length > 1 && uids(run).includes(uid),
        apply: () => {
          run.release(uid, at);
          return true;
        },
      };
    },
  },
  {
    name: 'edit',
    weight: 2,
    issue: (climb, random) => {
      const { run } = climb;
      const mon = random() < 0.9 ? pick(random, run.party) : undefined;
      const known = shuffled(mon?.known ?? [], random).slice(0, 1 + Math.floor(random() * MOVES_PER_FIGHTER));
      const moves = pick(random, [undefined, known, [], [...known, 'not-a-move'], (mon?.known ?? []).slice(0, MOVES_PER_FIGHTER + 1), [...known.slice(0, 2), ...known.slice(0, 1)]]);
      const ability = pick(random, [undefined, null, ...(mon?.abilities ?? []), 'not-an-ability']);
      const distinct = new Set(moves).size;
      const movesFit = !moves || (distinct >= 1 && distinct <= MOVES_PER_FIGHTER && moves.every((move) => mon?.known.includes(move)));
      const abilityFits = !ability || !!mon?.abilities.includes(ability);
      const at = tick(climb);
      return {
        label: `edit(${mon?.uid ?? 'ghost'}, ${moves?.join('/')}, ${ability})`,
        legal: editable(run) && !!mon && movesFit && abilityFits,
        apply: () => {
          run.edit(mon?.uid ?? 'ghost', { ...(moves ? { moves } : {}), ...(ability !== undefined ? { ability } : {}) }, at);
          return true;
        },
      };
    },
  },
  {
    name: 'holdEvolution',
    weight: 7,
    issue: (climb, random) => {
      const { run } = climb;
      const evolved = (run.lastResult?.growth ?? []).filter((growth) => growth.toSpecies !== growth.fromSpecies).map((growth) => growth.uid);
      const uid = evolved.length && random() < 0.7 ? pick(random, evolved) : pick(random, [...uids(run), 'ghost']);
      const at = tick(climb);
      return {
        label: `holdEvolution(${uid})`,
        legal: editable(run) ? undefined : false,
        apply: () => {
          run.holdEvolution(uid, at);
          assert.notEqual(run.party.find((mon) => mon.uid === uid)?.heldAt, null, 'a stopped evolution stays stopped');
          return true;
        },
      };
    },
  },
  {
    name: 'allowEvolution',
    weight: 3,
    issue: (climb, random) => {
      const { run } = climb;
      const uid = pick(random, [...uids(run), 'ghost']);
      const mon = run.party.find((member) => member.uid === uid);
      const at = tick(climb);
      return {
        label: `allowEvolution(${uid})`,
        legal: editable(run) && mon?.heldAt != null,
        apply: () => {
          run.allowEvolution(uid, at);
          return true;
        },
      };
    },
  },
  {
    name: 'declineRecruits',
    weight: 3,
    issue: (climb) => {
      const { run } = climb;
      const at = tick(climb);
      const picks = run.picks;
      return {
        label: 'declineRecruits',
        legal: run.status === 'resting' && run.offers.length > 0,
        apply: () => {
          run.declineRecruits(at);
          assert.equal(run.offers.length, 0);
          assert.equal(run.picks, picks + 1, 'the recruits turn into one more reward');
          return true;
        },
      };
    },
  },
  {
    name: 'moveOn',
    weight: 2,
    issue: (climb) => {
      const { run } = climb;
      const at = tick(climb);
      return {
        label: 'moveOn',
        legal: run.status === 'resting',
        apply: () => {
          run.moveOn(at);
          return true;
        },
      };
    },
  },
  {
    name: 'abandon',
    weight: 6,
    issue: (climb) => {
      if (!climb.quits) return null;
      const { run } = climb;
      const at = tick(climb);
      return {
        label: 'abandon',
        legal: run.open,
        apply: () => {
          run.abandon(at);
          return true;
        },
      };
    },
  },
];

const machine: Machine<Climb, RunStatus> = {
  seeds: START_STATES * PROFILES.length,
  steps: 40,
  start,
  aggregate: (climb) => climb.run,
  commands,
  edges: {
    draft: ['drafting>climbing'],
    chooseRoom: ['climbing>climbing', 'climbing>resting'],
    enterBattle: ['climbing>climbing'],
    battleFinished: ['climbing>resting', 'climbing>lost', 'climbing>cleared'],
    takeReward: ['resting>resting'],
    reroll: ['resting>resting'],
    recruit: ['resting>resting'],
    release: ['climbing>climbing', 'resting>resting'],
    edit: ['climbing>climbing', 'resting>resting'],
    holdEvolution: ['climbing>climbing', 'resting>resting'],
    allowEvolution: ['climbing>climbing', 'resting>resting'],
    declineRecruits: ['resting>resting'],
    moveOn: ['resting>climbing'],
    abandon: ['drafting>abandoned', 'climbing>abandoned', 'resting>abandoned'],
  },
  terminal: TERMINAL,
  assertInvariants: (climb) => assertTowerRunInvariants(climb.run),
};

test('a tower run walks only the edges of its graph, keeps its party, floors and rewards consistent after every command and never leaves a terminal status', () => {
  const coverage = explore(machine);
  assert.deepEqual([...coverage.refused].sort(), ['abandon', 'allowEvolution', 'battleFinished', 'chooseRoom', 'declineRecruits', 'draft', 'edit', 'enterBattle', 'holdEvolution', 'moveOn', 'recruit', 'release', 'reroll', 'takeReward']);
});
