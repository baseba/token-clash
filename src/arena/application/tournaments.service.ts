import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { aiLevelOf, buildAiRandomParty, buildAiTeam } from '../../combat/domain/ai.js';
import { randomParty } from '../../combat/domain/random-party.js';
import { SkynetService } from '../../combat/application/skynet.service.js';
import type { RosterEntry } from '../../catalog/domain/roster-entry.js';
import { AppConfig, type ArenaTimings } from '../../platform/config/app-config.js';
import { newId, now } from '../../shared/domain/clock.js';
import { conflict, notFound } from '../../shared/domain/errors.js';
import { AccountsService } from '../../trainers/application/accounts.service.js';
import { TrainersService } from '../../trainers/application/trainers.service.js';
import type { Trainer } from '../../trainers/domain/trainer.js';
import { ChallengeRepository, TournamentRepository } from '../domain/arena.repositories.js';
import { Challenge, MATCH_RULES, type BattleMode, type Visibility } from '../domain/challenge.js';
import { tournamentMatchFor, type Seat, Tournament, type TournamentFormat } from '../domain/tournament.js';
import { ArenaEvents, type MatchFinished } from './arena-events.js';
import { ArenaViews } from './arena-views.js';
import type { ClientConnection } from './connection.js';
import { LobbyService } from './lobby.service.js';
import { Presence } from './presence.js';
import { TeamPreviewService } from './team-preview.service.js';
import { Timers } from './timers.js';

export interface NewTournament {
  mode: BattleMode;
  format?: TournamentFormat;
  size: number;
  visibility: Visibility;
}

@Injectable()
export class TournamentsService implements OnModuleInit, OnModuleDestroy {
  private readonly timings: ArenaTimings;
  private readonly seatTimers = new Map<string, NodeJS.Timeout>();
  private readonly timers = new Timers();

  constructor(
    config: AppConfig,
    private readonly tournaments: TournamentRepository,
    private readonly challenges: ChallengeRepository,
    private readonly trainers: TrainersService,
    private readonly accounts: AccountsService,
    private readonly previews: TeamPreviewService,
    private readonly lobby: LobbyService,
    private readonly presence: Presence,
    private readonly views: ArenaViews,
    private readonly skynet: SkynetService,
    events: ArenaEvents,
  ) {
    this.timings = config.timings;
    events.onMatchFinished((e) => this.matchFinished(e));
  }

  onModuleInit(): void {
    for (const tournament of this.tournaments.all()) if (tournament.recoverAfterRestart()) this.tournaments.save(tournament);
  }

  onModuleDestroy(): void {
    for (const timer of this.seatTimers.values()) clearTimeout(timer);
    this.seatTimers.clear();
    this.timers.clear();
  }

  find(id: string): Tournament {
    const tournament = this.tournaments.findById(id);
    if (!tournament) throw notFound('Ese torneo no existe.');
    return tournament;
  }

  create(trainer: Trainer, opts: NewTournament): { tournament: Tournament; joined?: boolean } {
    if (opts.visibility === 'public') {
      const { own, rival, seated } = tournamentMatchFor(this.lobby.listedTournaments(), { trainerId: trainer.id, ...opts });
      const mine = seated ?? own;
      if (mine) return { tournament: mine };
      if (rival) {
        this.join(rival, trainer);
        return { tournament: rival, joined: true };
      }
    }
    const tournament = Tournament.create({ id: newId(), host: trainer, ...opts, at: now() });
    this.tournaments.save(tournament);
    this.watchSeat(tournament, trainer.id);
    if (opts.visibility === 'public') this.lobby.notifyAfterGrace();
    this.lobby.notify();
    return { tournament };
  }

  join(tournament: Tournament, trainer: Trainer): void {
    if (tournament.seatOf(trainer.id) !== -1) return;
    tournament.join(trainer);
    this.tournaments.save(tournament);
    this.watchSeat(tournament, trainer.id);
    this.afterSeatsChange(tournament);
  }

  leave(tournament: Tournament, trainer: Trainer): void {
    if (tournament.hostId === trainer.id) return this.close(tournament, trainer.id);
    if (!tournament.leave(trainer.id)) throw conflict('No estás en este torneo.');
    this.afterSeatsChange(tournament);
  }

  closeByHost(tournament: Tournament, trainer: Trainer): void {
    this.close(tournament, trainer.id);
  }

  setReady(tournament: Tournament, trainer: Trainer, ready: boolean): void {
    tournament.setReady(trainer.id, ready);
    this.afterSeatsChange(tournament);
  }

  addAis(tournament: Tournament, trainer: Trainer, { level, count }: { level: string; count: number }): void {
    this.skynet.assertOffered(level);
    tournament.addAis(trainer.id, level, count);
    this.afterSeatsChange(tournament);
  }

  skipMatch(tournament: Tournament, trainer: Trainer): void {
    const room = this.presence.findRoom(tournament.skippableMatch(trainer.id));
    if (room) this.previews.fastForward(room);
  }

