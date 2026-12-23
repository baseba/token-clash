import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAiTeam } from '../../combat/domain/ai.js';
import { choices, needsAction, validActions } from '../../combat/domain/battle.js';
import { createPreview, pick } from '../../combat/domain/team-preview.js';
import type { SkynetService } from '../../combat/application/skynet.service.js';
import { AppConfig } from '../../platform/config/app-config.js';
import { rng } from '../../shared/domain/random.js';
import type { TrainersService } from '../../trainers/application/trainers.service.js';
import type { ChallengeRepository } from '../domain/arena.repositories.js';
import { Challenge, type Lineup } from '../domain/challenge.js';
import type { ArenaEvents } from './arena-events.js';
import type { ArenaViews } from './arena-views.js';
import type { ClientConnection } from './connection.js';
import { LiveBattleService } from './live-battle.service.js';
import type { LobbyService } from './lobby.service.js';
import { Presence, type BattlePhase, type Room } from './presence.js';
import { frameFor } from './room-frames.js';

const GRACE_MS = 5_000;
const ABSENT_MS = 20_000;

interface Frame {
  type: string;
  duo?: { seats: { name: string; side: number; avatar: string | null; ball: string }[]; owners: number[][]; owing: number[]; away: number[]; autopilot: number[]; surrenders: number[] };
  events?: { type: string }[];
  choices?: { actions: { type: string; to?: number }[] }[];
}

class FakeConnection implements ClientConnection {
  readonly frames: Frame[] = [];
  readonly tourId = null;
  readonly partyId = null;
  open = true;

  constructor(
    readonly trainerId: string,
    readonly roomId: string,
  ) {}

  send(frame: object | string): void {
    this.frames.push(frame as Frame);
  }

  signIn(): void {}

  enterRoom(): boolean {
    return false;
  }

  follow(): boolean {
    return false;
  }

  enterParty(): boolean {
    return false;
  }

  get last(): Frame | undefined {
    return this.frames.at(-1);
  }
}

const team = (seed: string) => buildAiTeam({ difficulty: 'easy', random: rng(seed) });

type Kind = 'duo' | 'duoAgainstAi' | 'doubles';

function lineupOf(kind: Kind): Lineup {
  if (kind === 'doubles') return { format: 'doubles' };
  return { format: 'duo', hostPartner: { id: 'caro', name: 'Caro', team: team('caro-a') }, guestPartner: kind === 'duo' ? { id: 'dani', name: 'Dani', team: team('dani') } : null };
}

function duoWorld({ kind = 'duo', present = ['ana', 'beto', 'caro', 'dani'], seed = `live-${kind}` }: { kind?: Kind; present?: string[]; seed?: string } = {}) {
  const againstAi = kind === 'duoAgainstAi';
  const lineup = lineupOf(kind);
  const challenge = againstAi
    ? Challenge.againstAi({ id: 'duo-ai', host: { id: 'ana', name: 'Ana' }, hostTeam: team('ana'), ai: { id: 'ai:easy', level: 'easy' }, aiTeam: team('ai'), mode: 'team', lineup, at: 1 })
    : Challenge.queued({ id: 'duo', home: { id: 'ana', name: 'Ana', team: team('ana') }, away: { id: 'beto', name: 'Beto', team: team('beto') }, lineup, at: 1 });
  mock.method(Math, 'random', rng(seed));
  const presence = new Presence();
  const room = presence.room(challenge);
  const sockets = new Map(present.map((id) => [id, new FakeConnection(id, challenge.id)]));
  for (const ws of sockets.values()) room.sockets.add(ws);
  const finished: (number | null)[] = [];
  const battles = new LiveBattleService(
    AppConfig.fromEnv({ SEAT_GRACE_MS: String(GRACE_MS), ABSENT_MS: String(ABSENT_MS) }),
    { save: () => {} } as unknown as ChallengeRepository,
    { recordRankedResult: () => {} } as unknown as TrainersService,
    presence,
    { matchFinished: ({ winnerSide }: { winnerSide: number | null }) => finished.push(winnerSide) } as unknown as ArenaEvents,
    {} as unknown as SkynetService,
    { notify: () => {} } as unknown as LobbyService,
    { avatarOf: () => 'avatar', frameOf: () => null, ballOf: () => 'pb' } as unknown as ArenaViews,
  );
  const seats = challenge.seats();
  const preview = createPreview({ picks: 2, sides: seats.map((seat) => ({ trainerId: seat.id, name: seat.name, entries: seat.team, side: seat.side, needed: seats.filter((other) => other.side === seat.side).length > 1 ? 2 : 4 })) });
  seats.forEach((_, index) => pick(preview, index, preview.sides[index].needed === 4 ? [0, 1, 2, 3] : [0, 1]));
  battles.start(room, preview);
  const phase = room.phase as BattlePhase;
  const act = (id: string) => {
    const ws = sockets.get(id);
    const seat = phase.battle.seats.findIndex((one) => one.trainerId === id);
    if (ws && needsAction(phase.battle, seat)) battles.act(ws, [validActions(phase.battle, seat).find((action) => action.type === 'move') ?? null]);
  };
  const leave = (id: string) => {
    const ws = sockets.get(id);
    if (!ws) return;
    ws.open = false;
    room.sockets.delete(ws);
    battles.seatLeft(room, id);
  };
  return { battles, room: room as Room, phase, sockets, finished, act, leave };
}

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }));
afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});

