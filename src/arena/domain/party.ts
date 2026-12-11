import { aiSeatId, type AiLevel } from '../../combat/domain/ai.js';
import { conflict, type DomainError, forbidden, invalid } from '../../shared/domain/errors.js';
import { aiName, type BattleMode, MATCH_RULES, type MatchFormat } from './challenge.js';

export const QUEUE_FORMATS = ['doubles', 'duo'] as const satisfies readonly Exclude<MatchFormat, 'singles'>[];
export type QueueFormat = (typeof QUEUE_FORMATS)[number];

export const PARTNER_CHOICES = ['friend', 'random'] as const;
export type PartnerChoice = (typeof PARTNER_CHOICES)[number];

const SEATS_PER_SIDE = 2;

export interface PartyMember {
  id: string;
  name: string;
}

export interface PartySeat extends PartyMember {
  ai: AiLevel | null;
  aiBase?: string;
}

export type PartyState =
  | { kind: 'gathering' }
  | { kind: 'searching'; since: number }
  | { kind: 'matched'; challengeId: string }
  | { kind: 'closed' };

export const sideOfSeat = (seat: number): 0 | 1 => (seat < SEATS_PER_SIDE ? 0 : 1);

const SEAT_COUNT: Record<QueueFormat, number> = { doubles: 1, duo: SEATS_PER_SIDE * 2 };

export interface Placement {
  member: PartyMember;
  seat: number;
}

export class Party {
  readonly #seats: (PartySeat | null)[];
  #state: PartyState = { kind: 'gathering' };

  private constructor(
    readonly id: string,
    readonly format: QueueFormat,
    readonly mode: BattleMode,
    readonly matchmaking: boolean,
    leader: PartyMember,
    readonly rematchOf: string | null,
  ) {
    this.#seats = Array.from({ length: SEAT_COUNT[format] }, (_, seat) => (seat === 0 ? { ...leader, ai: null } : null));
  }

  static open(input: { id: string; format: QueueFormat; leader: PartyMember; mode?: BattleMode; matchmaking?: boolean; rematchOf?: string }): Party {
    return new Party(input.id, input.format, input.mode ?? 'team', input.format === 'doubles' || !!input.matchmaking, input.leader, input.rematchOf ?? null);
  }

  get solo(): boolean {
    return MATCH_RULES[this.format].partySize === 1;
  }

