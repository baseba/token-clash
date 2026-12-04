import assert from 'node:assert/strict';
import { DomainError } from '../src/shared/domain/errors.js';
import { rng, type Random } from '../src/shared/domain/random.js';

export interface Move {
  label: string;
  legal?: boolean;
  apply(): boolean;
}

export interface Command<World> {
  name: string;
  weight: number;
  issue(world: World, random: Random): Move | null;
}

export interface Machine<World, Status extends string> {
  seeds: number;
  steps: number;
  start(random: Random, seed: number): World;
  aggregate(world: World): { status: Status };
  commands: readonly Command<World>[];
  edges: Readonly<Record<string, readonly `${Status}>${Status}`[]>>;
  terminal: readonly Status[];
  assertInvariants(world: World): void;
}

export interface Coverage {
  edges: Set<string>;
  refused: Set<string>;
}

export const pick = <T>(random: Random, items: readonly T[]): T => items[Math.floor(random() * items.length)];

const snapshot = (aggregate: object): string => JSON.stringify(aggregate);

function weighted<World>(random: Random, commands: readonly Command<World>[]): Command<World> {
  const total = commands.reduce((sum, command) => sum + command.weight, 0);
  let roll = random() * total;
  for (const command of commands) {
    roll -= command.weight;
    if (roll < 0) return command;
  }
  return commands[commands.length - 1];
}

function accepted(move: Move): boolean {
  try {
    return move.apply();
  } catch (error) {
    if (error instanceof DomainError) return false;
    throw error;
  }
}

function step<World, Status extends string>(machine: Machine<World, Status>, world: World, command: Command<World>, move: Move, coverage: Coverage): void {
  const before = machine.aggregate(world);
  const from = before.status;
  const frozen = snapshot(before);
  const ok = accepted(move);
  const after = machine.aggregate(world);
  if (move.legal !== undefined) assert.equal(ok, move.legal, `${move.label} should be ${move.legal ? 'accepted' : 'refused'} while ${from}`);
  if (!ok) {
    const now = snapshot(after);
    if (now !== frozen) assert.deepEqual(JSON.parse(now), JSON.parse(frozen), `a refused ${move.label} must leave the aggregate untouched`);
    coverage.refused.add(command.name);
  } else {
    assert.ok(!machine.terminal.includes(from), `${move.label} changed a ${from} aggregate, which is terminal`);
    const edge = `${from}>${after.status}`;
    assert.ok((machine.edges[command.name] as readonly string[]).includes(edge), `${move.label} took the edge ${edge}, which the graph does not have`);
    coverage.edges.add(`${command.name}:${edge}`);
  }
  machine.assertInvariants(world);
}

export function explore<World, Status extends string>(machine: Machine<World, Status>): Coverage {
  const coverage: Coverage = { edges: new Set(), refused: new Set() };
  for (const [name, edges] of Object.entries(machine.edges))
    for (const edge of edges) assert.ok(!machine.terminal.some((status) => edge.startsWith(`${status}>`)), `${name} leaves the terminal edge ${edge}`);
  for (let seed = 1; seed <= machine.seeds; seed++) {
    const random = rng(seed);
    const world = machine.start(random, seed);
    const trace: string[] = [];
    try {
      machine.assertInvariants(world);
      for (let i = 0; i < machine.steps; i++) {
        const command = weighted(random, machine.commands);
        const move = command.issue(world, random);
        if (!move) continue;
        trace.push(move.label);
        step(machine, world, command, move, coverage);
      }
    } catch (error) {
      if (error instanceof Error) error.message = `seed ${seed} after [${trace.join(', ')}]: ${error.message}`;
      throw error;
    }
  }
  const missing = Object.entries(machine.edges).flatMap(([name, edges]) => edges.map((edge) => `${name}:${edge}`)).filter((edge) => !coverage.edges.has(edge));
  assert.deepEqual(missing, [], 'every edge of the graph is walked by some seed');
  return coverage;
}