test('each duo player owes one order for their own slot, and their bench holds only their own Pokémon', () => {
  const world = duoWorld();
  const { battle } = world.phase;
  battle.seats.forEach((_, seat) => {
    const owed = choices(battle, seat);
    assert.equal(owed.length, 1);
    assert.deepEqual(owed[0].at, { side: battle.seats[seat].side, slot: seat < 2 ? 0 : 1 });
    const side = battle.sides[battle.seats[seat].side];
    for (const action of owed[0].actions) if (action.type === 'switch') assert.equal(side.team[action.to].seat, seat);
  });
  const frame = world.sockets.get('ana')?.last;
  assert.deepEqual(frame?.duo?.seats.map(({ name, side }) => ({ name, side })), [{ name: 'Ana', side: 0 }, { name: 'Beto', side: 1 }, { name: 'Caro', side: 0 }, { name: 'Dani', side: 1 }]);
  assert.deepEqual(frame?.duo?.seats.map(({ avatar, ball }) => ({ avatar, ball })), battle.seats.map(({ avatar, ball }) => ({ avatar, ball })), 'each seat carries its own trainer and Poké Ball');
  assert.deepEqual(frame?.duo?.owners, [[0, 0, 2, 2], [1, 1, 3, 3]]);
  assert.deepEqual(frame?.duo?.owing, [0, 1, 2, 3]);
  world.battles.onModuleDestroy();
});

test('a partner gone for the grace goes on autopilot and the turn resolves without them', () => {
  const world = duoWorld({ present: ['ana', 'beto', 'dani'] });
  for (const id of ['ana', 'beto', 'dani']) world.act(id);
  assert.equal(world.phase.battle.turn, 1, 'the absent partner still owes within the grace');
  mock.timers.tick(GRACE_MS);
  assert.deepEqual([...world.phase.autopilot], [2]);
  assert.equal(world.phase.battle.turn, 2, 'the autopilot played the slot at once');
  assert.deepEqual(world.sockets.get('ana')?.frames.findLast((frame) => frame.duo)?.duo?.autopilot, [2]);
  world.battles.onModuleDestroy();
});

test('a partner who comes back takes the slot back from the next choice', () => {
  const world = duoWorld();
  world.leave('caro');
  mock.timers.tick(GRACE_MS);
  assert.deepEqual([...world.phase.autopilot], [2]);
  world.battles.seatBack(world.room, 'caro');
  assert.deepEqual([...world.phase.autopilot], []);
  for (const id of ['ana', 'beto', 'dani']) world.act(id);
  assert.deepEqual([world.phase.battle.turn, world.phase.battle.phase], [2, 'choose']);
  assert.equal(needsAction(world.phase.battle, 2), true, 'the slot waits for its player again');
  world.battles.onModuleDestroy();
});

