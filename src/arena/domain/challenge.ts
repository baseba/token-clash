import type { RosterEntry } from '../../catalog/domain/roster-entry.js';
import { uniqueSpecies } from '../../catalog/domain/variant.js';
import { conflict, type DomainError, forbidden, gone, invalid } from '../../shared/domain/errors.js';

export type ChallengeStatus = 'open' | 'active' | 'finished' | 'cancelled' | 'abandoned' | 'expired';

export const ROOM_MAX_AGE_MS = 20 * 60_000;
export const AI_NAMES = ['crubio ai', 'andy ai', 'bryan ai', 'esteban ai', 'ferlo ai', 'gon ai', 'joa ai', 'nacho juan ai', 'nico santi ai', 'nora ai', 'valde ai', 'mirror ai', 'tom ai', 'yuwen ai', 'alvaro ai'];
const DIFFICULTY_NAMES: Record<string, string> = { easy: 'fácil', mid: 'media', hard: 'difícil', veryhard: 'muy difícil', skynet: 'skynet' };
export const BATTLE_MODES = ['team', 'random'] as const;
export type BattleMode = (typeof BATTLE_MODES)[number];
export const VISIBILITIES = ['public', 'private'] as const;
export type Visibility = (typeof VISIBILITIES)[number];
export const MATCH_FORMATS = ['singles', 'doubles', 'duo'] as const;
export type MatchFormat = (typeof MATCH_FORMATS)[number];
export const MATCH_RULES: Record<MatchFormat, { slots: 1 | 2; picks: number; partySize: 1 | 2 }> = {
  singles: { slots: 1, picks: 3, partySize: 1 },
  doubles: { slots: 2, picks: 4, partySize: 1 },
  duo: { slots: 2, picks: 3, partySize: 2 },
};
export interface Staging {
  scene: string;
  music: string;
  guestAvatar: string;
  returnTo: string;
  label?: string;
  aiPicks?: number[];
  guestSays?: { lose: string; win: string };
}

export interface FinalBattleState {
  winner: number | null;
  sides: { team: { uid?: string; hp?: number; speciesName?: string; sprite?: string; types?: string[]; hidden?: boolean }[] }[];
  [key: string]: unknown;
}

interface ChallengeBasics {
  id: string;
  hostId: string;
  hostName: string;
  hostTeam: RosterEntry[];
  createdAt: number;
  mode: BattleMode;
  visibility: Visibility;
  lineup: Lineup;
  ai?: string | null;
  aiOnly?: boolean;
  tournamentId?: string;
  round?: number;
  match?: number;
  staging?: Staging;
}

export interface Guest {
  id: string;
  name: string;
  team: RosterEntry[];
}

export type Lineup = { format: 'singles' | 'doubles' } | { format: 'duo'; hostPartner: Guest; guestPartner: Guest | null };

export const SINGLES: Lineup = { format: 'singles' };

const TWO_SLOT_TURN_FACTOR = 1.5;

export type Opponent = 'room' | 'ai' | 'queue';

export interface Partners {
  host: Guest | null;
  guest: Guest | null;
}

export function lineupFor(format: MatchFormat, { opponent, partners }: { opponent: Opponent; partners?: Partners }): Lineup {
  switch (format) {
    case 'singles':
      return SINGLES;
    case 'doubles':
      if (opponent === 'room') throw invalid('Por ahora los dobles se juegan contra la IA o en la solocola.');
      return { format };
    case 'duo':
      return duoLineup(opponent, partners);
  }
}

function duoLineup(opponent: Opponent, partners: Partners | undefined): Lineup {
  if (opponent !== 'queue') throw invalid('El 2 vs 2 se arma en su sala: invita a tus amigos, busca jugadores o siéntate con IAs.');
  if (!partners?.host || !partners.guest) throw invalid('Faltan jugadores en la sala 2 vs 2.');
  return { format: 'duo', hostPartner: partners.host, guestPartner: partners.guest };
}

const partnerOf = ({ id, name, team }: Guest): Guest => ({ id, name, team });

export function picksFor(format: MatchFormat, { partnered }: { partnered: boolean }): number {
  return format === 'duo' && !partnered ? MATCH_RULES.doubles.picks : MATCH_RULES[format].picks;
}

export function teamBlocker(format: MatchFormat, team: readonly RosterEntry[]): DomainError | null {
  const { slots } = MATCH_RULES[format];
  return format !== 'singles' && team.length < slots ? invalid(`Para pelear dobles necesitas al menos ${slots} Pokémon.`) : null;
}

