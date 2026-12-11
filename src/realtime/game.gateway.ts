import { ConnectedSocket, MessageBody, OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit, SubscribeMessage, WebSocketGateway } from '@nestjs/websockets';
import type { IncomingMessage } from 'node:http';
import type { WebSocket, WebSocketServer } from 'ws';
import { ArenaChatService } from '../arena/application/arena-chat.service.js';
import type { ClientConnection } from '../arena/application/connection.js';
import { DuelService } from '../arena/application/duel.service.js';
import { LiveBattleService } from '../arena/application/live-battle.service.js';
import { LobbyService } from '../arena/application/lobby.service.js';
import { QueueService } from '../arena/application/queue.service.js';
import { TeamPreviewService } from '../arena/application/team-preview.service.js';
import { TournamentsService } from '../arena/application/tournaments.service.js';
import type { RadioListener } from '../radio/application/radio-listeners.js';
import { RadioService } from '../radio/application/radio.service.js';
import type { ClientMessageOf } from './client-messages.js';
import { ConnectionLimits } from './connection-limits.js';

type Binding = { kind: 'idle' } | { kind: 'lobby' } | { kind: 'room'; roomId: string } | { kind: 'tournament'; tourId: string; inLobby: boolean } | { kind: 'party'; partyId: string };

class WsConnection implements ClientConnection, RadioListener {
  #trainerId: string | null = null;
  #binding: Binding = { kind: 'idle' };
  private alive = true;

  constructor(
    readonly socket: WebSocket,
    readonly ip: string,
  ) {
    socket.on('pong', () => (this.alive = true));
  }

  get trainerId(): string | null {
    return this.#trainerId;
  }

  get roomId(): string | null {
    return this.#binding.kind === 'room' ? this.#binding.roomId : null;
  }

  get tourId(): string | null {
    return this.#binding.kind === 'tournament' ? this.#binding.tourId : null;
  }

  get partyId(): string | null {
    return this.#binding.kind === 'party' ? this.#binding.partyId : null;
  }

  get open(): boolean {
    return this.socket.readyState === 1;
  }

  send(frame: object | string): void {
    this.socket.send(typeof frame === 'string' ? frame : JSON.stringify(frame));
  }

  signIn(trainer: { readonly id: string } | undefined): void {
    this.#trainerId ??= trainer?.id ?? null;
  }

  get idle(): boolean {
    return this.#binding.kind === 'idle';
  }

  enterRoom(roomId: string): boolean {
    if (!this.idle) return false;
    this.#binding = { kind: 'room', roomId };
    return true;
  }

  follow(tourId: string): boolean {
    if (!this.idle) return false;
    this.#binding = { kind: 'tournament', tourId, inLobby: false };
    return true;
  }

  enterParty(partyId: string): boolean {
    if (!this.idle) return false;
    this.#binding = { kind: 'party', partyId };
    return true;
  }

  enterLobby(): boolean {
    const binding = this.#binding;
    switch (binding.kind) {
      case 'idle':
        this.#binding = { kind: 'lobby' };
        return true;
      case 'tournament':
        if (binding.inLobby) return false;
        this.#binding = { ...binding, inLobby: true };
        return true;
      case 'lobby':
      case 'room':
      case 'party':
        return false;
    }
  }

  beat(): void {
    if (this.alive) {
      this.alive = false;
      this.socket.ping();
    } else this.socket.terminate();
  }
}

@WebSocketGateway({ path: '/ws', maxPayload: 4096 })
export class GameGateway implements OnGatewayInit<WebSocketServer>, OnGatewayConnection<WebSocket>, OnGatewayDisconnect<WebSocket> {
  private readonly connections = new WeakMap<WebSocket, WsConnection>();
  private heartbeat?: NodeJS.Timeout;

  constructor(
    private readonly limits: ConnectionLimits,
    private readonly lobby: LobbyService,
    private readonly duels: DuelService,
    private readonly previews: TeamPreviewService,
    private readonly battles: LiveBattleService,
    private readonly tournaments: TournamentsService,
    private readonly chat: ArenaChatService,
    private readonly radio: RadioService,
    private readonly queue: QueueService,
  ) {}

  afterInit(server: WebSocketServer): void {
    this.heartbeat = setInterval(() => {
      for (const socket of server.clients) this.connections.get(socket)?.beat();
    }, 30_000).unref();
    server.on('close', () => clearInterval(this.heartbeat));
  }

  handleConnection(socket: WebSocket, req: IncomingMessage): void {
    const conn = new WsConnection(socket, this.limits.ipOf(req));
    this.connections.set(socket, conn);
    this.limits.opened(conn.ip);
  }

  handleDisconnect(socket: WebSocket): void {
    const conn = this.connections.get(socket);
    if (!conn) return;
    this.limits.closed(conn.ip);
    this.lobby.unsubscribe(conn);
    if (conn.tourId) this.tournaments.unfollow(conn);
    if (conn.roomId) this.duels.left(conn);
    if (conn.partyId) this.queue.left(conn);
    this.radio.disconnected(conn);
  }

  private conn(socket: WebSocket): WsConnection | undefined {
    return this.connections.get(socket);
  }

  @SubscribeMessage('lobby')
  onLobby(@ConnectedSocket() socket: WebSocket, @MessageBody() msg: ClientMessageOf<'lobby'>): void {
    const connection = this.conn(socket);
    if (connection?.enterLobby()) this.lobby.subscribe(connection, msg.token);
  }

