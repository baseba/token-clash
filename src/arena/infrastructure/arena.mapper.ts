import { compact } from '../../platform/database/compact.js';
import { Challenge, MATCH_FORMATS, type BattleMode, type ChallengeState, type ChallengeStatus, type Lineup, type Visibility } from '../domain/challenge.js';
import { Tournament, type Bracket, type TournamentState, type TournamentFormat, type TournamentStatus } from '../domain/tournament.js';
import type { challenges, ChallengeRow, MatchRow, SeatRow, tournamentMatches, TournamentRow, tournaments, tournamentSeats } from './arena.schema.js';

export function challengeToDomain(row: ChallengeRow): Challenge {
  return Challenge.restore(challengeStateOf(row));
}

function lineupOf(row: ChallengeRow): Lineup {
  const format = row.format === null ? 'singles' : MATCH_FORMATS.find((known) => known === row.format);
  switch (format) {
    case undefined:
      throw new Error(`La pelea ${row.id} tiene un formato desconocido: ${row.format}.`);
    case 'singles':
    case 'doubles':
      return { format };
    case 'duo':
      if (!row.partners) throw new Error(`La pelea ${row.id} es de parejas y no tiene a las parejas.`);
      return { format, hostPartner: row.partners.host, guestPartner: row.partners.guest };
  }
}

function challengeStateOf(row: ChallengeRow): ChallengeState {
  const basics = compact({
    id: row.id,
    mode: row.mode as BattleMode,
    visibility: row.visibility as Visibility,
    lineup: lineupOf(row),
    ai: row.ai ?? undefined,
    aiOnly: row.aiOnly ?? undefined,
    hostId: row.hostId,
    hostName: row.hostName,
    hostTeam: row.hostTeam,
    tournamentId: row.tournamentId ?? undefined,
    round: row.round ?? undefined,
    match: row.matchIndex ?? undefined,
    createdAt: row.createdAt,
    staging: row.staging ?? undefined,
  });
  const { guestId, guestName, guestTeam } = row;
  const seated = guestId !== null && guestName !== null && guestTeam !== null ? { guestId, guestName, guestTeam } : null;
  const status = row.status as ChallengeStatus;
  switch (status) {
    case 'open':
      return { ...basics, status };
    case 'cancelled':
    case 'expired':
      return seated ? { ...basics, status, ...seated } : { ...basics, status };
    case 'active':
    case 'abandoned':
      if (!seated) throw new Error(`La pelea ${row.id} no tiene rival.`);
      return { ...basics, status, ...seated };
    case 'finished': {
      const { turns, final, finishedAt, winnerId } = row;
      if (!seated || turns === null || final === null || finishedAt === null) throw new Error(`La pelea ${row.id} terminó sin su resultado.`);
      return { ...basics, status, ...seated, turns, final, finishedAt, ...(winnerId !== null ? { winnerId } : {}) };
    }
    default:
      throw new Error(`La pelea ${row.id} tiene un estado desconocido: ${row.status}.`);
  }
}

const partnersOf = (lineup: Lineup) => (lineup.format === 'duo' ? { host: lineup.hostPartner, guest: lineup.guestPartner } : null);

export function challengeToRow(challenge: Challenge): typeof challenges.$inferInsert {
  return {
    id: challenge.id,
    status: challenge.status,
    mode: challenge.mode,
    visibility: challenge.visibility,
    ai: challenge.ai ?? null,
    aiOnly: challenge.aiOnly ?? null,
    hostId: challenge.hostId,
    hostName: challenge.hostName,
    hostTeam: challenge.hostTeam ?? [],
    guestId: challenge.guestId ?? null,
    guestName: challenge.guestName ?? null,
    guestTeam: challenge.guestTeam ?? null,
    tournamentId: challenge.tournamentId ?? null,
    round: challenge.round ?? null,
    matchIndex: challenge.match ?? null,
    winnerId: challenge.winnerId ?? null,
    turns: challenge.turns ?? null,
    final: challenge.final ?? null,
    createdAt: challenge.createdAt,
    finishedAt: challenge.finishedAt ?? null,
    staging: challenge.staging ?? null,
    format: challenge.lineup.format,
    partners: partnersOf(challenge.lineup),
  };
}

