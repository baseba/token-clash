import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { IncomingMessage } from 'node:http';
import type { WebSocket, WebSocketServer } from 'ws';
import type { ArenaChatService } from '../arena/application/arena-chat.service.js';
import type { ClientConnection } from '../arena/application/connection.js';
import type { DuelService } from '../arena/application/duel.service.js';
import type { LiveBattleService } from '../arena/application/live-battle.service.js';
import type { LobbyService } from '../arena/application/lobby.service.js';
import type { QueueService } from '../arena/application/queue.service.js';
import type { TeamPreviewService } from '../arena/application/team-preview.service.js';
import type { TournamentsService } from '../arena/application/tournaments.service.js';
import type { RadioService } from '../radio/application/radio.service.js';
import { AppConfig } from '../platform/config/app-config.js';
import { ConnectionLimits, MAX_SOCKETS_PER_IP } from './connection-limits.js';
import { GameGateway } from './game.gateway.js';

const HEARTBEAT_MS = 30_000;

class FakeSocket extends EventEmitter {
  readyState = 1;
  pings = 0;
  terminated = false;

  ping(): void {
    this.pings++;
  }

  terminate(): void {
    this.terminated = true;
  }
}

const request = { headers: {}, socket: { remoteAddress: '10.0.0.1' } } as unknown as IncomingMessage;

function connectedGateway() {
  const calls: string[] = [];
  const entered: ClientConnection[] = [];
  const record = (name: string) => () => {
    calls.push(name);
  };
  const enter = (name: string, connection: ClientConnection, admitted: boolean) => {
    calls.push(name);
    entered.push(connection);
    return admitted ? {} : null;
  };
  const limits = new ConnectionLimits(AppConfig.fromEnv({}));
  const gateway = new GameGateway(
    limits,
    { subscribe: record('lobby.subscribe'), unsubscribe: record('lobby.unsubscribe'), sendWatchState: () => {} } as unknown as LobbyService,
    { enter: (connection: ClientConnection, room: string) => enter('duels.enter', connection, connection.enterRoom(room)), left: record('duels.left') } as unknown as DuelService,
    {} as unknown as TeamPreviewService,
    {} as unknown as LiveBattleService,
    { follow: (connection: ClientConnection, id: string) => enter('tournaments.follow', connection, connection.follow(id)), unfollow: record('tournaments.unfollow') } as unknown as TournamentsService,
    { sendHistory: () => {} } as unknown as ArenaChatService,
    { disconnected: record('radio.disconnected') } as unknown as RadioService,
    {
      enter: (connection: ClientConnection, party: string) => enter('queue.enter', connection, connection.enterParty(party)),
      search: record('queue.search'),
      stop: record('queue.stop'),
      quit: record('queue.quit'),
      playAgainstAi: record('queue.playAgainstAi'),
      left: record('queue.left'),
    } as unknown as QueueService,
  );
  const server = Object.assign(new EventEmitter(), { clients: new Set<FakeSocket>() });
  gateway.afterInit(server as unknown as WebSocketServer);
  const connect = (): FakeSocket => {
    const socket = new FakeSocket();
    server.clients.add(socket);
    gateway.handleConnection(socket as unknown as WebSocket, request);
    return socket;
  };
  const ws = (socket: FakeSocket) => socket as unknown as WebSocket;
  return { gateway, limits, calls, entered, connect, ws, stop: () => server.emit('close') };
}

beforeEach(() => mock.timers.enable({ apis: ['setInterval'] }));
afterEach(() => mock.timers.reset());

test('the heartbeat pings every socket and keeps the ones that answer with a pong', () => {
  const { connect, stop } = connectedGateway();
  const socket = connect();
  for (let beat = 1; beat <= 3; beat++) {
    mock.timers.tick(HEARTBEAT_MS);
    assert.equal(socket.pings, beat);
    assert.equal(socket.terminated, false);
    socket.emit('pong');
  }
  stop();
});

test('a socket that misses a pong is cut on the next heartbeat, without another ping', () => {
  const { connect, stop } = connectedGateway();
  const quiet = connect();
  const answering = connect();
  mock.timers.tick(HEARTBEAT_MS);
  answering.emit('pong');
  assert.deepEqual([quiet.pings, quiet.terminated], [1, false]);
  mock.timers.tick(HEARTBEAT_MS);
  assert.deepEqual([quiet.pings, quiet.terminated], [1, true]);
  assert.deepEqual([answering.pings, answering.terminated], [2, false]);
  stop();
});

test('a closed server stops the heartbeat', () => {
  const { connect, stop } = connectedGateway();
  const socket = connect();
  stop();
  mock.timers.tick(HEARTBEAT_MS * 2);
  assert.deepEqual([socket.pings, socket.terminated], [0, false]);
});

test('closing a room socket leaves the lobby list, the room and the radio, and frees its slot for the address', () => {
  const { gateway, limits, calls, connect, ws, stop } = connectedGateway();
  const sockets = Array.from({ length: MAX_SOCKETS_PER_IP }, connect);
  assert.equal(limits.allows(request), false);
  gateway.onHello(ws(sockets[0]), { type: 'hello', room: 'room-1', token: undefined });
  calls.length = 0;
  gateway.handleDisconnect(ws(sockets[0]));
  assert.deepEqual(calls, ['lobby.unsubscribe', 'duels.left', 'radio.disconnected']);
  assert.equal(limits.allows(request), true);
  stop();
});

