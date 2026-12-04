import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { randomParty } from '../../combat/domain/random-party.js';
import { aiTrainerId, buildAiRandomParty, buildAiTeam, type AiLevel } from '../../combat/domain/ai.js';
import { AppConfig, type ArenaTimings } from '../../platform/config/app-config.js';
import { newId, now } from '../../shared/domain/clock.js';
import { conflict } from '../../shared/domain/errors.js';
import { AccountsService } from '../../trainers/application/accounts.service.js';
import { TrainersService } from '../../trainers/application/trainers.service.js';
import type { Trainer } from '../../trainers/domain/trainer.js';
import { ChallengeRepository } from '../domain/arena.repositories.js';
import { Challenge, lineupFor, SINGLES, type BattleMode, type Guest, type MatchFormat, type Staging } from '../domain/challenge.js';
import type { QueueFormat } from '../domain/party.js';
import type { RosterEntry } from '../../catalog/domain/roster-entry.js';
import { ArenaViews } from './arena-views.js';
import type { ClientConnection } from './connection.js';
import { LiveBattleService } from './live-battle.service.js';
import { LobbyService } from './lobby.service.js';
import { inRoom, Presence, type Room } from './presence.js';
import { broadcast, frameFor } from './room-frames.js';
import { TeamPreviewService } from './team-preview.service.js';
import { Timers } from './timers.js';

export interface QueuedTeam {
  leader: Trainer;
  partner: Trainer | null;
}

const seatOf = (trainer: Trainer): Guest => ({ id: trainer.id, name: trainer.name, team: trainer.teamSnapshot() });

@Injectable()
export class DuelService implements OnModuleDestroy {
  private readonly timings: ArenaTimings;
  private readonly timers = new Timers();

  constructor(
    config: AppConfig,
    private readonly challenges: ChallengeRepository,
    private readonly trainers: TrainersService,
    private readonly accounts: AccountsService,
    private readonly presence: Presence,
    private readonly views: ArenaViews,
    private readonly lobby: LobbyService,
    private readonly previews: TeamPreviewService,
    private readonly battles: LiveBattleService,
  ) {
    this.timings = config.timings;
  }

  onModuleDestroy(): void {
    this.timers.clear();
  }

  startAgainstAi(trainer: Trainer, { mode, level, format, partner = null }: { mode: BattleMode; level: AiLevel; format: MatchFormat; partner?: Trainer | null }): Challenge {
    const lineup = lineupFor(format, { opponent: 'ai', partners: { host: partner && seatOf(partner), guest: null } });
    const hostTeam = mode === 'random' ? randomParty(trainer.roster) : trainer.teamSnapshot();
    const aiTeam = mode === 'random' ? buildAiRandomParty() : buildAiTeam({ difficulty: level });
    const challenge = Challenge.againstAi({
      id: newId(),
      host: trainer,
      hostTeam,
      ai: { id: aiTrainerId(level), level },
      aiTeam,
      mode,
      lineup,
      at: now(),
    });
    this.challenges.save(challenge);
    this.previews.open(this.presence.room(challenge));
    return challenge;
  }

  startQueued({ format, home, away }: { format: QueueFormat; home: QueuedTeam; away: QueuedTeam }): Challenge {
    const challenge = Challenge.queued({
      id: newId(),
      home: seatOf(home.leader),
      away: seatOf(away.leader),
      lineup: lineupFor(format, { opponent: 'queue', partners: { host: home.partner && seatOf(home.partner), guest: away.partner && seatOf(away.partner) } }),
      at: now(),
    });
    const room = this.presence.room(challenge);
    try {
      this.previews.startCountdown(room);
      this.challenges.save(challenge);
    } catch (error) {
      room.phase = { kind: 'waiting' };
      this.presence.dropIfEmpty(room);
      throw error;
    }
    return challenge;
  }

  startStaged(trainer: Trainer, input: { level: AiLevel; hostTeam: RosterEntry[]; aiName: string; aiTeam: RosterEntry[]; staging: Staging }): Challenge {
    const challenge = Challenge.againstAi({
      id: newId(),
      host: trainer,
      hostTeam: input.hostTeam,
      ai: { id: aiTrainerId(input.level), name: input.aiName, level: input.level },
      aiTeam: input.aiTeam,
      mode: 'team',
      lineup: SINGLES,
      at: now(),
      staging: input.staging,
    });
    this.challenges.save(challenge);
    this.previews.open(this.presence.room(challenge));
    return challenge;
  }

  joinable(challenge: Challenge): boolean {
    return challenge.mode !== 'random' || !!this.trainers.byId(challenge.hostId)?.roster.length;
  }

