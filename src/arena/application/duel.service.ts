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
import { Challenge, lineupFor, MATCH_RULES, SINGLES, type BattleMode, type Guest, type MatchFormat, type Staging } from '../domain/challenge.js';
import type { RosterEntry } from '../../catalog/domain/roster-entry.js';
import { ArenaViews } from './arena-views.js';
import type { ClientConnection } from './connection.js';
import { LiveBattleService } from './live-battle.service.js';
import { LobbyService } from './lobby.service.js';
import { inRoom, Presence, type Room } from './presence.js';
import { broadcast, frameFor } from './room-frames.js';
import { TeamPreviewService } from './team-preview.service.js';
import { Timers } from './timers.js';

export type TableSeat = { trainer: Trainer } | { ai: AiLevel; id: string; name: string };

const DOUBLES_SLOTS = 2;

function tableGuest(seat: TableSeat, mode: BattleMode): Guest {
  if ('trainer' in seat) return { id: seat.trainer.id, name: seat.trainer.name, team: mode === 'random' ? randomParty(seat.trainer.collection, Math.random, DOUBLES_SLOTS) : seat.trainer.teamSnapshot() };
  return { id: seat.id, name: seat.name, team: mode === 'random' ? buildAiRandomParty() : buildAiTeam({ difficulty: seat.ai }) };
}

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

  startAgainstAi(trainer: Trainer, { mode, level, format }: { mode: BattleMode; level: AiLevel; format: MatchFormat }): Challenge {
    const lineup = lineupFor(format, { opponent: 'ai' });
    const hostTeam = mode === 'random' ? randomParty(trainer.collection, Math.random, MATCH_RULES[format].slots) : trainer.teamSnapshot();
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

  startQueued({ mode, home, away }: { mode: BattleMode; home: Trainer; away: Trainer }): Challenge {
    const team = (trainer: Trainer) => (mode === 'random' ? randomParty(trainer.collection, Math.random, DOUBLES_SLOTS) : trainer.teamSnapshot());
    const challenge = Challenge.queued({
      id: newId(),
      home: { id: home.id, name: home.name, team: team(home) },
      away: { id: away.id, name: away.name, team: team(away) },
      mode,
      lineup: lineupFor('doubles', { opponent: 'queue' }),
      at: now(),
    });
    return this.openCountdown(challenge);
  }

  private openCountdown(challenge: Challenge): Challenge {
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

  startTable({ mode, seats }: { mode: BattleMode; seats: [TableSeat, TableSeat, TableSeat, TableSeat] }): Challenge {
    const [home, homePartner, away, awayPartner] = seats.map((seat) => tableGuest(seat, mode));
    const challenge = Challenge.queued({
      id: newId(),
      home,
      away,
      mode,
      lineup: lineupFor('duo', { opponent: 'queue', partners: { host: homePartner, guest: awayPartner } }),
      at: now(),
    });
    return this.openCountdown(challenge);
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
    return challenge.mode !== 'random' || !!this.trainers.byId(challenge.hostId)?.collection.length;
  }

  join(challenge: Challenge, guest: Trainer): void {
    if (!this.joinable(challenge)) throw conflict('El anfitrión ya no tiene Pokémon.');
    if (challenge.mode === 'random') {
      challenge.join(guest, { hostTeam: randomParty(this.trainers.byId(challenge.hostId)?.collection ?? []), guestTeam: randomParty(guest.collection) });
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
