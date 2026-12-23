import { Injectable } from '@nestjs/common';
import { PARTY_SIZE } from '../../combat/domain/team-preview.js';
import { ChallengeRepository, TournamentRepository } from '../domain/arena.repositories.js';
import { isHumanDuel, type BattleMode, type Challenge, type ChallengeState, type Visibility } from '../domain/challenge.js';
import type { TournamentState, TournamentStatus } from '../domain/tournament.js';
import type { QueueFormat } from '../domain/party.js';
import { ArenaViews } from './arena-views.js';
import { Parties } from './lobby.service.js';
import { Presence } from './presence.js';

export interface SharedTrainer {
  name: string;
  avatar: string;
}

export interface SharedDuel {
  open: boolean;
  mode: BattleMode;
  visibility: Visibility;
  host: SharedTrainer;
  partySize: number;
}

export interface SharedTournament {
  status: TournamentStatus;
  mode: BattleMode;
  visibility: Visibility;
  size: number;
  host: string;
  seats: SharedTrainer[];
}

export type SeatedRoom = { kind: 'battle'; id: string; open: boolean } | { kind: 'tournament'; id: string } | { kind: 'queue'; id: string; format: QueueFormat };

@Injectable()
export class ArenaQueries {
  constructor(
    private readonly challenges: ChallengeRepository,
    private readonly tournaments: TournamentRepository,
    private readonly presence: Presence,
    private readonly views: ArenaViews,
    private readonly parties: Parties,
  ) {}

  allChallenges(): readonly ChallengeState[] {
    return this.challenges.all().map((challenge) => challenge.state);
  }

  allTournaments(): readonly TournamentState[] {
    return this.tournaments.all().map((tournament) => tournament.state);
  }

  roomsOf(trainerId: string): SeatedRoom[] {
    const battles = this.challenges.all().filter((challenge) => (challenge.status === 'open' || challenge.status === 'active') && challenge.isPlayer(trainerId));
    const fighting = new Set(battles.map((challenge) => challenge.tournamentId));
    const tournaments = this.tournaments.all().filter((tournament) => !fighting.has(tournament.id) && tournament.stillPlaying(trainerId));
    const queues = [...this.parties.values()].filter((party) => party.waiting && party.isMember(trainerId));
    return [
      ...battles.map((challenge) => ({ kind: 'battle' as const, id: challenge.id, open: challenge.status === 'open' })),
      ...tournaments.map((tournament) => ({ kind: 'tournament' as const, id: tournament.id })),
      ...queues.map((party) => ({ kind: 'queue' as const, id: party.id, format: party.format })),
    ];
  }

  challengeStatus(id: string): Challenge['status'] | null {
    return this.challenges.findById(id)?.status ?? null;
  }

  sharedDuel(id: string): SharedDuel | null {
    const challenge = this.challenges.findById(id);
    if (!challenge) return null;
    return {
      open: challenge.status === 'open' && isHumanDuel(challenge),
      mode: challenge.mode,
      visibility: challenge.visibility,
      host: { name: this.views.nameOf(challenge.hostId, challenge.hostName) ?? challenge.hostName, avatar: this.views.avatarOf(challenge.hostId, challenge) },
      partySize: PARTY_SIZE,
    };
  }

  sharedTournament(id: string): SharedTournament | null {
    const tournament = this.tournaments.findById(id);
    if (!tournament) return null;
    const room = { id: tournament.id, tournamentId: tournament.id };
    const seats = tournament.seats.map((seat) => ({ name: this.views.nameOf(seat.ai ? null : seat.id, seat.name) ?? seat.name, avatar: this.views.avatarOf(seat.id, room) }));
    return {
      status: tournament.status,
      mode: tournament.mode,
      visibility: tournament.visibility,
      size: tournament.size,
      host: this.views.nameOf(tournament.hostId, tournament.seats.find((seat) => seat.id === tournament.hostId)?.name) ?? '',
      seats,
    };
  }

  liveBattles(): number {
    return this.presence.liveBattles();
  }

  busyRooms(): number {
    return this.presence.busyRooms();
  }
}