function partnersBlocker(lineup: Lineup): DomainError | null {
  if (lineup.format !== 'duo') return null;
  const partners = [lineup.hostPartner, ...(lineup.guestPartner ? [lineup.guestPartner] : [])];
  return partners.map((partner) => teamBlocker(lineup.format, partner.team)).find((blocked) => blocked !== null) ?? null;
}

export function turnLimitFor(format: MatchFormat, baseMs: number): number {
  const { slots, partySize } = MATCH_RULES[format];
  return slots > partySize ? Math.round(baseMs * TWO_SLOT_TURN_FACTOR) : baseMs;
}

export interface Seat extends Guest {
  side: 0 | 1;
}

interface Seated {
  guestId: string;
  guestName: string;
  guestTeam: RosterEntry[];
}

interface Unseated {
  guestId?: undefined;
  guestName?: undefined;
  guestTeam?: undefined;
}

interface Unfinished {
  winnerId?: undefined;
  turns?: undefined;
  final?: undefined;
  finishedAt?: undefined;
}

interface OpenChallenge extends ChallengeBasics, Unseated, Unfinished {
  status: 'open';
}

interface PlayingChallenge extends ChallengeBasics, Seated, Unfinished {
  status: 'active' | 'abandoned';
}

interface FinishedChallenge extends ChallengeBasics, Seated {
  status: 'finished';
  winnerId?: string | null;
  turns: number;
  final: FinalBattleState;
  finishedAt: number;
}

interface Closed extends ChallengeBasics, Unfinished {
  status: 'cancelled' | 'expired';
}

type ClosedChallenge = Closed & (Seated | Unseated);

export type ChallengeState = OpenChallenge | PlayingChallenge | FinishedChallenge | ClosedChallenge;

export function aiName(level: string, taken?: readonly (string | undefined)[], random = Math.random): { base: string; name: string } {
  const used = new Set(taken);
  const free = AI_NAMES.filter((n) => !used.has(n));
  const pool = free.length ? free : AI_NAMES;
  const base = pool[Math.floor(random() * pool.length)];
  return { base, name: `${base} - ${DIFFICULTY_NAMES[level] ?? level}` };
}

export const isHumanMatch = (challenge: Pick<ChallengeState, 'ai' | 'tournamentId'>): boolean => !challenge.ai && !challenge.tournamentId;

export const isQueueMatch = (challenge: Pick<ChallengeState, 'ai' | 'tournamentId' | 'lineup'>): boolean => isHumanMatch(challenge) && challenge.lineup.format !== 'singles';

export const isHumanDuel = (challenge: Pick<ChallengeState, 'ai' | 'tournamentId' | 'lineup'>): boolean => isHumanMatch(challenge) && challenge.lineup.format === 'singles';

interface Player {
  id: string;
  name: string;
}

const basicsOf = ({ status, guestId, guestName, guestTeam, winnerId, turns, final, finishedAt, ...basics }: ChallengeState): ChallengeBasics => basics;

const guestOf = (state: Seated): Guest => ({ id: state.guestId, name: state.guestName, team: state.guestTeam });

const seatedIn = ({ guestId, guestName, guestTeam }: ChallengeState): Seated | null => (guestId === undefined ? null : { guestId, guestName, guestTeam });

export function seatsOf(state: ChallengeState): Seat[] {
  const seated = seatedIn(state);
  const { lineup } = state;
  const partners = lineup.format === 'duo' ? lineup : null;
  return [
    { id: state.hostId, name: state.hostName, team: state.hostTeam, side: 0 as const },
    ...(seated ? [{ ...guestOf(seated), side: 1 as const }] : []),
    ...(partners ? [{ ...partners.hostPartner, side: 0 as const }] : []),
    ...(partners?.guestPartner ? [{ ...partners.guestPartner, side: 1 as const }] : []),
  ];
}

export function sideOf(state: ChallengeState, trainerId: string | null | undefined): 0 | 1 | null {
  return seatsOf(state).find((seat) => seat.id === trainerId)?.side ?? null;
}

export function wonBy(state: ChallengeState, trainerId: string): boolean | null {
  if (state.status !== 'finished') return null;
  const side = sideOf(state, trainerId);
  return side !== null && sideOf(state, state.winnerId) === side;
}

export class Challenge {
  #state: ChallengeState;

  private constructor(state: ChallengeState) {
    this.#state = state;
  }

  static restore(state: ChallengeState): Challenge {
    return new Challenge(state);
  }

  get state(): Readonly<ChallengeState> {
    return this.#state;
  }

  toJSON(): Readonly<ChallengeState> {
    return this.#state;
  }

