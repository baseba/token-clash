import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import type { SkynetService } from '../../combat/application/skynet.service.js';
import type { RosterEntry } from '../../catalog/domain/roster-entry.js';
import { AppConfig } from '../../platform/config/app-config.js';
import type { AccountsService } from '../../trainers/application/accounts.service.js';
import type { TrainersService } from '../../trainers/application/trainers.service.js';
import type { Trainer } from '../../trainers/domain/trainer.js';
import type { Challenge } from '../domain/challenge.js';
import type { ChallengeRepository } from '../domain/arena.repositories.js';
import type { ClientConnection } from './connection.js';
import type { ArenaViews } from './arena-views.js';
import type { DuelService, TableSeat } from './duel.service.js';
import { QueueService } from './queue.service.js';

const GRACE_MS = 30_000;

interface Frame {
  type: string;
  action?: string;
  error?: string;
  party?: { state: { kind: string; room?: string } };
}

class FakeConnection implements ClientConnection {
  readonly frames: Frame[] = [];
  readonly roomId = null;
  readonly tourId = null;
  open = true;
  #trainerId: string | null = null;
  #partyId: string | null = null;

  get trainerId(): string | null {
    return this.#trainerId;
  }

  get partyId(): string | null {
    return this.#partyId;
  }

  send(frame: object | string): void {
    this.frames.push(frame as Frame);
  }

  signIn(trainer: { readonly id: string } | undefined): void {
    this.#trainerId ??= trainer?.id ?? null;
  }

  enterRoom(): boolean {
    return false;
  }

  follow(): boolean {
    return false;
  }

  enterParty(partyId: string): boolean {
    if (this.#partyId) return false;
    this.#partyId = partyId;
    return true;
  }

  get lastState(): { kind: string; room?: string } | undefined {
    return this.frames.findLast((frame) => frame.party)?.party?.state;
  }
}

function queueWorld() {
  const teams = new Map<string, number>();
  const started: string[][] = [];
  const failures: Error[] = [];
  const aiStarts: string[][] = [];
  const finished = new Map<string, { id: string; side: number }[]>();
  const team = (id: string): RosterEntry[] => Array.from({ length: teams.get(id) ?? 4 }, () => ({}) as RosterEntry);
  const trainer = (id: string) => ({ id, name: id, get roster() { return team(id); }, teamSnapshot: () => team(id) }) as unknown as Trainer;
  const queue = new QueueService(
    AppConfig.fromEnv({ SEAT_GRACE_MS: String(GRACE_MS) }),
    { authenticate: (token: string) => ({ id: token }) } as unknown as AccountsService,
    { byId: (id: string) => trainer(id) } as unknown as TrainersService,
    {
      startQueued: ({ home, away }: { home: Trainer; away: Trainer }) => {
        const failure = failures.shift();
        if (failure) throw failure;
        started.push([home.id, away.id]);
        return { id: `room-${started.length}` };
      },
      startTable: ({ seats }: { seats: TableSeat[] }) => {
        const failure = failures.shift();
        if (failure) throw failure;
        started.push(seats.map((seat) => ('trainer' in seat ? seat.trainer.id : seat.id)));
        return { id: `room-${started.length}` };
      },
      startAgainstAi: (leader: Trainer) => {
        aiStarts.push([leader.id]);
        return { id: 'ai-room' };
      },
    } as unknown as DuelService,
    { assertOffered: () => {} } as unknown as SkynetService,
    { findById: (id: string) => (finished.has(id) ? ({ seats: () => finished.get(id) }) as unknown as Challenge : undefined) } as unknown as ChallengeRepository,
    { avatarOf: () => 'red', frameOf: () => null } as unknown as ArenaViews,
  );
  const connect = (partyId: string, trainerId: string) => {
    const ws = new FakeConnection();
    queue.enter(ws, partyId, trainerId);
    return ws;
  };
  const searching = (trainerId: string) => {
    const party = queue.open(trainer(trainerId), { format: 'doubles' });
    const ws = connect(party.id, trainerId);
    queue.search(ws);
    return { partyId: party.id, ws };
  };
  const blink = (ws: FakeConnection) => {
    ws.open = false;
    queue.left(ws);
  };
  const table = (leaderId: string, options: { partner?: 'friend' | 'random'; mode?: 'team' | 'random' } = {}) => {
    const party = queue.open(trainer(leaderId), { format: 'duo', ...options });
    return { partyId: party.id, leader: connect(party.id, leaderId) };
  };
  return { queue, teams, started, failures, aiStarts, finished, trainer, connect, searching, blink, table };
}

const refusals = (ws: FakeConnection) => ws.frames.filter((frame) => frame.type === 'party-refused').map((frame) => [frame.action, frame.error]);

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }));
afterEach(() => mock.timers.reset());

