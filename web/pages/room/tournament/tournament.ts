import type { AiLevel, BattleMode } from '../../../lib/battle.ts';
import type { Seat } from '../SeatCard.tsx';
import { trainerShort } from '../names.ts';

export const ROOM_ID = /^[A-Za-z0-9_-]{4,20}$/;
export const BRACKET_HOLD_MS = 4000;
export const DRAW_SPIN_MS = 1200;
export const DRAW_STEP_MS = 220;
export const DRAW_TAIL_MS = 400;
export const DRAW_START_WINDOW_MS = 4000;
export const DRAW_LABEL_WINDOW_MS = 5000;
export const COUNTDOWN_TICK_MS = 250;

export type TournamentStatus = 'open' | 'running' | 'finished' | 'cancelled' | 'abandoned';

export interface TournamentSeat extends Seat {
  ai: AiLevel | null;
  rosterSize?: number;
}

export interface TournamentMatch {
  seatA: number | null;
  seatB: number | null;
  winner: number | null;
  coinFlip: boolean;
  challengeId: string | null;
}

export interface TournamentRound {
  name: string;
  matches: TournamentMatch[];
}

interface TournamentBasics {
  id: string;
  mode: BattleMode;
  format?: 'singles' | 'duo';
  size: number;
  visibility: 'public' | 'private';
  createdAt?: number;
  hostId?: string;
  host: boolean;
  you: number | null;
  seats: TournamentSeat[];
  rounds: TournamentRound[];
  played: number;
  total: number;
  aiLevels: AiLevel[];
  serverNow: number;
}

interface Undrawn {
  current: null;
  drawAt: null;
  nextAt: null;
  champion: null;
}

interface LobbyTournament extends TournamentBasics, Undrawn {
  status: 'open' | 'cancelled';
}

interface RunningTournament extends TournamentBasics {
  status: 'running' | 'abandoned';
  current: { round: number; index: number; challengeId: string } | null;
  drawAt: number;
  nextAt: number | null;
  champion: null;
}

interface FinishedTournament extends TournamentBasics {
  status: 'finished';
  current: null;
  drawAt: number;
  nextAt: null;
  champion: number;
}

export type Tournament = LobbyTournament | RunningTournament | FinishedTournament;

export const STATUS_LABEL: Record<TournamentStatus, string> = { open: 'Esperando jugadores', running: 'En juego', finished: 'Terminado', cancelled: 'Cerrado', abandoned: 'Cortado' };

export const tournamentPath = (id: string): string => `/t/${id}`;
export const tournamentTitle = (tournament: Pick<Tournament, 'size'>): string => `Torneo de ${tournament.size} · Token Clash`;
export const frameKey = (tournament: Tournament): string => JSON.stringify({ ...tournament, serverNow: 0 });
export const isClosed = (tournament: Pick<Tournament, 'status'>): boolean => tournament.status === 'cancelled' || tournament.status === 'abandoned';
export const isSeated = (tournament: Pick<Tournament, 'you'>): boolean => tournament.you !== null && tournament.you !== undefined;
export const freeSeats = (tournament: Pick<Tournament, 'size' | 'seats'>): number => tournament.size - tournament.seats.length;

export function lobbyCount(tournament: Pick<Tournament, 'size' | 'seats'>): string {
  const free = freeSeats(tournament);
  const missing = free ? `Faltan ${free} ${free === 1 ? 'jugador' : 'jugadores'}` : `${tournament.seats.filter((seat) => seat.ready).length} de ${tournament.size} listos`;
  return `${tournament.seats.length}/${tournament.size} jugadores · ${missing}`;
}

export function seedOf(tournament: Pick<Tournament, 'rounds'>, seat: number): number | null {
  const position = tournament.rounds[0]?.matches.flatMap((match) => [match.seatA, match.seatB]).indexOf(seat);
  return position === undefined || position === -1 ? null : position + 1;
}

export const matchNumber = (tournament: Pick<Tournament, 'rounds'>, round: number, index: number): number =>
  tournament.rounds.slice(0, round).reduce((count, earlier) => count + earlier.matches.length, 0) + index + 1;