  get id(): string {
    return this.#state.id;
  }

  get hostId(): string {
    return this.#state.hostId;
  }

  get hostName(): string {
    return this.#state.hostName;
  }

  get hostTeam(): RosterEntry[] {
    return this.#state.hostTeam;
  }

  get status(): ChallengeStatus {
    return this.#state.status;
  }

  get createdAt(): number {
    return this.#state.createdAt;
  }

  get mode(): BattleMode {
    return this.#state.mode;
  }

  get visibility(): Visibility {
    return this.#state.visibility;
  }

  get lineup(): Lineup {
    return this.#state.lineup;
  }

  get ai(): string | null | undefined {
    return this.#state.ai;
  }

  get aiOnly(): boolean | undefined {
    return this.#state.aiOnly;
  }

  get tournamentId(): string | undefined {
    return this.#state.tournamentId;
  }

  get round(): number | undefined {
    return this.#state.round;
  }

  get match(): number | undefined {
    return this.#state.match;
  }

  get staging(): Staging | undefined {
    return this.#state.staging;
  }

  get guestId(): string | undefined {
    return this.#state.guestId;
  }

  get guestName(): string | undefined {
    return this.#state.guestName;
  }

  get guestTeam(): RosterEntry[] | undefined {
    return this.#state.guestTeam;
  }