test('closing a tournament page stops following the tournament', () => {
  const { gateway, calls, connect, ws, stop } = connectedGateway();
  const socket = connect();
  gateway.onTour(ws(socket), { type: 'tour', id: 'tour-1', token: undefined });
  calls.length = 0;
  gateway.handleDisconnect(ws(socket));
  assert.deepEqual(calls, ['lobby.unsubscribe', 'tournaments.unfollow', 'radio.disconnected']);
  stop();
});

test('closing a socket the gateway never saw touches nothing', () => {
  const { gateway, calls, ws, stop } = connectedGateway();
  gateway.handleDisconnect(ws(new FakeSocket()));
  assert.deepEqual(calls, []);
  stop();
});

test('a connection inside a room or a tournament refuses to enter another one, and the gateway never asks the arena', () => {
  const { gateway, calls, entered, connect, ws, stop } = connectedGateway();
  const inRoom = connect();
  const following = connect();
  gateway.onHello(ws(inRoom), { type: 'hello', room: 'room-1', token: undefined });
  gateway.onTour(ws(following), { type: 'tour', id: 'tour-1', token: undefined });
  assert.deepEqual(calls, ['duels.enter', 'tournaments.follow']);
  for (const socket of [inRoom, following]) {
    gateway.onHello(ws(socket), { type: 'hello', room: 'room-2', token: undefined });
    gateway.onTour(ws(socket), { type: 'tour', id: 'tour-2', token: undefined });
  }
  assert.deepEqual(calls, ['duels.enter', 'tournaments.follow']);
  for (const connection of entered) assert.deepEqual([connection.enterRoom('room-3'), connection.follow('tour-3')], [false, false]);
  assert.deepEqual(
    entered.map((connection) => [connection.roomId, connection.tourId]),
    [
      ['room-1', null],
      [null, 'tour-1'],
    ],
  );
  stop();
});

test('the lobby list is joined once, from an idle connection or one following a tournament, never from a room', () => {
  const { gateway, calls, entered, connect, ws, stop } = connectedGateway();
  const idle = connect();
  const inRoom = connect();
  const following = connect();
  gateway.onHello(ws(inRoom), { type: 'hello', room: 'room-1', token: undefined });
  gateway.onTour(ws(following), { type: 'tour', id: 'tour-1', token: undefined });
  for (const socket of [idle, inRoom, following, idle, following]) gateway.onLobby(ws(socket), { type: 'lobby', token: undefined });
  assert.deepEqual(calls, ['duels.enter', 'tournaments.follow', 'lobby.subscribe', 'lobby.subscribe']);
  assert.deepEqual(
    entered.map((connection) => [connection.roomId, connection.tourId]),
    [
      ['room-1', null],
      [null, 'tour-1'],
    ],
  );
  gateway.onHello(ws(idle), { type: 'hello', room: 'room-2', token: undefined });
  assert.equal(calls.length, 4, 'a connection in the lobby list no longer enters a room');
  stop();
});

test('a connection keeps the first trainer it signs in as, so a later sign-in without a token or with another one changes nothing', () => {
  const { gateway, entered, connect, ws, stop } = connectedGateway();
  const mistySocket = connect();
  const ashSocket = connect();
  gateway.onTour(ws(mistySocket), { type: 'tour', id: 'tour-1', token: undefined });
  gateway.onTour(ws(ashSocket), { type: 'tour', id: 'tour-1', token: undefined });
  const [anonymousAtFirst, ash] = entered;
  anonymousAtFirst.signIn(undefined);
  assert.equal(anonymousAtFirst.trainerId, null);
  anonymousAtFirst.signIn({ id: 'misty' });
  assert.equal(anonymousAtFirst.trainerId, 'misty');
  ash.signIn({ id: 'ash' });
  ash.signIn(undefined);
  assert.equal(ash.trainerId, 'ash');
  ash.signIn({ id: 'gary' });
  assert.equal(ash.trainerId, 'ash');
  stop();
});

test('a queue page binds its socket to one party: the queue messages reach the queue only from there, and closing it leaves the party', () => {
  const { gateway, calls, entered, connect, ws, stop } = connectedGateway();
  const queued = connect();
  const idle = connect();
  const inRoom = connect();
  gateway.onHello(ws(inRoom), { type: 'hello', room: 'room-1', token: undefined });
  for (const socket of [idle, inRoom]) {
    gateway.onPartySearch(ws(socket));
    gateway.onPartyStop(ws(socket));
    gateway.onPartyLeave(ws(socket));
    gateway.onPartyAi(ws(socket), { type: 'party-ai', level: 'easy' });
  }
  gateway.onParty(ws(inRoom), { type: 'party', id: 'party-1', token: undefined });
  assert.deepEqual(calls, ['duels.enter']);
  gateway.onParty(ws(queued), { type: 'party', id: 'party-1', token: undefined });
  gateway.onParty(ws(queued), { type: 'party', id: 'party-2', token: undefined });
  gateway.onHello(ws(queued), { type: 'hello', room: 'room-2', token: undefined });
  gateway.onLobby(ws(queued), { type: 'lobby', token: undefined });
  gateway.onPartySearch(ws(queued));
  gateway.onPartyStop(ws(queued));
  gateway.onPartyAi(ws(queued), { type: 'party-ai', level: 'easy' });
  gateway.onPartyLeave(ws(queued));
  assert.deepEqual(calls, ['duels.enter', 'queue.enter', 'queue.search', 'queue.stop', 'queue.playAgainstAi', 'queue.quit']);
  assert.deepEqual(entered.map((connection) => [connection.roomId, connection.partyId]), [['room-1', null], [null, 'party-1']]);
  calls.length = 0;
  gateway.handleDisconnect(ws(queued));
  assert.deepEqual(calls, ['lobby.unsubscribe', 'queue.left', 'radio.disconnected']);
  stop();
});