test('a blink shorter than the grace never starts the autopilot', () => {
  const world = duoWorld();
  world.leave('caro');
  mock.timers.tick(GRACE_MS - 1);
  world.battles.seatBack(world.room, 'caro');
  mock.timers.tick(GRACE_MS);
  assert.deepEqual([...world.phase.autopilot], []);
  world.battles.onModuleDestroy();
});

test('a duo surrender is a vote: one partner alone does not lose the battle, both do', () => {
  const world = duoWorld();
  const ana = world.sockets.get('ana');
  const caro = world.sockets.get('caro');
  if (!ana || !caro) throw new Error('missing sockets');
  world.battles.surrender(ana);
  assert.equal(world.phase.battle.status, 'active');
  assert.deepEqual(caro.last?.duo?.surrenders, [0]);
  world.battles.surrender(caro);
  assert.equal(world.phase.battle.status, 'finished');
  assert.deepEqual(world.finished, [1]);
  const finalDuo = world.room.challenge.final?.duo as Frame['duo'];
  assert.deepEqual(finalDuo?.seats.map(({ name, side }) => ({ name, side })), [{ name: 'Ana', side: 0 }, { name: 'Beto', side: 1 }, { name: 'Caro', side: 0 }, { name: 'Dani', side: 1 }], 'a finished duo keeps both trainers of each side');
  world.battles.onModuleDestroy();
});

test('a surrender settles at once when the partner is on autopilot, and a vote standing when the autopilot starts settles too', () => {
  const absent = duoWorld({ present: ['ana', 'beto', 'dani'] });
  mock.timers.tick(GRACE_MS);
  const ana = absent.sockets.get('ana');
  if (!ana) throw new Error('missing socket');
  absent.battles.surrender(ana);
  assert.deepEqual([absent.phase.battle.status, absent.finished], ['finished', [1]]);
  absent.battles.onModuleDestroy();

  const voted = duoWorld();
  const caro = voted.sockets.get('caro');
  if (!caro) throw new Error('missing socket');
  voted.battles.surrender(caro);
  voted.leave('ana');
  mock.timers.tick(GRACE_MS);
  assert.deepEqual([voted.phase.battle.status, voted.finished], ['finished', [1]]);
  voted.battles.onModuleDestroy();
});

test('a side whose two partners are both on autopilot forfeits after the absent limit', () => {
  const world = duoWorld({ present: ['beto', 'dani'] });
  mock.timers.tick(GRACE_MS);
  assert.deepEqual([...world.phase.autopilot].sort(), [0, 2]);
  assert.deepEqual([world.phase.battle.status, world.phase.battle.turn], ['active', 1], 'the rivals still have to choose');
  mock.timers.tick(ABSENT_MS);
  assert.deepEqual([world.phase.battle.status, world.finished], ['finished', [1]]);
  world.battles.onModuleDestroy();
});

test('in a duo battle against the AI the AI holds its side alone with four and plays both slots', () => {
  const world = duoWorld({ kind: 'duoAgainstAi' });
  const { battle } = world.phase;
  assert.deepEqual(battle.sides.map((side) => side.team.length), [4, 4]);
  assert.deepEqual(battle.sides[1].slots.map((slot) => slot.seat), [1, 1]);
  assert.equal(needsAction(battle, 1), false, 'the AI already chose');
  const before = battle.turn;
  for (const id of ['ana', 'caro']) world.act(id);
  assert.equal(battle.status === 'finished' || battle.turn > before, true);
  world.battles.onModuleDestroy();
});

