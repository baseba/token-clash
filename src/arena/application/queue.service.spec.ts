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
import type { DuelService, QueuedTeam } from './duel.service.js';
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
  const trainer = (id: string) => ({ id, name: id, teamSnapshot: (): RosterEntry[] => Array.from({ length: teams.get(id) ?? 4 }, () => ({}) as RosterEntry) }) as unknown as Trainer;
  const queue = new QueueService(
    AppConfig.fromEnv({ SEAT_GRACE_MS: String(GRACE_MS) }),
    { authenticate: (token: string) => ({ id: token }) } as unknown as AccountsService,
    { byId: (id: string) => trainer(id) } as unknown as TrainersService,
    {
      startQueued: ({ home, away }: { home: QueuedTeam; away: QueuedTeam }) => {
        const failure = failures.shift();
        if (failure) throw failure;
        started.push([home, away].flatMap((team) => [team.leader.id, ...(team.partner ? [team.partner.id] : [])]));
        return { id: `room-${started.length}` };
      },
      startAgainstAi: (leader: Trainer, { partner }: { partner?: Trainer | null }) => {
        aiStarts.push([leader.id, ...(partner ? [partner.id] : [])]);
        return { id: 'ai-room' };
      },
    } as unknown as DuelService,
    { assertOffered: () => {} } as unknown as SkynetService,
    { findById: (id: string) => (finished.has(id) ? ({ seats: () => finished.get(id) }) as unknown as Challenge : undefined) } as unknown as ChallengeRepository,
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
  const pair = (leaderId: string, friendId: string) => {
    const party = queue.open(trainer(leaderId), { format: 'duo' });
    const leader = connect(party.id, leaderId);
    const friend = connect(party.id, friendId);
    return { partyId: party.id, leader, friend };
  };
  return { queue, teams, started, failures, aiStarts, finished, trainer, connect, searching, blink, pair };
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

const membersOf = (ws: FakeConnection) => (ws.frames.findLast((frame) => frame.party)?.party as { members?: { id: string; online: boolean }[] } | undefined)?.members?.map((member) => [member.id, member.online]);

test('a friend with the link joins a duo party, both see each other online, and a third trainer is refused', () => {
  const world = queueWorld();
  const duo = world.pair('ana', 'beto');
  assert.deepEqual(membersOf(duo.leader), [['ana', true], ['beto', true]]);
  assert.deepEqual(membersOf(duo.friend), [['ana', true], ['beto', true]]);
  const third = world.connect(duo.partyId, 'caro');
  assert.equal(third.partyId, null);
  assert.deepEqual(third.frames, [{ type: 'refused', error: 'Esta pareja ya está completa.' }]);
  world.queue.onModuleDestroy();
});

test('a friend whose team is too small is refused at the door', () => {
  const world = queueWorld();
  world.teams.set('beto', 1);
  const party = world.queue.open({ id: 'ana', name: 'ana', teamSnapshot: () => [{}, {}] } as unknown as Trainer, { format: 'duo' });
  assert.deepEqual(world.connect(party.id, 'beto').frames, [{ type: 'refused', error: 'Para pelear dobles necesitas al menos 2 Pokémon.' }]);
  world.queue.onModuleDestroy();
});

test('two full duo parties meet, captains and partners together', () => {
  const world = queueWorld();
  const home = world.pair('ana', 'caro');
  const away = world.pair('beto', 'dani');
  world.queue.search(home.friend);
  assert.deepEqual(refusals(home.friend), [['search', 'Solo quien armó la cola puede buscar rival.']]);
  world.queue.search(home.leader);
  world.queue.search(away.leader);
  assert.deepEqual(world.started, [['ana', 'caro', 'beto', 'dani']]);
  for (const ws of [home.leader, home.friend, away.leader, away.friend]) assert.deepEqual(ws.lastState, { kind: 'matched', room: 'room-1' });
  world.queue.onModuleDestroy();
});

test('a duo leader alone can neither search nor play the AI until the friend arrives', () => {
  const world = queueWorld();
  const party = world.queue.open({ id: 'ana', name: 'ana', teamSnapshot: () => [{}, {}] } as unknown as Trainer, { format: 'duo' });
  const leader = world.connect(party.id, 'ana');
  world.queue.search(leader);
  world.queue.playAgainstAi(leader, 'easy');
  assert.deepEqual(refusals(leader), [['search', 'Falta tu compañero para buscar rival.'], ['ai', 'Falta tu compañero para jugar contra la IA.']]);
  world.connect(party.id, 'beto');
  world.queue.playAgainstAi(leader, 'easy');
  assert.deepEqual(world.aiStarts, [['ana', 'beto']]);
  assert.deepEqual(leader.lastState, { kind: 'matched', room: 'ai-room' });
  world.queue.onModuleDestroy();
});

test('a friend whose last socket closes stops the pair\'s search, so no match is made without them', () => {
  const world = queueWorld();
  const duo = world.pair('ana', 'beto');
  world.queue.search(duo.leader);
  world.blink(duo.friend);
  assert.deepEqual([duo.leader.lastState, membersOf(duo.leader)], [{ kind: 'gathering' }, [['ana', true], ['beto', false]]]);
  const rivals = world.pair('caro', 'dani');
  world.queue.search(rivals.leader);
  assert.deepEqual(world.started, []);
  world.queue.onModuleDestroy();
});

test('a friend gone for the whole grace frees the seat and the party stays gathering', () => {
  const world = queueWorld();
  const duo = world.pair('ana', 'beto');
  world.queue.search(duo.leader);
  world.blink(duo.friend);
  mock.timers.tick(GRACE_MS);
  assert.deepEqual([duo.leader.lastState, membersOf(duo.leader)], [{ kind: 'gathering' }, [['ana', true]]]);
  const back = world.connect(duo.partyId, 'beto');
  assert.deepEqual(membersOf(back), [['ana', true], ['beto', true]], 'the seat is free again for the same friend');
  world.queue.onModuleDestroy();
});

test('a friend who comes back within the grace keeps the seat, and the leader searches again', () => {
  const world = queueWorld();
  const duo = world.pair('ana', 'beto');
  world.queue.search(duo.leader);
  world.blink(duo.friend);
  mock.timers.tick(GRACE_MS - 1);
  world.connect(duo.partyId, 'beto');
  mock.timers.tick(GRACE_MS);
  assert.deepEqual([duo.leader.lastState?.kind, membersOf(duo.leader)], ['gathering', [['ana', true], ['beto', true]]]);
  world.queue.search(duo.leader);
  assert.equal(duo.leader.lastState?.kind, 'searching');
  world.queue.onModuleDestroy();
});

test('joining a duo party leaves the party the friend was waiting in', () => {
  const world = queueWorld();
  const own = world.searching('beto');
  const duo = world.pair('ana', 'beto');
  assert.deepEqual(own.ws.lastState, { kind: 'closed' });
  assert.deepEqual(world.connect(own.partyId, 'beto').frames, [{ type: 'gone' }]);
  assert.deepEqual(membersOf(duo.leader), [['ana', true], ['beto', true]]);
  world.queue.onModuleDestroy();
});

test('a friend who leaves on purpose frees the seat at once and a leader who leaves closes the party', () => {
  const world = queueWorld();
  const duo = world.pair('ana', 'beto');
  world.queue.search(duo.leader);
  world.queue.quit(duo.friend);
  assert.deepEqual([duo.leader.lastState, membersOf(duo.leader)], [{ kind: 'gathering' }, [['ana', true]]]);
  world.queue.quit(duo.leader);
  assert.deepEqual(duo.leader.lastState, { kind: 'closed' });
  world.queue.onModuleDestroy();
});

test('a matched pair outlives the friend\'s grace while the leader\'s runs, so either can still find the battle', () => {
  const world = queueWorld();
  const home = world.pair('ana', 'beto');
  const away = world.pair('caro', 'dani');
  world.queue.search(home.leader);
  world.queue.search(away.leader);
  world.blink(home.friend);
  mock.timers.tick(1_000);
  world.blink(home.leader);
  mock.timers.tick(GRACE_MS - 500);
  assert.deepEqual(world.connect(home.partyId, 'beto').lastState, { kind: 'matched', room: 'room-1' });
  world.queue.onModuleDestroy();
});

test('a matched pair is forgotten only once every member has been gone for the whole grace', () => {
  const world = queueWorld();
  const duo = world.pair('ana', 'beto');
  world.queue.playAgainstAi(duo.leader, 'easy');
  world.blink(duo.leader);
  mock.timers.tick(1_000);
  world.blink(duo.friend);
  mock.timers.tick(GRACE_MS - 500);
  const back = world.connect(duo.partyId, 'ana');
  assert.deepEqual(back.lastState, { kind: 'matched', room: 'ai-room' });
  world.blink(back);
  mock.timers.tick(GRACE_MS);
  assert.deepEqual(world.connect(duo.partyId, 'beto').frames, [{ type: 'gone' }]);
  world.queue.onModuleDestroy();
});

test('a leader who cancels as the match lands keeps the battle for the friend', () => {
  const world = queueWorld();
  const home = world.pair('ana', 'beto');
  const away = world.pair('caro', 'dani');
  world.queue.search(home.leader);
  world.queue.search(away.leader);
  world.queue.quit(home.leader);
  assert.deepEqual(home.leader.lastState, { kind: 'matched', room: 'room-1' });
  world.blink(home.friend);
  mock.timers.tick(GRACE_MS / 2);
  assert.deepEqual(world.connect(home.partyId, 'beto').lastState, { kind: 'matched', room: 'room-1' });
  world.queue.onModuleDestroy();
});

test('a friend who left the pair hears nothing more from it', () => {
  const world = queueWorld();
  const duo = world.pair('ana', 'beto');
  world.queue.quit(duo.friend);
  const heard = duo.friend.frames.length;
  world.connect(duo.partyId, 'caro');
  world.blink(duo.friend);
  assert.deepEqual([duo.friend.frames.length, membersOf(duo.leader)], [heard, [['ana', true], ['caro', true]]]);
  mock.timers.tick(GRACE_MS);
  assert.deepEqual(membersOf(duo.leader), [['ana', true], ['caro', true]], 'the old friend\'s socket closing frees nobody\'s seat');
  world.queue.onModuleDestroy();
});

test('a friend whose team shrank while waiting is sent off with the reason, and the leader is told why the search stopped', () => {
  const world = queueWorld();
  const duo = world.pair('ana', 'beto');
  const rivals = world.pair('caro', 'dani');
  world.teams.set('beto', 1);
  world.queue.search(duo.leader);
  world.queue.search(rivals.leader);
  assert.deepEqual(world.started, []);
  assert.deepEqual(duo.friend.frames.at(-1), { type: 'gone', reason: 'Para pelear dobles necesitas al menos 2 Pokémon.' });
  const heard = duo.friend.frames.length;
  assert.deepEqual([duo.leader.lastState, membersOf(duo.leader)], [{ kind: 'gathering' }, [['ana', true]]]);
  assert.deepEqual(refusals(duo.leader), [['search', 'Para pelear dobles necesitas al menos 2 Pokémon.']]);
  world.connect(duo.partyId, 'caro');
  assert.equal(duo.friend.frames.length, heard);
  world.queue.onModuleDestroy();
});

test('a duo rematch joins the pair the partner already opened from that battle, and opens a new one otherwise', () => {
  const world = queueWorld();
  world.finished.set('old-room', [
    { id: 'ana', side: 0 },
    { id: 'caro', side: 1 },
    { id: 'beto', side: 0 },
    { id: 'dani', side: 1 },
  ]);
  const opened = world.queue.open(world.trainer('ana'), { format: 'duo', rematchOf: 'old-room' });
  assert.equal(opened.leaderId, 'ana');
  const leader = world.connect(opened.id, 'ana');
  const joined = world.queue.open(world.trainer('beto'), { format: 'duo', rematchOf: 'old-room' });
  assert.deepEqual([joined.id, joined.leaderId, joined.members.map((member) => member.id)], [opened.id, 'ana', ['ana', 'beto']]);
  assert.deepEqual(membersOf(leader), [['ana', true], ['beto', false]]);
  const rival = world.queue.open(world.trainer('caro'), { format: 'duo', rematchOf: 'old-room' });
  assert.deepEqual([rival.leaderId, rival.members.length], ['caro', 1], 'a rival from that battle opens their own pair');
  const stranger = world.queue.open(world.trainer('eva'), { format: 'duo', rematchOf: 'old-room' });
  assert.equal(stranger.leaderId, 'eva');
  mock.timers.tick(GRACE_MS);
  assert.deepEqual(membersOf(leader), [['ana', true]], 'a partner whose page never connects frees the seat after the grace');
  world.queue.onModuleDestroy();
});

test('a duo rematch joins only a pair opened as a rematch of that same battle', () => {
  const world = queueWorld();
  world.finished.set('old-room', [
    { id: 'ana', side: 0 },
    { id: 'caro', side: 1 },
    { id: 'beto', side: 0 },
    { id: 'dani', side: 1 },
  ]);
  world.finished.set('older-room', [
    { id: 'caro', side: 0 },
    { id: 'dani', side: 0 },
  ]);
  const fresh = world.queue.open(world.trainer('ana'), { format: 'duo' });
  world.connect(fresh.id, 'ana');
  const fromRematch = world.queue.open(world.trainer('beto'), { format: 'duo', rematchOf: 'old-room' });
  assert.deepEqual([fromRematch.leaderId, fromRematch.members.length], ['beto', 1], 'a pair Ana opened for someone else keeps its seat');
  const rematch = world.queue.open(world.trainer('caro'), { format: 'duo', rematchOf: 'old-room' });
  world.connect(rematch.id, 'caro');
  const fromOlder = world.queue.open(world.trainer('dani'), { format: 'duo', rematchOf: 'older-room' });
  assert.deepEqual([fromOlder.leaderId, fromOlder.members.length], ['dani', 1], 'an older battle does not open the door to a newer rematch');
  world.queue.onModuleDestroy();
});

test('a second rematch click from a partner who already joined stays in the same pair and keeps its search', () => {
  const world = queueWorld();
  world.finished.set('old-room', [
    { id: 'ana', side: 0 },
    { id: 'beto', side: 0 },
  ]);
  const opened = world.queue.open(world.trainer('ana'), { format: 'duo', rematchOf: 'old-room' });
  const leader = world.connect(opened.id, 'ana');
  world.queue.open(world.trainer('beto'), { format: 'duo', rematchOf: 'old-room' });
  world.connect(opened.id, 'beto');
  world.queue.search(leader);
  const again = world.queue.open(world.trainer('beto'), { format: 'duo', rematchOf: 'old-room' });
  assert.equal(again.id, opened.id);
  assert.deepEqual([leader.lastState?.kind, membersOf(leader)], ['searching', [['ana', true], ['beto', true]]]);
  world.queue.onModuleDestroy();
});

test('a leader cannot start a search while the friend is offline', () => {
  const world = queueWorld();
  const duo = world.pair('ana', 'beto');
  world.blink(duo.friend);
  world.queue.search(duo.leader);
  assert.deepEqual(refusals(duo.leader), [['search', 'beto no está conectado: espera a que vuelva para buscar rival.']]);
  assert.equal(duo.leader.lastState?.kind, 'gathering');
  world.queue.onModuleDestroy();
});

test('a duo leader gone for the whole grace breaks up the pair and the friend is told why', () => {
  const world = queueWorld();
  const duo = world.pair('ana', 'beto');
  world.blink(duo.leader);
  mock.timers.tick(GRACE_MS);
  assert.deepEqual(duo.friend.frames.at(-1), { type: 'gone', reason: 'ana se desconectó y se deshizo la pareja.' });
  assert.deepEqual(world.connect(duo.partyId, 'beto').frames, [{ type: 'gone' }]);
  world.queue.onModuleDestroy();
});

test('a leader cannot start an AI battle while the friend is offline', () => {
  const world = queueWorld();
  const duo = world.pair('ana', 'beto');
  world.blink(duo.friend);
  world.queue.playAgainstAi(duo.leader, 'easy');
  assert.deepEqual(refusals(duo.leader), [['ai', 'beto no está conectado: espera a que vuelva para jugar contra la IA.']]);
  assert.deepEqual(world.aiStarts, []);
  world.queue.onModuleDestroy();
});