test('a leader whose socket died as the match was made finds the battle on coming back within the grace', () => {
  const world = queueWorld();
  const ana = world.searching('ana');
  ana.ws.open = false;
  const beto = world.searching('beto');
  assert.deepEqual(beto.ws.lastState, { kind: 'matched', room: 'room-1' });
  assert.equal(ana.ws.frames.filter((frame) => frame.party?.state.kind === 'matched').length, 0, 'the dead socket heard nothing');
  world.queue.left(ana.ws);
  mock.timers.tick(GRACE_MS - 1);
  const back = world.connect(ana.partyId, 'ana');
  assert.deepEqual(back.lastState, { kind: 'matched', room: 'room-1' });
  world.queue.onModuleDestroy();
});

test('a matched party is forgotten once its leader has been gone for the whole grace', () => {
  const world = queueWorld();
  const ana = world.searching('ana');
  world.searching('beto');
  world.blink(ana.ws);
  mock.timers.tick(GRACE_MS);
  assert.deepEqual(world.connect(ana.partyId, 'ana').frames, [{ type: 'gone' }]);
  world.queue.onModuleDestroy();
});

test('a blink just before the grace from opening runs out does not close the party: the grace counts from the last leave', () => {
  const world = queueWorld();
  const ana = world.searching('ana');
  mock.timers.tick(GRACE_MS - 500);
  world.blink(ana.ws);
  mock.timers.tick(500);
  const back = world.connect(ana.partyId, 'ana');
  assert.deepEqual(back.lastState, { kind: 'gathering' });
  world.blink(back);
  mock.timers.tick(GRACE_MS - 1);
  const again = world.connect(ana.partyId, 'ana');
  assert.deepEqual(again.lastState, { kind: 'gathering' });
  world.blink(again);
  mock.timers.tick(GRACE_MS - 1);
  world.connect(ana.partyId, 'ana');
  mock.timers.tick(GRACE_MS * 2);
  assert.deepEqual(world.connect(ana.partyId, 'ana').lastState, { kind: 'gathering' }, 'a leader still on the page keeps the party');
  world.queue.onModuleDestroy();
});

test('a party whose page never connects closes after the grace', () => {
  const world = queueWorld();
  const party = world.queue.open({ id: 'ana', name: 'ana', teamSnapshot: () => [{}, {}] } as unknown as Trainer, { format: 'doubles' });
  mock.timers.tick(GRACE_MS);
  assert.deepEqual(world.connect(party.id, 'ana').frames, [{ type: 'gone' }]);
  world.queue.onModuleDestroy();
});

test('a leader whose socket closes while searching stops searching: the next searcher waits, and the party closes after the grace', () => {
  const world = queueWorld();
  const ana = world.searching('ana');
  world.blink(ana.ws);
  const beto = world.searching('beto');
  assert.deepEqual(world.started, []);
  assert.deepEqual(beto.ws.lastState?.kind, 'searching');
  mock.timers.tick(GRACE_MS);
  assert.deepEqual(world.connect(ana.partyId, 'ana').frames, [{ type: 'gone' }]);
  assert.deepEqual(world.started, []);
  world.queue.onModuleDestroy();
});

test('a leader who comes back and searches again meets the next searcher', () => {
  const world = queueWorld();
  const ana = world.searching('ana');
  world.blink(ana.ws);
  const beto = world.searching('beto');
  const back = world.connect(ana.partyId, 'ana');
  assert.deepEqual(back.lastState, { kind: 'gathering' });
  mock.timers.tick(1_000);
  world.queue.search(back);
  assert.deepEqual(world.started, [['beto', 'ana']]);
  assert.deepEqual([back.lastState, beto.ws.lastState], [{ kind: 'matched', room: 'room-1' }, { kind: 'matched', room: 'room-1' }]);
  world.queue.onModuleDestroy();
});

test('a leader who left the queue page for the battle and reloads it is sent to the same room', () => {
  const world = queueWorld();
  const ana = world.searching('ana');
  world.searching('beto');
  assert.deepEqual(ana.ws.lastState, { kind: 'matched', room: 'room-1' });
  world.blink(ana.ws);
  mock.timers.tick(GRACE_MS / 2);
  assert.deepEqual(world.connect(ana.partyId, 'ana').lastState, { kind: 'matched', room: 'room-1' });
  world.queue.onModuleDestroy();
});

