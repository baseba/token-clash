import { Injectable } from '@nestjs/common';
import { buildFighter } from '../../combat/domain/fighter.js';
import { aiFrame, aiLevelOf } from '../../combat/domain/ai.js';
import { aiBallFor, DEFAULT_BALL } from '../../catalog/domain/shop.js';
import { STARTER_SPRITES, trainerSpriteFor } from '../../catalog/domain/trainer-sprites.js';
import { PARTY_SIZE } from '../../combat/domain/team-preview.js';
import { SkynetService } from '../../combat/application/skynet.service.js';
import { TrainersService } from '../../trainers/application/trainers.service.js';
import { TournamentRepository } from '../domain/arena.repositories.js';
import type { Challenge, Seat, Staging } from '../domain/challenge.js';
import type { Party } from '../domain/party.js';
import { humanCount, roundName, type Tournament } from '../domain/tournament.js';
import { Presence, type BattlePhase, type CountdownPlayer } from './presence.js';

const stagingView = ({ aiPicks, ...look }: Staging) => look;

@Injectable()
export class ArenaViews {
  constructor(
    private readonly trainers: TrainersService,
    private readonly tournaments: TournamentRepository,
    private readonly presence: Presence,
    private readonly skynet: SkynetService,
  ) {}

  nameOf(id: string | null | undefined, fallback: string): string;
  nameOf(id: string | null | undefined, fallback?: string): string | undefined;
  nameOf(id: string | null | undefined, fallback?: string): string | undefined {
    return this.trainers.byId(id)?.name ?? fallback;
  }

  challenge(challenge: Challenge, viewerId: string | null = null) {
    const host = this.trainers.byId(challenge.hostId);
    const hostTeam = (challenge.status === 'finished' || challenge.mode !== 'random'
      ? challenge.hostTeam
      : []).map((e) => buildFighter(e));
    const spot = challenge.bracketSpot;
    const tournament = spot ? this.tournaments.findById(spot.tournamentId) : undefined;
    return {
      id: challenge.id,
      status: challenge.status,
      mode: challenge.mode,
      format: challenge.lineup.format,
      ai: challenge.ai ?? null,
      visibility: challenge.visibility,
      tournament: tournament && spot ? tournament.label(spot) : null,
      createdAt: challenge.createdAt,
      host: { id: challenge.hostId, name: host?.name ?? challenge.hostName, avatar: this.avatarOf(challenge.hostId, challenge), frame: this.frameOf(challenge.hostId) },
      guest: challenge.guestId ? { id: challenge.guestId, name: this.nameOf(challenge.guestId, challenge.guestName), avatar: this.avatarOf(challenge.guestId, challenge), frame: this.frameOf(challenge.guestId) } : null,
      hostTeam: viewerId === challenge.hostId || challenge.status === 'finished' ? hostTeam : [],
      hostTeamSize: challenge.mode === 'random' ? Math.min(PARTY_SIZE, host?.roster.length ?? 0) : hostTeam.length,
      winnerId: challenge.winnerId ?? null,
      turns: challenge.turns ?? null,
      final: challenge.final ?? null,
      staging: challenge.staging ? stagingView(challenge.staging) : null,
    };
  }

  room(challenge: Challenge, viewerId: string | null) {
    const host = this.trainers.byId(challenge.hostId);
    return {
      id: challenge.id,
      kind: 'duel',
      mode: challenge.mode,
      createdAt: challenge.createdAt,
      host: { name: host?.name ?? challenge.hostName, avatar: this.avatarOf(challenge.hostId, challenge), frame: this.frameOf(challenge.hostId), wins: host?.wins ?? 0, losses: host?.losses ?? 0 },
      mine: challenge.hostId === viewerId,
    };
  }

  liveBattle(challenge: Challenge, phase: BattlePhase, tournament: Tournament | undefined) {
    return {
      id: challenge.id,
      mode: challenge.mode,
      startedAt: phase.startedAt,
      sides: phase.battle.seats.map((seat) => ({ name: seat.name, avatar: seat.avatar, frame: seat.frame, ai: aiLevelOf(seat.trainerId) ?? null })),
      tournament: tournament ? { id: tournament.id, size: tournament.size } : null,
    };
  }

  partyRoom(party: Party, viewerId: string | null) {
    const host = this.trainers.byId(party.leaderId);
    return {
      id: party.id,
      kind: 'party',
      mode: party.mode,
      size: party.seats.length,
      filled: party.seats.filter(Boolean).length,
      createdAt: party.openedAt,
      host: { name: host?.name ?? party.seats[0]?.name, avatar: this.avatarOf(party.leaderId, { id: party.id, tournamentId: undefined }), frame: this.frameOf(party.leaderId), wins: host?.wins ?? 0, losses: host?.losses ?? 0 },
      mine: party.isMember(viewerId),
    };
  }

  tournamentRoom(tournament: Tournament, viewerId: string | null) {
    const host = this.trainers.byId(tournament.hostId);
    return {
      id: tournament.id,
      kind: 'tournament',
      mode: tournament.mode,
      format: tournament.format,
      size: tournament.size,
      filled: tournament.seats.length,
      createdAt: tournament.createdAt,
      host: { name: host?.name ?? tournament.seats[0]?.name, wins: host?.wins ?? 0, losses: host?.losses ?? 0 },
      mine: tournament.seatOf(viewerId) !== -1,
    };
  }

