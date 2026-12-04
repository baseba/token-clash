import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { rng } from '../../shared/domain/random.js';
import { PROJECT_ROOT } from '../../shared/paths.js';
import { type BattleSideInput, createBattle, needsAction, publicState, submit, viewEvents } from './battle.js';
import { aiPicks, buildAiTeam, chooseOrder } from './ai.js';
import { chosenEntries, createPreview, pick, previewView } from './team-preview.js';

const SNAPSHOT = join(PROJECT_ROOT, 'src', 'combat', 'domain', 'battle.doubles-replays.snapshot.txt');
const LOGS = join(PROJECT_ROOT, 'dist', 'doubles-replays');
const LEVELS = ['easy', 'mid', 'hard', 'veryhard'] as const;
const SOLO_PICKS = 4;
const DUO_PICKS = 2;

const sortedKeys = (_key: string, value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
    : value;
const canonical = (value: unknown): string => JSON.stringify(value, sortedKeys);
const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');
const digest = (view: unknown): string => sha256(canonical(view));

function replay(seed: number): string[] {
  const duo = seed % 4 === 3;
  const seats = duo ? 4 : 2;
  const level = (seat: number) => LEVELS[(seed + seat) % LEVELS.length];
  const teams = Array.from({ length: seats }, (_, seat) => buildAiTeam({ difficulty: level(seat), random: rng(`team-${seed}-${seat}`) }));
  const trainers = teams.map((entries, seat) => ({ trainerId: `ai:${level(seat)}#${seat}`, name: `Seat ${seat}`, entries }));
  const count = duo ? DUO_PICKS : SOLO_PICKS;
  const preview = createPreview({ sides: trainers, picks: count });
  teams.forEach((own, seat) => pick(preview, seat, aiPicks({ difficulty: level(seat), own, random: rng(`picks-${seed}-${seat}`), count })));
  const sides = [0, 1].map((side): BattleSideInput => ({
    ...trainers[side],
    entries: chosenEntries(preview, side),
    ...(duo ? { partner: { ...trainers[side + 2], entries: chosenEntries(preview, side + 2) } } : {}),
  }));
  const battle = createBattle({ id: `doubles-${seed}`, slots: 2, random: rng(seed), sides });
  const pickers = Array.from({ length: seats }, (_, seat) => rng(`orders-${seed}-${seat}`));
  const lines = [`# doubles ${seed}: ${Array.from({ length: seats }, (_, seat) => level(seat)).join(' ')}`, `preview ${digest(previewView(preview, 0))}`];
  for (const event of battle.intro) lines.push(`intro ${canonical(event)}`);
  let submits = 0;
  while (battle.status === 'active' && submits++ < 2000) {
    for (let seat = 0; seat < seats; seat++) {
      if (battle.status !== 'active' || !needsAction(battle, seat)) continue;
      const order = chooseOrder(battle, seat, level(seat), pickers[seat]);
      lines.push(`turn ${battle.turn} seat ${seat} ${canonical(order)}`);
      const events = submit(battle, seat, ...order) ?? [];
      for (const event of events) lines.push(`event ${canonical(event)}`);
      if (events.length) lines.push(`seen by 1 ${digest(viewEvents(events, 1))}`);
    }
    if (battle.turn === 3) lines.push(`state for 0 ${digest(publicState(battle, 0))}`);
  }
  lines.push(`final ${digest(publicState(battle, null))}`);
  return lines;
}

function writeLogs(logs: Map<number, string[]>): void {
  mkdirSync(LOGS, { recursive: true });
  for (const [seed, lines] of logs) writeFileSync(join(LOGS, `${seed}.txt`), lines.join('\n') + '\n');
}

test('seeded AI doubles battles replay exactly as recorded', () => {
  const logs = new Map<number, string[]>();
  for (let seed = 1; seed <= 20; seed++) logs.set(seed, replay(seed));
  const actual = [...logs].map(([seed, lines]) => `${seed} ${sha256(lines.join('\n'))} ${lines[0].slice(2)}`).join('\n') + '\n';
  if (process.env.UPDATE_SNAPSHOTS) writeFileSync(SNAPSHOT, actual);
  if (process.env.REPLAY_LOGS) writeLogs(logs);
  const expected = readFileSync(SNAPSHOT, 'utf8');
  if (actual === expected) return;
  writeLogs(logs);
  const before = new Set(expected.split('\n'));
  const changed = actual.split('\n').filter((line) => line && !before.has(line)).map((line) => line.split(' ')[0]);
  assert.fail(
    `Doubles battles that replay differently: ${changed.join(', ')}. Their logs are in dist/doubles-replays/.\n` +
      'Compare with REPLAY_LOGS=1 on main. If the engine changed on purpose, run UPDATE_SNAPSHOTS=1 npm test.',
  );
});