test('a leader whose team shrank below two while waiting is told why and leaves the queue, and the other searcher keeps waiting', () => {
  const world = queueWorld();
  const ana = world.searching('ana');
  world.teams.set('ana', 1);
  const beto = world.searching('beto');
  assert.deepEqual(world.started, []);
  assert.deepEqual(ana.ws.frames.at(-1), { type: 'gone', reason: 'Para pelear dobles necesitas al menos 2 Pokémon.' });
  assert.deepEqual(world.connect(ana.partyId, 'ana').frames, [{ type: 'gone' }]);
  assert.deepEqual(beto.ws.lastState?.kind, 'searching');
  world.searching('caro');
  assert.deepEqual(world.started, [['beto', 'caro']]);
  world.queue.onModuleDestroy();
});

test('only a member binds to a party, and the AI starts the leader\'s battle from the queue', () => {
  const world = queueWorld();
  const ana = world.searching('ana');
  const stranger = world.connect(ana.partyId, 'beto');
  assert.equal(stranger.partyId, null);
  assert.deepEqual(stranger.frames, [{ type: 'foreign' }]);
  world.queue.playAgainstAi(ana.ws, 'easy');
  assert.deepEqual(ana.ws.lastState, { kind: 'matched', room: 'ai-room' });
  world.searching('beto');
  assert.deepEqual(world.started, []);
  world.queue.onModuleDestroy();
});

test('a battle that fails to start takes its pair out of the queue with the reason, and the queue keeps matching others', () => {
  const world = queueWorld();
  world.failures.push(new Error('disk full'));
  const ana = world.searching('ana');
  const beto = world.searching('beto');
  assert.deepEqual(world.started, []);
  for (const ws of [ana.ws, beto.ws]) {
    assert.deepEqual(ws.lastState, { kind: 'gathering' });
    assert.deepEqual(refusals(ws), [['search', 'Algo falló en el servidor. Intenta de nuevo.']]);
  }
  const caro = world.searching('caro');
  const dani = world.searching('dani');
  assert.deepEqual(world.started, [['caro', 'dani']]);
  assert.deepEqual([caro.ws.lastState, dani.ws.lastState], [{ kind: 'matched', room: 'room-1' }, { kind: 'matched', room: 'room-1' }]);
  world.queue.onModuleDestroy();
});

test('each refusal names the action it refuses, so the page can tell a refused AI from a refused search', () => {
  const world = queueWorld();
  const ana = world.searching('ana');
  world.queue.search(ana.ws);
  world.queue.playAgainstAi(ana.ws, 'easy');
  world.queue.search(ana.ws);
  world.queue.playAgainstAi(ana.ws, 'easy');
  world.queue.stop(ana.ws);
  assert.deepEqual(refusals(ana.ws), [
    ['search', 'Esta cola ya no está buscando.'],
    ['ai', 'Esta cola ya no está buscando.'],
  ]);
  assert.equal(ana.ws.frames.filter((frame) => frame.type === 'error').length, 0);
  world.queue.onModuleDestroy();
});

interface SeatFrame {
  id: string;
  ai: string | null;
  online: boolean;
}

const lastParty = (ws: FakeConnection) => ws.frames.findLast((frame) => frame.party)?.party as unknown as { seats: (SeatFrame | null)[]; searching: number; members: { id: string; online: boolean }[] } | undefined;
const seatsOf = (ws: FakeConnection) => lastParty(ws)?.seats.map((seat) => (seat ? `${seat.id}${seat.online ? '' : '?'}` : null));
const movedTo = (ws: FakeConnection) => (ws.frames.findLast((frame) => frame.type === 'moved') as unknown as { party: string } | undefined)?.party;

test('friends with the link fill a 2 vs 2 room, beside the leader first, and the battle starts once the four are in', () => {
  const world = queueWorld();
  const room = world.table('ana');
  const beto = world.connect(room.partyId, 'beto');
  const caro = world.connect(room.partyId, 'caro');
  assert.deepEqual(seatsOf(room.leader), ['ana', 'beto', 'caro', null]);
  assert.deepEqual(world.started, []);
  const dani = world.connect(room.partyId, 'dani');
  assert.deepEqual(world.started, [['ana', 'beto', 'caro', 'dani']]);
  for (const ws of [room.leader, beto, caro, dani]) assert.deepEqual(ws.lastState, { kind: 'matched', room: 'room-1' });
  const late = world.connect(room.partyId, 'eva');
  assert.deepEqual(late.frames, [{ type: 'refused', error: 'Esta sala ya no está buscando jugadores.' }]);
  world.queue.onModuleDestroy();
});

