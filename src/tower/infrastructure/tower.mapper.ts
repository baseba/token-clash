import type { AiLevel } from '../../combat/domain/ai.js';
import type { RoomKind, TwistKey } from '../../catalog/domain/tower-cast.js';
import { TowerRun, type RunPhase, type RunStatus } from '../domain/tower-run.js';
import type { towerRuns, TowerRunRow } from './tower.schema.js';

function present<T>(row: TowerRunRow, field: string, value: T | null): T {
  if (value === null) throw new Error(`The ${row.status} tower run ${row.id} has no ${field}.`);
  return value;
}

function phaseOf(row: TowerRunRow): RunPhase {
  const status = row.status as RunStatus;
  const room = (row.room as RoomKind | null) ?? null;
  const lastResult = row.lastResult ?? null;
  const finishedAt = () => present(row, 'finishedAt', row.finishedAt ?? null);
  switch (status) {
    case 'drafting':
      return { status };
    case 'climbing':
      return { status, room, challengeId: row.challengeId ?? null, lastResult };
    case 'resting':
      return { status, lastResult: present(row, 'lastResult', lastResult) };
    case 'lost':
      return { status, room, lastResult: present(row, 'lastResult', lastResult), finishedAt: finishedAt() };
    case 'cleared':
      return { status, lastResult: present(row, 'lastResult', lastResult), finishedAt: finishedAt() };
    case 'abandoned':
      return { status, room, lastResult, finishedAt: finishedAt() };
  }
  throw new Error(`The tower run ${row.id} has the unknown status ${row.status}.`);
}

function phaseColumns(phase: RunPhase) {
  return {
    status: phase.status,
    room: 'room' in phase ? phase.room : null,
    challengeId: 'challengeId' in phase ? phase.challengeId : null,
    lastResult: 'lastResult' in phase ? phase.lastResult : null,
    finishedAt: 'finishedAt' in phase ? phase.finishedAt : null,
  };
}

export function towerRunToDomain(row: TowerRunRow): TowerRun {
  return TowerRun.restore({
    id: row.id,
    trainerId: row.trainerId,
    difficulty: row.difficulty as AiLevel,
    length: row.length ?? null,
    seed: row.seed,
    phase: phaseOf(row),
    floor: row.floor,
    party: row.party.map((mon) => ({ ...mon, evs: mon.evs ?? { hp: 0, atk: 0, def: 0, satk: 0, sdef: 0, spd: 0 }, broughtIvs: mon.broughtIvs ?? mon.entry.ivs })),
    offers: row.offers,
    rewards: row.rewards,
    offered: row.offered,
    taught: row.taught,
    picks: row.picks,
    rerolls: row.rerolls,
    rolls: row.rolls ?? {},
    log: row.log ?? [],
    detourAt: row.detourAt ?? row.restedAt ?? null,
    twist: (row.twist as TwistKey | null) ?? null,
    cleared: row.cleared,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

export function towerRunToRow(run: TowerRun): typeof towerRuns.$inferInsert {
  const phase = phaseColumns(run.phase);
  return {
    id: run.id,
    trainerId: run.trainerId,
    difficulty: run.difficulty,
    length: run.length,
    seed: run.seed,
    status: phase.status,
    floor: run.floor,
    party: run.party,
    offers: run.offers,
    rewards: run.rewards,
    offered: run.offered,
    taught: run.taught,
    room: phase.room,
    picks: run.picks,
    rerolls: run.rerolls,
    rolls: run.rolls,
    log: run.log,
    detourAt: run.detourAt,
    twist: run.twist,
    challengeId: phase.challengeId,
    lastResult: phase.lastResult,
    cleared: run.cleared,
    createdAt: run.createdAt,
    updatedAt: run.updatedAt,
    finishedAt: phase.finishedAt,
  };
}