export function tournamentToDomain(row: TournamentRow, seats: SeatRow[], matches: MatchRow[]): Tournament {
  return Tournament.restore(tournamentStateOf(row, seats, matches));
}

function bracketOf(matches: MatchRow[]): Bracket | null {
  if (!matches.length) return null;
  const bracket: Bracket = [];
  for (const row of [...matches].sort((x, y) => x.round - y.round || x.position - y.position)) {
    (bracket[row.round] ??= [])[row.position] = {
      seatA: row.seatA,
      seatB: row.seatB,
      winner: row.winner,
      challengeId: row.challengeId,
      ...(row.coinFlip ? { coinFlip: true } : {}),
    };
  }
  return bracket;
}

function tournamentStateOf(row: TournamentRow, seats: SeatRow[], matches: MatchRow[]): TournamentState {
  const basics = {
    id: row.id,
    hostId: row.hostId,
    mode: row.mode as BattleMode,
    format: row.format as TournamentFormat,
    size: row.size,
    visibility: row.visibility as Visibility,
    createdAt: row.createdAt,
    seats: [...seats].sort((a, b) => a.position - b.position).map((s) => ({ id: s.seatId, name: s.name, ai: s.ai ?? null, ...(s.aiBase ? { aiBase: s.aiBase } : {}), ready: s.ready })),
  };
  const status = row.status as TournamentStatus;
  if (status === 'open' || status === 'cancelled') return { ...basics, status };
  if (status !== 'running' && status !== 'abandoned' && status !== 'finished') throw new Error(`El torneo ${row.id} tiene un estado desconocido: ${row.status}.`);
  const bracket = bracketOf(matches);
  const { startedAt, drawAt } = row;
  if (bracket === null || startedAt === null || drawAt === null) throw new Error(`El torneo ${row.id} está ${status} sin su llave.`);
  const drawn = { ...basics, startedAt, bracket, drawAt };
  if (status === 'running' || status === 'abandoned') return { ...drawn, status, nextAt: row.nextAt, current: row.current };
  const { champion, finishedAt } = row;
  if (champion === null || finishedAt === null) throw new Error(`El torneo ${row.id} terminó sin campeón.`);
  return { ...drawn, status, nextAt: null, current: null, champion, finishedAt };
}

export function tournamentToRows(tournament: Tournament): {
  tournament: typeof tournaments.$inferInsert;
  seats: (typeof tournamentSeats.$inferInsert)[];
  matches: (typeof tournamentMatches.$inferInsert)[];
} {
  return {
    tournament: {
      id: tournament.id,
      hostId: tournament.hostId,
      mode: tournament.mode,
      format: tournament.format,
      size: tournament.size,
      visibility: tournament.visibility,
      status: tournament.status,
      createdAt: tournament.createdAt,
      startedAt: tournament.startedAt ?? null,
      drawAt: tournament.drawAt ?? null,
      nextAt: tournament.nextAt ?? null,
      current: tournament.current ?? null,
      champion: tournament.champion ?? null,
      finishedAt: tournament.finishedAt ?? null,
    },
    seats: tournament.seats.map((s, position) => ({
      tournamentId: tournament.id,
      position,
      seatId: s.id,
      name: s.name,
      ai: s.ai ?? null,
      aiBase: s.aiBase ?? null,
      ready: !!s.ready,
    })),
    matches: (tournament.bracket ?? []).flatMap((round, r) =>
      round.map((m, position) => ({
        tournamentId: tournament.id,
        round: r,
        position,
        seatA: m.seatA,
        seatB: m.seatB,
        winner: m.winner,
        coinFlip: m.coinFlip ?? null,
        challengeId: m.challengeId ?? null,
      })),
    ),
  };
}