test('the leader seats AIs in the free seats and the battle starts when the room is full, with no search', () => {
  const world = queueWorld();
  const room = world.table('ana');
  world.queue.seatAi(room.leader, 2, 'easy');
  world.queue.seatAi(room.leader, 3, 'mid');
  assert.deepEqual(seatsOf(room.leader), ['ana', null, 'ai:easy#1', 'ai:mid#1']);
  world.queue.freeSeat(room.leader, 3);
  world.queue.seatAi(room.leader, 1, 'hard');
  world.queue.seatAi(room.leader, 3, 'easy');
  assert.deepEqual(world.started, [['ana', 'ai:hard#1', 'ai:easy#1', 'ai:easy#2']]);
  world.queue.onModuleDestroy();
});

test('only the leader seats or frees seats, and every refusal names the seat action', () => {
  const world = queueWorld();
  const room = world.table('ana');
  const beto = world.connect(room.partyId, 'beto');
  world.queue.seatAi(beto, 2, 'easy');
  world.queue.freeSeat(beto, 0);
  world.queue.seatAi(room.leader, 1, 'easy');
  world.queue.seatAi(room.leader, 7, 'easy');
  assert.deepEqual(refusals(beto), [
    ['seat', 'Solo quien armó la sala puede agregar IAs.'],
    ['seat', 'Solo quien armó la sala puede liberar asientos.'],
  ]);
  assert.deepEqual(refusals(room.leader), [
    ['seat', 'Ese asiento ya está ocupado.'],
    ['seat', 'Ese asiento no existe.'],
  ]);
  world.queue.onModuleDestroy();
});

test('a player the leader frees is told why and hears nothing more from the room', () => {
  const world = queueWorld();
  const room = world.table('ana');
  const beto = world.connect(room.partyId, 'beto');
  world.queue.freeSeat(room.leader, 1);
  assert.deepEqual(beto.frames.at(-1), { type: 'gone', reason: 'ana te sacó de la sala.' });
  const heard = beto.frames.length;
  world.queue.seatAi(room.leader, 2, 'easy');
  assert.equal(beto.frames.length, heard);
  assert.deepEqual(seatsOf(room.leader), ['ana', null, 'ai:easy#1', null]);
  world.queue.onModuleDestroy();
});

test('random players searching alone end up in the oldest room, and the fourth starts the battle', () => {
  const world = queueWorld();
  const ana = world.table('ana', { partner: 'random' });
  world.queue.search(ana.leader);
  const beto = world.table('beto', { partner: 'random' });
  world.queue.search(beto.leader);
  assert.equal(movedTo(beto.leader), ana.partyId);
  assert.deepEqual(seatsOf(ana.leader), ['ana', 'beto?', null, null]);
  world.connect(ana.partyId, 'beto');
  for (const id of ['caro', 'dani']) {
    const next = world.table(id, { partner: 'random' });
    world.queue.search(next.leader);
    assert.equal(movedTo(next.leader), ana.partyId);
    world.connect(ana.partyId, id);
  }
  assert.deepEqual(world.started, [['ana', 'beto', 'caro', 'dani']]);
  world.queue.onModuleDestroy();
});

test('a pair invited by link searches as one and sits together across from a lone searcher', () => {
  const world = queueWorld();
  const solo = world.table('ana', { partner: 'random' });
  world.queue.search(solo.leader);
  const pair = world.table('beto');
  const caro = world.connect(pair.partyId, 'caro');
  world.queue.search(pair.leader);
  assert.deepEqual([movedTo(pair.leader), movedTo(caro)], [solo.partyId, solo.partyId]);
  assert.deepEqual(seatsOf(solo.leader), ['ana', null, 'beto?', 'caro?']);
  world.queue.onModuleDestroy();
});

test('rooms only meet in the same battle mode, and each room sees how many others are searching in its mode', () => {
  const world = queueWorld();
  const dice = world.table('ana', { partner: 'random', mode: 'random' });
  world.queue.search(dice.leader);
  const team = world.table('beto', { partner: 'random' });
  world.queue.search(team.leader);
  assert.equal(movedTo(team.leader), undefined);
  assert.equal(lastParty(dice.leader)?.searching, 0);
  const pair = world.table('caro', { mode: 'random' });
  world.connect(pair.partyId, 'dani');
  world.queue.stop(pair.leader);
  assert.equal(lastParty(dice.leader)?.searching, 0);
  world.queue.onModuleDestroy();
});