  get guest(): Guest | null {
    const seated = seatedIn(this.#state);
    return seated && guestOf(seated);
  }

  get winnerId(): string | null | undefined {
    return this.#state.winnerId;
  }

  get turns(): number | undefined {
    return this.#state.turns;
  }

  get final(): FinalBattleState | undefined {
    return this.#state.final;
  }

  get finishedAt(): number | undefined {
    return this.#state.finishedAt;
  }

  get bracketSpot(): { tournamentId: string; round: number; index: number } | null {
    const { tournamentId, round, match } = this.#state;
    return tournamentId !== undefined && round !== undefined && match !== undefined ? { tournamentId, round, index: match } : null;
  }

  static open(input: { id: string; host: Player; hostTeam: RosterEntry[]; mode: BattleMode; visibility: Visibility; at: number }): Challenge {
    return new Challenge({ id: input.id, hostId: input.host.id, hostName: input.host.name, hostTeam: input.hostTeam, mode: input.mode, visibility: input.visibility, lineup: SINGLES, status: 'open', createdAt: input.at });
  }

  static againstAi(input: { id: string; host: Player; hostTeam: RosterEntry[]; ai: { id: string; level: string; name?: string }; aiTeam: RosterEntry[]; mode: BattleMode; lineup: Lineup; at: number; staging?: Staging }): Challenge {
    const blocked = teamBlocker(input.lineup.format, input.hostTeam) ?? partnersBlocker(input.lineup);
    if (blocked) throw blocked;
    return new Challenge({
      id: input.id,
      hostId: input.host.id,
      hostName: input.host.name,
      hostTeam: input.hostTeam,
      guestId: input.ai.id,
      guestName: input.ai.name ?? aiName(input.ai.level).name,
      guestTeam: input.aiTeam,
      mode: input.mode,
      visibility: 'private',
      lineup: input.lineup,
      ai: input.ai.level,
      status: 'active',
      createdAt: input.at,
      ...(input.staging ? { staging: input.staging } : {}),
    });
  }

  static queued(input: { id: string; home: Player & { team: RosterEntry[] }; away: Player & { team: RosterEntry[] }; lineup: Lineup; mode?: BattleMode; at: number }): Challenge {
    const { home, away, lineup } = input;
    if (lineup.format === 'singles') throw invalid('La cola es solo de dobles.');
    const blocked = teamBlocker(lineup.format, home.team) ?? teamBlocker(lineup.format, away.team) ?? partnersBlocker(lineup);
    if (blocked) throw blocked;
    return new Challenge({
      id: input.id,
      hostId: home.id,
      hostName: home.name,
      hostTeam: home.team,
      guestId: away.id,
      guestName: away.name,
      guestTeam: away.team,
      mode: input.mode ?? 'team',
      visibility: 'private',
      lineup,
      status: 'active',
      createdAt: input.at,
    });
  }

  static tournamentMatch(input: {
    id: string;
    host: Player & { team: RosterEntry[]; ai: string | null };
    guest: Player & { team: RosterEntry[]; ai: string | null };
    partners?: { host: Guest & { ai: string | null }; guest: Guest & { ai: string | null } };
    mode: BattleMode;
    tournamentId: string;
    round: number;
    match: number;
    at: number;
  }): Challenge {
    const { host, guest, partners } = input;
    const everyone = [host, guest, ...(partners ? [partners.host, partners.guest] : [])];
    return new Challenge({
      id: input.id,
      hostId: host.id,
      hostName: host.name,
      hostTeam: host.team,
      guestId: guest.id,
      guestName: guest.name,
      guestTeam: guest.team,
      mode: input.mode,
      ai: guest.ai ?? host.ai ?? null,
      aiOnly: everyone.every((player) => player.ai),
      visibility: 'private',
      lineup: partners ? { format: 'duo', hostPartner: partnerOf(partners.host), guestPartner: partnerOf(partners.guest) } : SINGLES,
      tournamentId: input.tournamentId,
      round: input.round,
      match: input.match,
      status: 'active',
      createdAt: input.at,
    });
  }

  seats(): Seat[] {
    return seatsOf(this.#state);
  }

  sideOf(trainerId: string | null | undefined): 0 | 1 | null {
    return sideOf(this.#state, trainerId);
  }

  isPlayer(trainerId: string | null | undefined): boolean {
    return this.sideOf(trainerId) !== null;
  }

  wonBy(trainerId: string): boolean | null {
    return wonBy(this.#state, trainerId);
  }

  joinBlocker(trainerId: string): DomainError | null {
    if (this.ai) return conflict('Esa pelea es contra la IA: no se puede entrar.');
    if (this.hostId === trainerId) return invalid('Es tu propia sala: espera a que entre alguien o mándale el link a otro jugador.');
    switch (this.status) {
      case 'open':
        return null;
      case 'active':
        return conflict(this.guestId === trainerId ? 'Ya estás en esta pelea.' : 'Llegaste tarde: otro jugador entró primero a esta sala.');
      case 'finished':
        return conflict('Esta sala ya terminó su pelea.');
      case 'cancelled':
        return gone('El anfitrión cerró esta sala.');
      case 'abandoned':
        return gone('Esta sala se cortó cuando se reinició el servidor.');
      case 'expired':
        return gone('Esta sala se cerró sola: pasaron 20 minutos sin que empezara la pelea.');
    }
  }

  join(guest: Player, teams: { hostTeam?: RosterEntry[]; guestTeam: RosterEntry[] }): void {
    const blocked = this.joinBlocker(guest.id);
    if (blocked) throw blocked;
    const basics = basicsOf(this.#state);
    this.#state = { ...basics, hostTeam: teams.hostTeam ?? basics.hostTeam, status: 'active', guestId: guest.id, guestName: guest.name, guestTeam: teams.guestTeam };
  }

  reopen(): void {
    const basics = basicsOf(this.playing());
    this.#state = { ...basics, hostTeam: this.mode === 'random' ? [] : basics.hostTeam, status: 'open' };
  }

  cancel(byTrainerId: string | undefined, { readyCheck }: { readyCheck: boolean }): void {
    const waiting = this.status === 'open' || (this.status === 'active' && readyCheck);
    if (byTrainerId !== this.hostId || !waiting || this.tournamentId) throw forbidden('No puedes cerrar esta sala.');
    this.close('cancelled');
  }

  expire(at: number, { readyCheck }: { readyCheck: boolean }): boolean {
    const waiting = this.status === 'open' || (this.status === 'active' && readyCheck);
    if (!waiting || this.tournamentId || this.ai || at - this.createdAt < ROOM_MAX_AGE_MS) return false;
    this.close('expired');
    return true;
  }

  finish(result: { winnerId: string | null; turns: number; final: FinalBattleState; at: number }): void {
    this.#state = {
      ...this.playing(),
      status: 'finished',
      finishedAt: result.at,
      turns: result.turns,
      final: result.final,
      ...(result.winnerId !== null ? { winnerId: result.winnerId } : {}),
    };
  }

  recoverAfterRestart(): boolean {
    const state = this.#state;
    if (state.status === 'active') {
      this.#state = { ...state, status: 'abandoned' };
      return true;
    }
    if (state.status !== 'open' || !Array.isArray(state.hostTeam)) return false;
    const team = uniqueSpecies(state.hostTeam);
    if (team.length === state.hostTeam.length) return false;
    this.#state = { ...state, hostTeam: team };
    return true;
  }

  private close(status: ClosedChallenge['status']): void {
    const basics = basicsOf(this.#state);
    const seated = seatedIn(this.#state);
    this.#state = seated ? { ...basics, status, ...seated } : { ...basics, status };
  }

  private playing(): PlayingChallenge {
    const state = this.#state;
    if (state.status !== 'active') throw conflict('Esta pelea no está en curso.');
    return state;
  }
}