  get leaderId(): string {
    return (this.#seats[0] as PartySeat).id;
  }

  get seats(): readonly (PartySeat | null)[] {
    return this.#seats;
  }

  get members(): readonly PartyMember[] {
    return this.#seats.flatMap((seat) => (seat && !seat.ai ? [{ id: seat.id, name: seat.name }] : []));
  }

  get state(): PartyState {
    return this.#state;
  }

  get full(): boolean {
    return this.#seats.every((seat) => seat !== null);
  }

  get waiting(): boolean {
    return this.#state.kind === 'gathering' || this.#state.kind === 'searching';
  }

  isMember(trainerId: string | null | undefined): boolean {
    return this.members.some((member) => member.id === trainerId);
  }

  seatOf(trainerId: string | null | undefined): number {
    return this.#seats.findIndex((seat) => seat?.id === trainerId);
  }

  search(byId: string | null, at: number, present: (memberId: string) => boolean = () => true): void {
    this.assertLeads(byId, 'buscar jugadores');
    switch (this.#state.kind) {
      case 'searching':
        return;
      case 'gathering': {
        if (!this.solo && this.full) throw conflict('La sala ya está completa.');
        const away = this.members.find((member) => !present(member.id));
        if (away) throw conflict(`${away.name} no está conectado: espera a que vuelva para buscar jugadores.`);
        this.#state = { kind: 'searching', since: at };
        return;
      }
      case 'matched':
      case 'closed':
        throw conflict('Esta cola ya no está buscando.');
    }
  }

  stop(byId: string | null): void {
    this.assertLeads(byId, 'dejar de buscar');
    if (this.#state.kind === 'searching') this.#state = { kind: 'gathering' };
  }

  aiBlocker(byId: string | null, present: (memberId: string) => boolean = () => true): DomainError | null {
    if (!this.solo) return forbidden('En 2 vs 2 la IA se sienta en un asiento libre de la sala.');
    if (byId !== this.leaderId) return forbidden('Solo quien armó la cola puede elegir la IA.');
    if (!this.waiting) return conflict('Esta cola ya no está buscando.');
    const away = this.members.find((member) => !present(member.id));
    return away ? conflict(`${away.name} no está conectado: espera a que vuelva para jugar contra la IA.`) : null;
  }

  joinBlocker(trainerId: string): DomainError | null {
    if (this.isMember(trainerId)) return null;
    if (this.solo) return forbidden('Esta cola es de otro jugador.');
    if (!this.waiting) return conflict('Esta sala ya no está buscando jugadores.');
    return this.full ? conflict('Esta sala ya está completa.') : null;
  }

  join(member: PartyMember, side: 0 | 1 = 0): void {
    const blocked = this.joinBlocker(member.id);
    if (blocked) throw blocked;
    if (this.isMember(member.id)) return;
    const seat = this.freeSeatsOn(side)[0] ?? this.freeSeatsOn(side === 0 ? 1 : 0)[0];
    this.#seats[seat] = { ...member, ai: null };
  }

  addAi(byId: string | null, seat: number, level: AiLevel, random: () => number = Math.random): void {
    this.assertLeads(byId, 'agregar IAs');
    this.assertOpenSeat(seat);
    const taken = this.#seats.flatMap((held) => (held?.aiBase ? [held.aiBase] : []));
    const { base, name } = aiName(level, taken, random);
    let number = 1;
    while (this.#seats.some((held) => held?.id === aiSeatId(level, number))) number += 1;
    this.#seats[seat] = { id: aiSeatId(level, number), name, ai: level, aiBase: base };
  }

  removeSeat(byId: string | null, seat: number): PartySeat {
    this.assertLeads(byId, 'liberar asientos');
    if (!this.waiting) throw conflict('Esta sala ya no está buscando jugadores.');
    const held = this.#seats[seat];
    if (seat === 0 || !held) throw invalid('Ese asiento no se puede liberar.');
    this.#seats[seat] = null;
    return held;
  }

  seatAll(placements: readonly Placement[]): void {
    for (const { member, seat } of placements) {
      if (this.#seats[seat]) throw conflict('Ese asiento ya está ocupado.');
      this.#seats[seat] = { ...member, ai: null };
    }
  }

  matched(challengeId: string): void {
    if (!this.waiting) throw conflict('Esta sala ya no está buscando.');
    this.#state = { kind: 'matched', challengeId };
  }

  leave(memberId: string): void {
    if (!this.waiting) return;
    if (memberId === this.leaderId) {
      this.#state = { kind: 'closed' };
      return;
    }
    const at = this.seatOf(memberId);
    if (at === -1 || this.#seats[at]?.ai) return;
    this.#seats[at] = null;
  }

  freeSeatsOn(side: 0 | 1): number[] {
    return this.#seats.flatMap((seat, index) => (seat === null && sideOfSeat(index) === side ? [index] : []));
  }

  private assertOpenSeat(seat: number): void {
    if (!this.waiting) throw conflict('Esta sala ya no está buscando jugadores.');
    if (this.solo || !Number.isInteger(seat) || seat < 0 || seat >= this.#seats.length) throw invalid('Ese asiento no existe.');
    if (this.#seats[seat]) throw conflict('Ese asiento ya está ocupado.');
  }

  private assertLeads(byId: string | null, action: string): void {
    if (byId !== this.leaderId) throw forbidden(`Solo quien armó la sala puede ${action}.`);
  }
}