test('a person alone on their side surrenders at once and never goes on autopilot', () => {
  const world = duoWorld({ kind: 'doubles', present: ['ana'] });
  mock.timers.tick(GRACE_MS);
  assert.deepEqual([...world.phase.autopilot], []);
  const ana = world.sockets.get('ana');
  if (!ana) throw new Error('missing socket');
  world.battles.surrender(ana);
  assert.equal(world.phase.battle.status, 'finished');
  world.battles.onModuleDestroy();
});

test('the turn an autopilot resolves reaches everyone, even when the AI must send a replacement right after', () => {
  for (const seed of ['seed-2', 'seed-5', 'seed-8']) {
    const world = duoWorld({ kind: 'duoAgainstAi', seed });
    const { battle } = world.phase;
    const caro = world.sockets.get('caro');
    if (!caro) throw new Error('missing socket');
    world.act('caro');
    for (const slot of battle.sides[1].slots) battle.sides[1].team[slot.fighter].hp = 1;
    world.leave('ana');
    const heard = caro.frames.length;
    mock.timers.tick(GRACE_MS);
    const resolved = caro.frames.slice(heard).filter((frame) => frame.events).map((frame) => frame.events?.map((event) => event.type) ?? []);
    assert.equal(battle.sides[1].team.some((fighter) => fighter.hp <= 0), true, `${seed}: the AI lost a Pokémon and had to replace it`);
    assert.equal(resolved[0]?.includes('move'), true, `${seed}: the attacks of the turn reached the partner`);
    assert.equal(resolved.length >= 2, true, `${seed}: the replacement came in a frame of its own`);
    world.battles.onModuleDestroy();
    mock.restoreAll();
  }
});

test('a surrender vote lasts only until the turn resolves, so a later drop does not forfeit the battle', () => {
  const world = duoWorld();
  const ana = world.sockets.get('ana');
  if (!ana) throw new Error('missing socket');
  world.battles.surrender(ana);
  for (const id of ['ana', 'beto', 'caro', 'dani']) world.act(id);
  assert.deepEqual([world.phase.battle.turn, [...world.phase.surrenders]], [2, []]);
  assert.deepEqual(ana.frames.findLast((frame) => frame.events)?.duo?.surrenders, []);
  world.leave('caro');
  mock.timers.tick(GRACE_MS);
  assert.deepEqual([...world.phase.autopilot], [2]);
  assert.deepEqual([world.phase.battle.status, world.finished], ['active', []]);
  world.battles.onModuleDestroy();
});

test('a partner who loses the connection shows as away for the grace, before the autopilot takes over', () => {
  const world = duoWorld();
  const ana = world.sockets.get('ana');
  if (!ana) throw new Error('missing socket');
  const awayIn = () => (frameFor(world.room, ana, { type: 'presence' }).duo as Frame['duo'])?.away;
  assert.deepEqual(awayIn(), []);
  world.leave('caro');
  assert.deepEqual(awayIn(), [2]);
  world.battles.seatBack(world.room, 'caro');
  assert.deepEqual(awayIn(), []);
  world.battles.onModuleDestroy();
});

test('an abandoned side forfeits only after the absent limit of its latest abandonment, not one its partners came back from', () => {
  const world = duoWorld({ present: ['beto', 'dani'] });
  mock.timers.tick(GRACE_MS);
  assert.deepEqual([...world.phase.autopilot].sort(), [0, 2]);
  mock.timers.tick(1_000);
  for (const id of ['ana', 'caro']) world.battles.seatBack(world.room, id);
  for (const id of ['ana', 'caro']) world.battles.seatLeft(world.room, id);
  mock.timers.tick(GRACE_MS);
  assert.deepEqual([...world.phase.autopilot].sort(), [0, 2]);
  mock.timers.tick(ABSENT_MS - GRACE_MS - 1_000);
  assert.deepEqual([world.phase.battle.status, world.finished], ['active', []], 'the first abandonment ended when they came back');
  mock.timers.tick(GRACE_MS + 1_000);
  assert.deepEqual([world.phase.battle.status, world.finished], ['finished', [1]]);
  world.battles.onModuleDestroy();
});