test('the battle waits until every seated player is connected, and a player gone for the whole grace frees the seat', () => {
  const world = queueWorld();
  const room = world.table('ana');
  const beto = world.connect(room.partyId, 'beto');
  world.queue.seatAi(room.leader, 2, 'easy');
  world.blink(beto);
  world.queue.seatAi(room.leader, 3, 'easy');
  assert.deepEqual(world.started, []);
  assert.deepEqual(seatsOf(room.leader), ['ana', 'beto?', 'ai:easy#1', 'ai:easy#2']);
  mock.timers.tick(GRACE_MS);
  assert.deepEqual(seatsOf(room.leader), ['ana', null, 'ai:easy#1', 'ai:easy#2']);
  world.connect(room.partyId, 'caro');
  assert.deepEqual(world.started, [['ana', 'caro', 'ai:easy#1', 'ai:easy#2']]);
  world.queue.onModuleDestroy();
});

test('a member who comes back within the grace keeps the seat and the battle starts', () => {
  const world = queueWorld();
  const room = world.table('ana');
  const beto = world.connect(room.partyId, 'beto');
  world.queue.seatAi(room.leader, 2, 'easy');
  world.queue.seatAi(room.leader, 3, 'easy');
  assert.deepEqual(world.started, [['ana', 'beto', 'ai:easy#1', 'ai:easy#2']]);
  assert.equal(beto.lastState?.kind, 'matched');
  world.queue.onModuleDestroy();
});

test('a leader gone for the whole grace closes the room and the others are told why', () => {
  const world = queueWorld();
  const room = world.table('ana');
  const beto = world.connect(room.partyId, 'beto');
  world.blink(room.leader);
  mock.timers.tick(GRACE_MS);
  assert.deepEqual(beto.frames.at(-1), { type: 'gone', reason: 'ana se desconectó y se cerró la sala.' });
  world.queue.onModuleDestroy();
});

test('a player whose collection is too small for a random room is refused at the door', () => {
  const world = queueWorld();
  world.teams.set('beto', 1);
  const room = world.table('ana', { mode: 'random' });
  assert.deepEqual(world.connect(room.partyId, 'beto').frames, [{ type: 'refused', error: 'Para pelear dobles necesitas al menos 2 Pokémon.' }]);
  world.queue.onModuleDestroy();
});

test('the AI-only shortcut stays in the solo queue: a 2 vs 2 room seats its AIs instead', () => {
  const world = queueWorld();
  const room = world.table('ana');
  world.queue.playAgainstAi(room.leader, 'easy');
  assert.deepEqual(refusals(room.leader), [['ai', 'En 2 vs 2 la IA se sienta en un asiento libre de la sala.']]);
  world.queue.onModuleDestroy();
});

test('a rematch of a 2 vs 2 rebuilds the room: same sides for whoever comes back, and the AIs seated again', () => {
  const world = queueWorld();
  world.finished.set('old-room', [
    { id: 'ana', side: 0 },
    { id: 'beto', side: 1 },
    { id: 'caro', side: 0 },
    { id: 'ai:easy#1', side: 1 },
  ]);
  const opened = world.queue.open(world.trainer('beto'), { format: 'duo', rematchOf: 'old-room' });
  assert.deepEqual(opened.seats.map((seat) => seat?.id ?? null), ['beto', 'ai:easy#1', null, null]);
  const leader = world.connect(opened.id, 'beto');
  const joined = world.queue.open(world.trainer('ana'), { format: 'duo', rematchOf: 'old-room' });
  assert.equal(joined.id, opened.id);
  assert.deepEqual(seatsOf(leader), ['beto', 'ai:easy#1', 'ana?', null]);
  const stranger = world.queue.open(world.trainer('eva'), { format: 'duo', rematchOf: 'old-room' });
  assert.notEqual(stranger.id, opened.id);
  world.connect(opened.id, 'ana');
  world.queue.open(world.trainer('caro'), { format: 'duo', rematchOf: 'old-room' });
  world.connect(opened.id, 'caro');
  assert.deepEqual(world.started, [['beto', 'ai:easy#1', 'ana', 'caro']]);
  world.queue.onModuleDestroy();
});
