import { aiSeatId, type AiLevel } from '../../combat/domain/ai.js';
import { conflict, forbidden } from '../../shared/domain/errors.js';
import { aiName, type BattleMode, type Visibility } from './challenge.js';

export const TOURNAMENT_SIZES = [4, 8, 16] as const;
export const TOURNAMENT_FORMATS = ['singles', 'duo'] as const;
export type TournamentFormat = (typeof TOURNAMENT_FORMATS)[number];
const TEAM_SIZE: Record<TournamentFormat, number> = { singles: 1, duo: 2 };

export const entryOfSeat = (format: TournamentFormat, seat: number): number => (seat === -1 ? -1 : seat - (seat % TEAM_SIZE[format]));

export const teamCountOf = ({ format, size }: { format: TournamentFormat; size: number }): number => size / TEAM_SIZE[format];
export type TournamentStatus = 'open' | 'running' | 'finished' | 'cancelled' | 'abandoned';

const ROUND_NAMES: Record<number, string> = { 1: 'Final', 2: 'Semifinal', 4: 'Cuartos de final', 8: 'Octavos de final' };

export interface Seat {
  id: string;
  name: string;
  ai: string | null;
  aiBase?: string;
  ready: boolean;
}

export interface BracketMatch {
  seatA: number | null;
  seatB: number | null;
  winner: number | null;
  challengeId: string | null;
  coinFlip?: boolean;
}

export type Bracket = BracketMatch[][];

export interface MatchRef {
  round: number;
  index: number;
}

interface Seated {
  size: number;
  seats: Seat[];
}

export const humanCount = (tournament: Pick<Seated, 'seats'>) => tournament.seats.filter((s) => !s.ai).length;

export function pendingArrivals({ players, followers, present }: { players: string[]; followers: string[]; present: (string | null)[] }): string[] {
  const here = new Set(present);
  return [...new Set([...players, ...followers])].filter((id) => !here.has(id));
}

export function viewersBehind(seenTurns: (number | undefined)[], turn: number): boolean {
  return seenTurns.some((seen) => (seen ?? 0) < turn);
}

export const isFull = (tournament: Seated) => tournament.seats.length >= tournament.size;
const allReady = (tournament: Seated) => isFull(tournament) && tournament.seats.every((s) => s.ready);

export function roundName(size: number, round: number): string {
  const matches = size / 2 ** (round + 1);
  return ROUND_NAMES[matches] ?? `Ronda ${round + 1}`;
}

function nextAiId(tournament: Pick<Seated, 'seats'>, level: AiLevel): string {
  let seatNumber = 1;
  while (tournament.seats.some((s) => s.id === aiSeatId(level, seatNumber))) seatNumber += 1;
  return aiSeatId(level, seatNumber);
}