  join(challenge: Challenge, guest: Trainer): void {
    if (!this.joinable(challenge)) throw conflict('El anfitrión ya no tiene Pokémon.');
    if (challenge.mode === 'random') {
      challenge.join(guest, { hostTeam: randomParty(this.trainers.byId(challenge.hostId)?.roster ?? []), guestTeam: randomParty(guest.roster) });
    } else challenge.join(guest, { guestTeam: guest.teamSnapshot() });
    this.challenges.save(challenge);
    const room = this.presence.room(challenge);
    room.phase = {
      kind: 'readyCheck',
      ready: new Set(),
      players: [this.views.countdownPlayer(challenge.hostId, challenge.hostName, challenge), this.views.countdownPlayer(guest.id, guest.name, challenge)],
    };
    broadcast(room, { type: 'lobby' });
    this.lobby.notify();
  }

  close(challenge: Challenge, byTrainerId: string | undefined): void {
    const room = this.presence.findRoom(challenge.id);
    challenge.cancel(byTrainerId, { readyCheck: room?.phase.kind === 'readyCheck' });
    if (room) room.phase = { kind: 'waiting' };
    this.challenges.save(challenge);
    if (room) for (const ws of room.sockets) if (ws.open) ws.send({ type: 'closed' });
    this.lobby.notify();
  }

  expireStale(at: number): void {
    const expired = this.challenges.all().filter((challenge) => {
      const room = this.presence.findRoom(challenge.id);
      return challenge.expire(at, { readyCheck: room?.phase.kind === 'readyCheck' });
    });
    for (const challenge of expired) {
      const room = this.presence.findRoom(challenge.id);
      if (room) {
        clearTimeout(room.timer ?? undefined);
        room.phase = { kind: 'waiting' };
        for (const ws of room.sockets) if (ws.open) ws.send({ type: 'closed', reason: 'expired' });
      }
      this.challenges.save(challenge);
    }
    if (expired.length) this.lobby.notify();
  }

  enter(ws: ClientConnection, roomId: string, token: string | undefined): Challenge | null {
    const challenge = this.challenges.findById(roomId);
    if (!challenge) {
      ws.send({ type: 'error', error: 'Ese desafío no existe.' });
      return null;
    }
    if (token !== undefined) ws.signIn(this.accounts.authenticate(token));
    if (!ws.enterRoom(challenge.id)) return null;
    const room = this.presence.room(challenge);
    room.sockets.add(ws);
    if (ws.trainerId === challenge.hostId && challenge.status === 'open') this.lobby.notify();
    this.previews.playerArrived(room, ws.trainerId);
    this.battles.seatBack(room, ws.trainerId);
    if (room.phase.kind === 'waiting' || room.phase.kind === 'countdown') ws.send(frameFor(room, ws, { type: 'presence' }));
    else broadcast(room, { type: 'presence' });
    return challenge;
  }

  left(ws: ClientConnection): void {
    const room = this.presence.roomOf(ws);
    if (!room) return;
    const { challenge, phase } = room;
    room.sockets.delete(ws);
    if (ws.trainerId === challenge.hostId) this.lobby.notify();
    if (phase.kind === 'readyCheck' && phase.players.some((p) => p.id === ws.trainerId)) {
      broadcast(room, { type: 'lobby' });
      this.timers.after(this.timings.seatGraceMs, () => {
        if (room.phase !== phase || inRoom(room, ws.trainerId)) return;
        if (ws.trainerId === challenge.hostId) this.close(challenge, challenge.hostId);
        else this.reopen(room);
      });
    }
    if (phase.kind === 'battle') this.battles.seatLeft(room, ws.trainerId);
    if (phase.kind === 'battle' || phase.kind === 'preview') broadcast(room, { type: 'presence' });
    if (phase.kind === 'waiting') this.presence.dropIfEmpty(room);
  }

  setReady(ws: ClientConnection, ready: boolean): void {
    const room = this.presence.roomOf(ws);
    const trainerId = ws.trainerId;
    if (room?.phase.kind !== 'readyCheck' || !trainerId || !room.phase.players.some((p) => p.id === trainerId)) return;
    const check = room.phase;
    if (ready) check.ready.add(trainerId);
    else check.ready.delete(trainerId);
    if (check.players.every((p) => check.ready.has(p.id))) this.previews.startCountdown(room);
    else broadcast(room, { type: 'lobby' });
  }

  leaveReadyCheck(ws: ClientConnection): void {
    const room = this.presence.roomOf(ws);
    if (room?.phase.kind === 'readyCheck' && room.challenge.guestId === ws.trainerId) this.reopen(room);
  }

  private reopen(room: Room): void {
    if (room.phase.kind !== 'readyCheck') return;
    const { challenge } = room;
    room.phase = { kind: 'waiting' };
    challenge.reopen();
    this.challenges.save(challenge);
    for (const ws of room.sockets) if (ws.open) ws.send({ type: 'reopened', host: ws.trainerId === challenge.hostId });
    this.lobby.notify();
  }
}
