import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import type { SkynetService } from '../../combat/application/skynet.service.js';
import type { RosterEntry } from '../../catalog/domain/roster-entry.js';
import { AppConfig } from '../../platform/config/app-config.js';
import type { AccountsService } from '../../trainers/application/accounts.service.js';
import type { TrainersService } from '../../trainers/application/trainers.service.js';
import type { Trainer } from '../../trainers/domain/trainer.js';
import type { ClientConnection } from './connection.js';
import type { DuelService } from './duel.service.js';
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
  const trainer = (id: string) => ({ id, name: id, teamSnapshot: (): RosterEntry[] => Array.from({ length: teams.get(id) ?? 4 }, () => ({}) as RosterEntry) }) as unknown as Trainer;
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
      startAgainstAi: () => ({ id: 'ai-room' }),
    } as unknown as DuelService,
    { assertOffered: () => {} } as unknown as SkynetService,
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
  return { queue, teams, started, failures, connect, searching, blink };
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
  assert.deepEqual(ana.ws.frames.filter((frame) => frame.type === 'error').map((frame) => frame.error), ['Para pelear dobles necesitas al menos 2 Pokémon.']);
  assert.deepEqual(ana.ws.lastState, { kind: 'closed' });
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