function shuffledOrder(count: number, random = Math.random): number[] {
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

export function createBracket(order: number[]): Bracket {
  const rounds: Bracket = [];
  let size = order.length;
  rounds.push(Array.from({ length: size / 2 }, (_, i) => ({ seatA: order[2 * i], seatB: order[2 * i + 1], winner: null, challengeId: null })));
  for (size /= 2; size > 1; size /= 2) rounds.push(Array.from({ length: size / 2 }, () => ({ seatA: null, seatB: null, winner: null, challengeId: null })));
  return rounds;
}

export function nextMatch(bracket: Bracket): (MatchRef & { seatA: number; seatB: number }) | null {
  for (const [round, matches] of bracket.entries()) {
    for (const [index, { seatA, seatB, winner }] of matches.entries()) if (winner === null && seatA !== null && seatB !== null) return { round, index, seatA, seatB };
  }
  return null;
}

export function recordWinner(bracket: Bracket, { round, index }: MatchRef, winner: number): number | null {
  const match = bracket[round][index];
  if (winner !== match.seatA && winner !== match.seatB) throw conflict('Ese asiento no jugó esta pelea.');
  match.winner = winner;
  const next = bracket[round + 1]?.[Math.floor(index / 2)];
  if (next) next[index % 2 === 0 ? 'seatA' : 'seatB'] = winner;
  return next ? null : winner;
}

export function matchNumber(bracket: Bracket, { round, index }: MatchRef): number {
  return bracket.slice(0, round).reduce((n, r) => n + r.length, 0) + index + 1;
}

export function totalMatches(bracket: Bracket): number {
  return bracket.reduce((n, r) => n + r.length, 0);
}

export function tournamentMatchFor(tournaments: Tournament[], { trainerId, mode, size, format = 'singles' }: { trainerId: string; mode: BattleMode; size: number; format?: TournamentFormat }) {
  const same = tournaments.filter((t) => t.mode === mode && t.size === size && t.format === format && !isFull(t));
  return { own: same.find((t) => t.hostId === trainerId) ?? null, rival: same.find((t) => t.seatOf(trainerId) === -1) ?? null, seated: same.find((t) => t.seatOf(trainerId) > 0) ?? null };
}

interface TournamentBasics {
  id: string;
  hostId: string;
  mode: BattleMode;
  format: TournamentFormat;
  size: number;
  visibility: Visibility;
  createdAt: number;
  seats: Seat[];
}

type CurrentMatch = MatchRef & { challengeId: string };

interface Undrawn {
  startedAt?: undefined;
  bracket?: undefined;
  drawAt?: undefined;
  nextAt?: undefined;
  current?: undefined;
  champion?: undefined;
  finishedAt?: undefined;
}

interface Drawn {
  startedAt: number;
  bracket: Bracket;
  drawAt: number;
}

interface Unfinished {
  champion?: undefined;
  finishedAt?: undefined;
}

interface LobbyTournament extends TournamentBasics, Undrawn {
  status: 'open' | 'cancelled';
}

interface RunningTournament extends TournamentBasics, Drawn, Unfinished {
  status: 'running' | 'abandoned';
  nextAt: number | null;
  current: CurrentMatch | null;
}

interface FinishedTournament extends TournamentBasics, Drawn {
  status: 'finished';
  nextAt: null;
  current: null;
  champion: number;
  finishedAt: number;
}

export type TournamentState = LobbyTournament | RunningTournament | FinishedTournament;

export interface TournamentLabel {
  id: string;
  size: number;
  round: string;
  next: string | null;
  final: boolean;
  number: number;
  total: number;
}

const basicsOf = ({ status, startedAt, bracket, drawAt, nextAt, current, champion, finishedAt, ...basics }: TournamentState): TournamentBasics => basics;

export class Tournament {
  #state: TournamentState;

  private constructor(state: TournamentState) {
    this.#state = state;
  }

  static restore(state: TournamentState): Tournament {
    return new Tournament(state);
  }

  static create(input: { id: string; host: { id: string; name: string }; mode: BattleMode; format?: TournamentFormat; size: number; visibility: Visibility; at: number }): Tournament {
    const tournament = new Tournament({
      id: input.id,
      hostId: input.host.id,
      mode: input.mode,
      format: input.format ?? 'singles',
      size: input.size,
      visibility: input.visibility,
      status: 'open',
      createdAt: input.at,
      seats: [],
    });
    tournament.addSeat({ id: input.host.id, name: input.host.name, ai: null });
    return tournament;
  }

  get state(): Readonly<TournamentState> {
    return this.#state;
  }

  toJSON(): Readonly<TournamentState> {
    return this.#state;
  }

  get id(): string {
    return this.#state.id;
  }

  get hostId(): string {
    return this.#state.hostId;
  }

  get mode(): BattleMode {
    return this.#state.mode;
  }

  get format(): TournamentFormat {
    return this.#state.format;
  }

  get size(): number {
    return this.#state.size;
  }

  get teamCount(): number {
    return teamCountOf(this);
  }

  entryOf(seat: number): number {
    return entryOfSeat(this.format, seat);
  }

  teamOf(entry: number): Seat[] {
    return this.seats.slice(entry, entry + TEAM_SIZE[this.format]);
  }

  get visibility(): Visibility {
    return this.#state.visibility;
  }

  get status(): TournamentStatus {
    return this.#state.status;
  }

  get createdAt(): number {
    return this.#state.createdAt;
  }

  get seats(): Seat[] {
    return this.#state.seats;
  }

  get startedAt(): number | undefined {
    return this.#state.startedAt;
  }

  get bracket(): Bracket | undefined {
    return this.#state.bracket;
  }

  get drawAt(): number | undefined {
    return this.#state.drawAt;
  }

  get nextAt(): number | null | undefined {
    return this.#state.nextAt;
  }

  get current(): CurrentMatch | null | undefined {
    return this.#state.current;
  }

  get champion(): number | undefined {
    return this.#state.champion;
  }

  get finishedAt(): number | undefined {
    return this.#state.finishedAt;
  }

  seatOf(trainerId: string | null | undefined): number {
    return this.seats.findIndex((seat) => seat.id === trainerId);
  }

  private addSeat(seat: Omit<Seat, 'ready'>): void {
    if (isFull(this)) throw conflict('El torneo ya está lleno.');
    if (this.seatOf(seat.id) !== -1) throw conflict('Ya estás en este torneo.');
    this.seats.push({ ...seat, ready: !!seat.ai });
  }

  private assertHost(trainerId: string, action: string): void {
    if (trainerId !== this.hostId) throw forbidden(`Solo el dueño puede ${action}.`);
  }

  private assertLobby(): void {
    if (this.status !== 'open') throw conflict(this.status === 'cancelled' ? 'Este torneo se cerró.' : 'El torneo ya partió.');
  }

  private running(): RunningTournament {
    const state = this.#state;
    if (state.status !== 'running') throw conflict('El torneo no está en curso.');
    return state;
  }

  join(trainer: { id: string; name: string }): void {
    if (this.status !== 'open') throw conflict(this.status === 'running' || this.status === 'finished' ? 'Llegaste tarde: este torneo ya partió.' : 'Este torneo se cerró.');
    this.addSeat({ id: trainer.id, name: trainer.name, ai: null });
  }

  leave(trainerId: string): boolean {
    this.assertLobby();
    const seatIndex = this.seatOf(trainerId);
    if (seatIndex <= 0) return false;
    this.seats.splice(seatIndex, 1);
    return true;
  }

  kick(trainerId: string, index: number): void {
    this.assertHost(trainerId, 'quitar jugadores');
    this.assertLobby();
    if (index <= 0 || index >= this.seats.length) throw conflict('Ese asiento no se puede quitar.');
    this.seats.splice(index, 1);
  }

  setReady(trainerId: string, ready: boolean): void {
    this.assertLobby();
    const seatIndex = this.seatOf(trainerId);
    if (seatIndex === -1) throw conflict('No estás en este torneo.');
    this.seats[seatIndex].ready = !!ready;
  }

  addAis(trainerId: string, level: AiLevel, count: number): void {
    this.assertHost(trainerId, 'agregar IAs');
    this.assertLobby();
    const added = Math.max(1, Math.min(this.size - this.seats.length, count));
    for (let i = 0; i < added; i++) {
      const id = nextAiId(this, level);
      const { base, name } = aiName(level, this.seats.map((seat) => seat.aiBase));
      this.addSeat({ id, name, aiBase: base, ai: level });
    }
  }

  skippableMatch(trainerId: string): string {
    this.assertHost(trainerId, 'simular peleas');
    const state = this.#state;
    if (state.status !== 'running' || !state.current) throw conflict('No hay ninguna pelea en curso.');
    const { current } = state;
    const { seatA, seatB } = state.bracket[current.round][current.index];
    if (![seatA, seatB].every((entry) => entry !== null && this.teamOf(entry).every((seat) => seat.ai))) throw conflict('Solo se pueden simular las peleas entre IAs.');
    return current.challengeId;
  }

  close(trainerId: string): void {
    this.assertHost(trainerId, 'cerrar el torneo');
    this.assertLobby();
    this.#state = { ...basicsOf(this.#state), status: 'cancelled' };
  }

  recoverAfterRestart(): boolean {
    const state = this.#state;
    if (state.status !== 'running') return false;
    this.#state = { ...state, status: 'abandoned' };
    return true;
  }

  startIfReady({ at, firstMatchAt, random = Math.random }: { at: number; firstMatchAt: number; random?: () => number }): boolean {
    if (this.status !== 'open' || !allReady(this)) return false;
    const basics = basicsOf(this.#state);
    const teamSize = TEAM_SIZE[this.format];
    const seats = teamSize === 1 ? basics.seats : shuffledOrder(this.size, random).map((seat) => basics.seats[seat]);
    const entries = teamSize === 1 ? shuffledOrder(this.size, random) : Array.from({ length: this.teamCount }, (_, team) => team * teamSize);
    this.#state = {
      ...basics,
      seats,
      status: 'running',
      startedAt: at,
      bracket: createBracket(entries),
      drawAt: at,
      nextAt: firstMatchAt,
      current: null,
    };
    return true;
  }

  startNextMatch(challengeId: string): (MatchRef & { teamA: Seat[]; teamB: Seat[]; challengeId: string }) | null {
    const state = this.#state;
    if (state.status !== 'running') return null;
    const next = nextMatch(state.bracket);
    if (!next) return null;
    const { seatA, seatB, ...at } = next;
    state.bracket[at.round][at.index].challengeId = challengeId;
    this.#state = { ...state, current: { ...at, challengeId }, nextAt: null };
    return { ...at, teamA: this.teamOf(seatA), teamB: this.teamOf(seatB), challengeId };
  }

  matchFinished(at: MatchRef, winnerId: string | null, { now, nextMatchAt, random = Math.random }: { now: number; nextMatchAt: number; random?: () => number }): number | null {
    const state = this.running();
    const match = state.bracket[at.round][at.index];
    let winner = this.entryOf(this.seats.findIndex((seat) => seat.id === winnerId));
    if (winner === -1) {
      const { seatA: firstSeat, seatB: secondSeat } = match;
      if (firstSeat === null || secondSeat === null) throw conflict('Esa pelea todavía no tiene a sus dos asientos.');
      winner = random() < 0.5 ? firstSeat : secondSeat;
      match.coinFlip = true;
    }
    const champion = recordWinner(state.bracket, at, winner);
    this.#state =
      champion === null
        ? { ...state, current: null, nextAt: nextMatchAt }
        : { ...state, status: 'finished', nextAt: null, current: null, champion, finishedAt: now };
    return champion;
  }

  progress(): { played: number; total: number } {
    if (!this.bracket) return { played: 0, total: this.teamCount - 1 };
    return { played: this.bracket.flat().filter((m) => m.winner !== null).length, total: totalMatches(this.bracket) };
  }

  reachedBy(trainerId: string): string | null {
    const seat = this.entryOf(this.seatOf(trainerId));
    let reached = -1;
    this.bracket?.forEach((round, roundIndex) => round.forEach((match) => (match.seatA === seat || match.seatB === seat) && (reached = roundIndex)));
    return reached === -1 ? null : roundName(this.teamCount, reached);
  }

  stillPlaying(trainerId: string): boolean {
    const entry = this.entryOf(this.seatOf(trainerId));
    if (entry === -1) return false;
    const state = this.#state;
    if (state.status !== 'running') return state.status === 'open';
    return !state.bracket.flat().some((match) => match.winner !== null && match.winner !== entry && (match.seatA === entry || match.seatB === entry));
  }

  label(at: MatchRef): TournamentLabel | null {
    const { bracket } = this.#state;
    if (!bracket) return null;
    const final = at.round === bracket.length - 1;
    return { id: this.id, size: this.size, round: roundName(this.teamCount, at.round), next: final ? null : roundName(this.teamCount, at.round + 1), final, number: matchNumber(bracket, at), total: totalMatches(bracket) };
  }
}
