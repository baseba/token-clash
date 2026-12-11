import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import type { AiLevel } from '../../combat/domain/ai.js';
import { PROJECT_ROOT } from '../../shared/paths.js';
import { ROOM_KINDS, TWIST_KEYS, type TwistKey } from '../../catalog/domain/tower-cast.js';
import { floorAt, floorKind, roomsAt, type Rolls } from './floors.js';

const SNAPSHOT = join(PROJECT_ROOT, 'src', 'tower', 'domain', 'floors.climbs.snapshot.txt');
const LOGS = join(PROJECT_ROOT, 'dist', 'climbs');
const DIFFICULTIES: readonly AiLevel[] = ['easy', 'mid', 'hard', 'veryhard', 'skynet'];
const LENGTHS: readonly (number | null)[] = [10, 25, 50, null];
const RUMOURS: readonly (TwistKey | null)[] = [null, ...TWIST_KEYS];
const ENDLESS_FLOORS = 60;
const CLIMB_COUNT = 30;

interface Climb {
  seed: string;
  length: number | null;
  difficulty: AiLevel;
  twist: TwistKey | null;
  rolls: Rolls;
}

const CLIMBS: readonly Climb[] = Array.from({ length: CLIMB_COUNT }, (_, index) => ({
  seed: `climb${index}`,
  length: LENGTHS[index % LENGTHS.length],
  difficulty: DIFFICULTIES[index % DIFFICULTIES.length],
  twist: RUMOURS[index % RUMOURS.length],
  rolls: index % 3 === 0 ? { 2: '1', 7: '3', 12: '1' } : {},
}));

const sortedKeys = (_key: string, value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)))
    : value;
const canonical = (value: unknown): string => JSON.stringify(value, sortedKeys);
const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

function climb({ seed, length, difficulty, twist, rolls }: Climb): string[] {
  const lines = [`# ${seed}: ${length ?? 'endless'} floors, ${difficulty}, ${twist ?? 'no rumour'}`];
  for (let floor = 1; floor <= (length ?? ENDLESS_FLOORS); floor++) {
    const detourAt = floor % 4 === 0 ? floor - 1 : null;
    lines.push(`${floor} ways ${roomsAt(floor, length, seed, rolls, twist, detourAt).join(',')}`);
    const rooms = floorKind(floor, length) === 'trainer' ? ROOM_KINDS : [null];
    for (const room of rooms) lines.push(`${floor} ${room ?? 'boss'} ${canonical(floorAt(floor, length, difficulty, seed, room, rolls, twist))}`);
  }
  return lines;
}

function writeLogs(logs: ReadonlyMap<string, string[]>): void {
  mkdirSync(LOGS, { recursive: true });
  for (const [seed, lines] of logs) writeFileSync(join(LOGS, `${seed}.txt`), lines.join('\n') + '\n');
}

test('a seed always builds the same climb, so a run in progress keeps its floors across deploys', () => {
  const logs = new Map(CLIMBS.map((entry) => [entry.seed, climb(entry)]));
  const actual = [...logs].map(([seed, lines]) => `${seed} ${sha256(lines.join('\n'))} ${lines[0].slice(2)}`).join('\n') + '\n';
  if (process.env.UPDATE_SNAPSHOTS) writeFileSync(SNAPSHOT, actual);
  if (process.env.CLIMB_LOGS) writeLogs(logs);
  const expected = readFileSync(SNAPSHOT, 'utf8');
  if (actual === expected) return;
  writeLogs(logs);
  const before = new Set(expected.split('\n'));
  const changed = actual.split('\n').filter((line) => line && !before.has(line)).map((line) => line.split(' ')[0]);
  assert.fail(
    `Climbs that build differently: ${changed.join(', ')}. Their floors are in dist/climbs/.\n` +
      'Compare with CLIMB_LOGS=1 on main. If the tower changed on purpose, run UPDATE_SNAPSHOTS=1 npm test.',
  );
});