  tournament(tournament: Tournament, viewerId: string | null = null) {
    const you = tournament.seatOf(viewerId);
    return {
      id: tournament.id,
      status: tournament.status,
      mode: tournament.mode,
      format: tournament.format,
      size: tournament.size,
      visibility: tournament.visibility,
      createdAt: tournament.createdAt,
      hostId: tournament.hostId,
      host: viewerId === tournament.hostId,
      you: you === -1 ? null : you,
      seats: tournament.seats.map((seat) => {
        const trainer = seat.ai ? undefined : this.trainers.byId(seat.id);
        return {
          name: seat.name,
          avatar: this.avatarOf(seat.id, { id: tournament.id, tournamentId: tournament.id }),
          frame: this.frameOf(seat.id),
          ai: seat.ai ?? null,
          ready: seat.ready,
          online: seat.ai ? true : this.presence.inTournament(tournament.id, seat.id),
          wins: trainer?.wins ?? 0,
          losses: trainer?.losses ?? 0,
          rosterSize: trainer?.roster.length ?? 0,
        };
      }),
      rounds: (tournament.bracket ?? []).map((round, i) => ({
        name: roundName(tournament.teamCount, i),
        matches: round.map((m) => ({ seatA: m.seatA, seatB: m.seatB, winner: m.winner, coinFlip: !!m.coinFlip, challengeId: m.challengeId })),
      })),
      current: tournament.current ?? null,
      drawAt: tournament.drawAt ?? null,
      nextAt: tournament.nextAt ?? null,
      champion: tournament.champion ?? null,
      ...tournament.progress(),
      aiLevels: this.skynet.aiLevels,
      serverNow: Date.now(),
    };
  }

  pastChallenge(challenge: Challenge, trainerId: string) {
    const side = challenge.sideOf(trainerId);
    const seatsOn = (wanted: number) => challenge.seats().filter((seat) => seat.side === wanted);
    const seatName = (seat: Seat | undefined) => (seat ? this.nameOf(seat.id, seat.name) : null);
    return {
      id: challenge.id,
      status: challenge.status,
      mode: challenge.mode,
      format: challenge.lineup.format,
      ai: challenge.ai ?? null,
      visibility: challenge.visibility,
      createdAt: challenge.createdAt,
      opponent: side === 0
        ? (challenge.guestId ? (this.nameOf(challenge.guestId, challenge.guestName) ?? null) : null)
        : this.nameOf(challenge.hostId, challenge.hostName),
      ...(challenge.lineup.format === 'duo' && side !== null ? { partner: seatName(seatsOn(side).find((seat) => seat.id !== trainerId)), opponentPartner: seatName(seatsOn(1 - side)[1]) } : {}),
      won: challenge.wonBy(trainerId),
      mine: challenge.hostId === trainerId,
    };
  }

  pastTournament(tournament: Tournament, trainerId: string) {
    return {
      id: tournament.id,
      size: tournament.size,
      mode: tournament.mode,
      status: tournament.status,
      humans: humanCount(tournament),
      createdAt: tournament.createdAt,
      champion: tournament.champion === tournament.entryOf(tournament.seatOf(trainerId)),
      reached: tournament.reachedBy(trainerId),
    };
  }

  avatarOf(id: string, room: Pick<Challenge, 'id' | 'tournamentId'> & Partial<Pick<Challenge, 'guestId' | 'staging'>>): string {
    if (room.staging && id === room.guestId) return room.staging.guestAvatar;
    if (aiLevelOf(id)) return trainerSpriteFor(`${room.tournamentId ?? room.id}:${id}`);
    return this.trainers.byId(id)?.look ?? trainerSpriteFor(id, STARTER_SPRITES);
  }

  frameOf(id: string): string | null {
    const level = aiLevelOf(id);
    return level ? aiFrame(level) : this.trainers.byId(id)?.equipped?.frame ?? null;
  }

  ballOf(id: string): string {
    if (aiLevelOf(id)) return aiBallFor(Math.random());
    return this.trainers.byId(id)?.ball ?? DEFAULT_BALL;
  }

  countdownPlayers(challenge: Challenge): CountdownPlayer[] {
    const seats = challenge.seats();
    return [0, 1].map((side) => {
      const [captain, partner] = seats.filter((seat) => seat.side === side);
      const player = this.countdownPlayer(captain.id, captain.name, challenge);
      return partner ? { ...player, partner: this.countdownPlayer(partner.id, partner.name, challenge) } : player;
    });
  }

  countdownPlayer(id: string, fallbackName: string, challenge: Challenge): CountdownPlayer {
    const avatar = this.avatarOf(id, challenge);
    const frame = this.frameOf(id);
    const level = aiLevelOf(id);
    if (level) return { id, name: fallbackName, avatar, frame, ai: level, wins: 0, losses: 0, rosterSize: 0, shinies: 0 };
    const trainer = this.trainers.byId(id);
    return {
      id,
      name: trainer?.name ?? fallbackName,
      avatar,
      frame,
      ai: null,
      wins: trainer?.wins ?? 0,
      losses: trainer?.losses ?? 0,
      rosterSize: trainer?.roster.length ?? 0,
      shinies: trainer?.roster.filter((e) => e.shiny).length ?? 0,
    };
  }
}