  @SubscribeMessage('tour')
  onTour(@ConnectedSocket() socket: WebSocket, @MessageBody() msg: ClientMessageOf<'tour'>): void {
    const connection = this.conn(socket);
    if (!connection?.idle) return;
    if (!this.tournaments.follow(connection, msg.id, msg.token)) return;
    this.chat.sendHistory(connection);
    this.lobby.sendWatchState(connection);
  }

  @SubscribeMessage('hello')
  onHello(@ConnectedSocket() socket: WebSocket, @MessageBody() msg: ClientMessageOf<'hello'>): void {
    const connection = this.conn(socket);
    if (!connection?.idle) return;
    if (!this.duels.enter(connection, msg.room, msg.token)) return;
    this.chat.sendHistory(connection);
    this.lobby.sendWatchState(connection);
  }

  @SubscribeMessage('party')
  onParty(@ConnectedSocket() socket: WebSocket, @MessageBody() msg: ClientMessageOf<'party'>): void {
    const connection = this.conn(socket);
    if (connection?.idle) this.queue.enter(connection, msg.id, msg.token);
  }

  @SubscribeMessage('party-search')
  onPartySearch(@ConnectedSocket() socket: WebSocket): void {
    const connection = this.conn(socket);
    if (connection?.partyId) this.queue.search(connection);
  }

  @SubscribeMessage('party-stop')
  onPartyStop(@ConnectedSocket() socket: WebSocket): void {
    const connection = this.conn(socket);
    if (connection?.partyId) this.queue.stop(connection);
  }

  @SubscribeMessage('party-leave')
  onPartyLeave(@ConnectedSocket() socket: WebSocket): void {
    const connection = this.conn(socket);
    if (connection?.partyId) this.queue.quit(connection);
  }

  @SubscribeMessage('party-ai')
  onPartyAi(@ConnectedSocket() socket: WebSocket, @MessageBody() msg: ClientMessageOf<'party-ai'>): void {
    const connection = this.conn(socket);
    if (connection?.partyId) this.queue.playAgainstAi(connection, msg.level);
  }

  @SubscribeMessage('party-seat-ai')
  onPartySeatAi(@ConnectedSocket() socket: WebSocket, @MessageBody() msg: ClientMessageOf<'party-seat-ai'>): void {
    const connection = this.conn(socket);
    if (connection?.partyId) this.queue.seatAi(connection, msg.seat, msg.level);
  }

  @SubscribeMessage('party-seat-free')
  onPartySeatFree(@ConnectedSocket() socket: WebSocket, @MessageBody() msg: ClientMessageOf<'party-seat-free'>): void {
    const connection = this.conn(socket);
    if (connection?.partyId) this.queue.freeSeat(connection, msg.seat);
  }

  @SubscribeMessage('set-ready')
  onSetReady(@ConnectedSocket() socket: WebSocket, @MessageBody() msg: ClientMessageOf<'set-ready'>): void {
    const connection = this.conn(socket);
    if (connection?.roomId) this.duels.setReady(connection, msg.ready);
  }

  @SubscribeMessage('leave')
  onLeave(@ConnectedSocket() socket: WebSocket): void {
    const connection = this.conn(socket);
    if (connection?.roomId) this.duels.leaveReadyCheck(connection);
  }

  @SubscribeMessage('seen')
  onSeen(@ConnectedSocket() socket: WebSocket, @MessageBody() msg: ClientMessageOf<'seen'>): void {
    const connection = this.conn(socket);
    if (connection?.roomId) this.battles.seen(connection, msg.turn);
  }

  @SubscribeMessage('choosing')
  onChoosing(@ConnectedSocket() socket: WebSocket, @MessageBody() msg: ClientMessageOf<'choosing'>): void {
    const connection = this.conn(socket);
    if (connection?.roomId) this.previews.choosing(connection, msg.picks);
  }

  @SubscribeMessage('pick')
  onPick(@ConnectedSocket() socket: WebSocket, @MessageBody() msg: ClientMessageOf<'pick'>): void {
    const connection = this.conn(socket);
    if (connection?.roomId) this.previews.pick(connection, msg.picks);
  }

  @SubscribeMessage('reroll')
  onReroll(@ConnectedSocket() socket: WebSocket, @MessageBody() msg: ClientMessageOf<'reroll'>): void {
    const connection = this.conn(socket);
    if (connection?.roomId) this.previews.reroll(connection, msg.index);
  }

  @SubscribeMessage('act')
  onAct(@ConnectedSocket() socket: WebSocket, @MessageBody() msg: ClientMessageOf<'act'>): void {
    const connection = this.conn(socket);
    if (connection?.roomId) this.battles.act(connection, msg.actions ?? [msg.action]);
  }

  @SubscribeMessage('surrender')
  onSurrender(@ConnectedSocket() socket: WebSocket): void {
    const connection = this.conn(socket);
    if (connection?.roomId) this.battles.surrender(connection);
  }

  @SubscribeMessage('watch')
  onWatch(@ConnectedSocket() socket: WebSocket): void {
    const connection = this.conn(socket);
    if (connection && (connection.roomId || connection.tourId)) this.lobby.allowWatchers(connection);
  }

  @SubscribeMessage('chat')
  onChat(@ConnectedSocket() socket: WebSocket, @MessageBody() msg: ClientMessageOf<'chat'>): void {
    const connection = this.conn(socket);
    if (connection) this.chat.say(connection, msg.text);
  }

  @SubscribeMessage('radio')
  onRadio(@ConnectedSocket() socket: WebSocket, @MessageBody() msg: ClientMessageOf<'radio'>): void {
    const connection = this.conn(socket);
    if (connection) this.radio.tune(connection, msg.station);
  }
}
