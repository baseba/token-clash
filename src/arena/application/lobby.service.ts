import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { now } from '../../shared/domain/clock.js';
import { AccountsService } from '../../trainers/application/accounts.service.js';
import { ChallengeRepository, TournamentRepository } from '../domain/arena.repositories.js';
import type { Challenge } from '../domain/challenge.js';
import type { Party } from '../domain/party.js';
import { HOST_GRACE_MS, openRooms, openTournaments } from '../domain/lobby.js';
import type { Tournament } from '../domain/tournament.js';
import { ArenaViews } from './arena-views.js';
import type { ClientConnection } from './connection.js';
import { Presence, tournamentWatchKey, watchKey, type Room } from './presence.js';
import { Timers } from './timers.js';

const LISTED = 40;

@Injectable()
export class Parties extends Map<string, Party> {}

@Injectable()
export class LobbyService implements OnModuleDestroy {
  private readonly subscribers = new Set<ClientConnection>();
  private readonly sent = new WeakMap<ClientConnection, string>();
  private timer: NodeJS.Timeout | null = null;
  private readonly timers = new Timers();

  constructor(
    private readonly challenges: ChallengeRepository,
    private readonly tournaments: TournamentRepository,
    private readonly accounts: AccountsService,
    private readonly presence: Presence,
    private readonly views: ArenaViews,
    private readonly parties: Parties,
  ) {}

  onModuleDestroy(): void {
    clearTimeout(this.timer ?? undefined);
    this.timers.clear();
  }

  publicRooms(): Challenge[] {
    return openRooms<Challenge>(this.challenges.all(), { now: now(), hostWaiting: this.presence.hostWaiting });
  }

  listedTournaments(): Tournament[] {
    return openTournaments(this.tournaments.all(), { now: now(), hostWaiting: (tournament) => this.presence.inTournament(tournament.id, tournament.hostId) });
  }

  list(viewerId: string | null) {
    const tables = [...this.parties.values()].filter((party) => party.listed).map((party) => this.views.partyRoom(party, viewerId));
    const list = [...this.publicRooms().map((c) => this.views.room(c, viewerId)), ...tables, ...this.listedTournaments().map((T) => this.views.tournamentRoom(T, viewerId))].sort((a, b) => a.createdAt - b.createdAt);
    return list.slice(0, LISTED);
  }

  liveBattles() {
    return this.presence
      .battlesOpenToWatch()
      .slice(0, LISTED)
      .map((room) => this.views.liveBattle(room.challenge, room.phase, this.tournamentOf(room)));
  }

  private tournamentOf(room: Room): Tournament | undefined {
    return room.challenge.tournamentId ? this.tournaments.findById(room.challenge.tournamentId) : undefined;
  }

  setWatchers(ws: ClientConnection, open: boolean): void {
    const room = this.presence.roomOf(ws);
    const tournament = room ? this.tournamentOf(room) : ws.tourId ? this.tournaments.findById(ws.tourId) : undefined;
    const audience = tournament
      ? tournament.seatOf(ws.trainerId) !== -1 && { key: tournamentWatchKey(tournament.id), sockets: this.presence.tournamentAudience(tournament.id) }
      : room?.challenge.isPlayer(ws.trainerId) && { key: watchKey(room.challenge), sockets: [...room.sockets] };
    if (!audience) return this.sendWatchState(ws);
    this.presence.setWatchers(audience.key, open);
    for (const socket of audience.sockets) if (socket.open) socket.send({ type: 'watch', open });
    this.notify();
  }

  sendWatchState(ws: ClientConnection): void {
    const room = this.presence.roomOf(ws);
    const key = room ? watchKey(room.challenge) : ws.tourId ? tournamentWatchKey(ws.tourId) : null;
    if (key) ws.send({ type: 'watch', open: this.presence.watchable(key) });
  }

  subscribe(ws: ClientConnection, token: string | undefined): void {
    ws.signIn(this.accounts.peekToken(token));
    this.subscribers.add(ws);
    this.send(ws, true);
  }

  unsubscribe(ws: ClientConnection): void {
    this.subscribers.delete(ws);
  }

  notify(): void {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      for (const ws of this.subscribers) this.send(ws);
    }, 50);
  }

  notifyAfterGrace(): void {
    this.timers.after(HOST_GRACE_MS + 100, () => this.notify());
  }

  private send(ws: ClientConnection, force = false): void {
    if (!ws.open) return;
    const frame = JSON.stringify({ type: 'rooms', rooms: this.list(ws.trainerId), live: this.liveBattles() });
    if (!force && this.sent.get(ws) === frame) return;
    this.sent.set(ws, frame);
    ws.send(frame);
  }
}