  kick(id: string, trainer: Trainer, seat: string): Tournament {
    if (!/^\d+$/.test(seat)) throw notFound('No encontrado');
    const tournament = this.find(id);
    tournament.kick(trainer.id, Number(seat));
    this.afterSeatsChange(tournament);
    return tournament;
  }

  follow(ws: ClientConnection, id: string, token: string | undefined): Tournament | null {
    const tournament = this.tournaments.findById(id);
    if (!tournament) {
      ws.send({ type: 'error', error: 'Ese torneo no existe.' });
      return null;
    }
    if (token !== undefined) ws.signIn(this.accounts.authenticate(token));
    if (!ws.follow(tournament.id)) return null;
    this.presence.followTournament(tournament.id, ws);
    this.broadcast(tournament);
    return tournament;
  }

  unfollow(ws: ClientConnection): void {
    const tournament = ws.tourId ? this.tournaments.findById(ws.tourId) : undefined;
    if (!tournament) return;
    this.presence.unfollowTournament(tournament.id, ws);
    const { trainerId } = ws;
    if (trainerId && tournament.seatOf(trainerId) !== -1 && tournament.status === 'open') {
      this.watchSeat(tournament, trainerId);
      this.broadcast(tournament);
    }
  }

  broadcast(tournament: Tournament): void {
    for (const ws of this.presence.tournamentSockets(tournament.id))
      if (ws.open) ws.send({ type: 'tour', tournament: this.views.tournament(tournament, ws.trainerId) });
    if (tournament.visibility === 'public') this.lobby.notify();
  }

  private afterSeatsChange(tournament: Tournament): void {
    const at = now();
    const started = tournament.startIfReady({ at, firstMatchAt: at + this.timings.bracketDrawMs });
    this.tournaments.save(tournament);
    this.broadcast(tournament);
    if (!started) return;
    this.lobby.notify();
    this.timers.after(this.timings.bracketDrawMs, () => this.startMatch(tournament));
  }

  private close(tournament: Tournament, trainerId: string): void {
    tournament.close(trainerId);
    this.tournaments.save(tournament);
    this.broadcast(tournament);
    this.lobby.notify();
  }

  private watchSeat(tournament: Tournament, trainerId: string): void {
    const key = `${tournament.id}:${trainerId}`;
    clearTimeout(this.seatTimers.get(key));
    const timer = setTimeout(() => {
      this.seatTimers.delete(key);
      if (tournament.status !== 'open' || this.presence.inTournament(tournament.id, trainerId)) return;
      if (trainerId === tournament.hostId) return this.close(tournament, trainerId);
      if (tournament.leave(trainerId)) this.afterSeatsChange(tournament);
    }, this.timings.seatGraceMs);
    timer.unref();
    this.seatTimers.set(key, timer);
  }

  private seatTeam(tournament: Tournament, seat: Seat): RosterEntry[] {
    const ai = aiLevelOf(seat.id);
    if (ai) return tournament.mode === 'random' ? buildAiRandomParty() : buildAiTeam({ difficulty: ai });
    const trainer = this.trainers.byId(seat.id);
    if (!trainer?.roster.length) return buildAiRandomParty();
    return tournament.mode === 'random' ? randomParty(trainer.collection, Math.random, MATCH_RULES[tournament.format].slots) : trainer.teamSnapshot();
  }

  private player(tournament: Tournament, seat: Seat) {
    return { id: seat.id, name: seat.name, team: this.seatTeam(tournament, seat), ai: seat.ai };
  }

  private startMatch(tournament: Tournament): void {
    const next = tournament.startNextMatch(newId());
    if (!next) return;
    const allAi = (team: Seat[]) => team.every((seat) => seat.ai);
    const [home, away] = allAi(next.teamA) && !allAi(next.teamB) ? [next.teamB, next.teamA] : [next.teamA, next.teamB];
    const [host, hostPartner] = home;
    const [guest, guestPartner] = away;
    const challenge = Challenge.tournamentMatch({
      id: next.challengeId,
      host: this.player(tournament, host),
      guest: this.player(tournament, guest),
      ...(hostPartner && guestPartner ? { partners: { host: this.player(tournament, hostPartner), guest: this.player(tournament, guestPartner) } } : {}),
      mode: tournament.mode,
      tournamentId: tournament.id,
      round: next.round,
      match: next.index,
      at: now(),
    });
    this.challenges.save(challenge);
    this.tournaments.save(tournament);
    this.previews.startCountdown(this.presence.room(challenge), tournament.label(next));
    this.broadcast(tournament);
  }

  private matchFinished({ challenge }: MatchFinished): void {
    const spot = challenge.bracketSpot;
    const tournament = spot ? this.tournaments.findById(spot.tournamentId) : undefined;
    if (!spot || !tournament || tournament.status !== 'running') return;
    const at = now();
    const champion = tournament.matchFinished(spot, challenge.winnerId ?? null, {
      now: at,
      nextMatchAt: at + this.timings.betweenMatchesMs,
    });
    if (champion === null) this.timers.after(this.timings.betweenMatchesMs, () => this.startMatch(tournament));
    this.tournaments.save(tournament);
    this.broadcast(tournament);
  }
}