export interface MatchAt {
  round: number;
  index: number;
}

export function upcomingMatch(tournament: Pick<Tournament, 'current' | 'rounds'>): MatchAt | null {
  if (tournament.current) return null;
  for (const [round, { matches }] of tournament.rounds.entries()) {
    const index = matches.findIndex((match) => match.winner === null && match.seatA !== null && match.seatB !== null);
    if (index !== -1) return { round, index };
  }
  return null;
}

export function roundState(tournament: Pick<Tournament, 'current' | 'rounds'>, round: number): 'done' | 'now' | 'later' {
  const { matches } = tournament.rounds[round];
  if (matches.every((match) => match.winner !== null)) return 'done';
  return tournament.current?.round === round || upcomingMatch(tournament)?.round === round ? 'now' : 'later';
}

export function runnerUp(tournament: Pick<Tournament, 'rounds' | 'seats' | 'format'>): string | null {
  const final = tournament.rounds.at(-1)?.matches[0];
  if (!final || final.winner === null) return null;
  const loser = final.winner === final.seatA ? final.seatB : final.seatA;
  return loser === null || !tournament.seats[loser] ? null : entryName(tournament, loser, trainerShort);
}

const teamSize = (tournament: Pick<Tournament, 'format'>): number => (tournament.format === 'duo' ? 2 : 1);

export const entryOf = (tournament: Pick<Tournament, 'format'>, seat: number | null): number | null => (seat === null ? null : seat - (seat % teamSize(tournament)));

export const teamAt = (tournament: Pick<Tournament, 'format' | 'seats'>, entry: number): TournamentSeat[] => tournament.seats.slice(entry, entry + teamSize(tournament));

export const entryName = (tournament: Pick<Tournament, 'format' | 'seats'>, entry: number, label: (name: string) => string = (name) => name): string =>
  teamAt(tournament, entry).map((seat) => label(seat.name)).join(' y ');

export const playsIn = (tournament: Pick<Tournament, 'you' | 'format'>, match: Pick<TournamentMatch, 'seatA' | 'seatB'>): boolean => {
  const yours = entryOf(tournament, tournament.you);
  return yours !== null && (match.seatA === yours || match.seatB === yours);
};

export const skippableBy = (tournament: Pick<Tournament, 'host' | 'seats' | 'format'>, match: Pick<TournamentMatch, 'seatA' | 'seatB'>): boolean =>
  tournament.host && [match.seatA, match.seatB].every((entry) => entry !== null && teamAt(tournament, entry).every((seat) => Boolean(seat.ai)));

export function matchAt(tournament: Pick<Tournament, 'rounds'>, challengeId: string): MatchAt | null {
  for (const [round, { matches }] of tournament.rounds.entries()) {
    const index = matches.findIndex((match) => match.challengeId === challengeId);
    if (index !== -1) return { round, index };
  }
  return null;
}

export function advanceTarget(tournament: Pick<Tournament, 'rounds'>, played: MatchAt): { round: number; index: number; side: 'seatA' | 'seatB' } | 'trophy' {
  if (played.round + 1 >= tournament.rounds.length) return 'trophy';
  return { round: played.round + 1, index: Math.floor(played.index / 2), side: played.index % 2 ? 'seatB' : 'seatA' };
}

export const isDrawing = (tournament: Pick<Tournament, 'drawAt'>, serverNow: number, window: number): boolean => Boolean(tournament.drawAt && serverNow - tournament.drawAt < window);

export const secondsLeft = (nextAt: number, serverNow: number): number => Math.max(0, Math.ceil((nextAt - serverNow) / 1000));

export const drawDuration = (size: number): number => DRAW_SPIN_MS + size * DRAW_STEP_MS + DRAW_TAIL_MS;

export const followDelay = (now: number, arrivedHoldUntil: number, busyUntil: number): number => Math.max(0, arrivedHoldUntil - now, busyUntil - now);
