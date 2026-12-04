import { conflict, type DomainError, forbidden, invalid } from '../../shared/domain/errors.js';
import { MATCH_RULES, type MatchFormat } from './challenge.js';

export const QUEUE_FORMATS = ['doubles', 'duo'] as const satisfies readonly Exclude<MatchFormat, 'singles'>[];
export type QueueFormat = (typeof QUEUE_FORMATS)[number];

export interface PartyMember {
  id: string;
  name: string;
}

export type PartyState =
  | { kind: 'gathering' }
  | { kind: 'searching'; since: number }
  | { kind: 'matched'; challengeId: string }
  | { kind: 'closed' };

function assertQueueOpen(format: QueueFormat): void {
  switch (format) {
    case 'doubles':
      return;
    case 'duo':
      throw invalid('La duocola todavía no está abierta.');
  }
}

export class Party {
  readonly #members: PartyMember[];
  #state: PartyState = { kind: 'gathering' };

  private constructor(
    readonly id: string,
    readonly format: QueueFormat,
    leader: PartyMember,
  ) {
    this.#members = [{ ...leader }];
  }

  static open(input: { id: string; format: QueueFormat; leader: PartyMember }): Party {
    assertQueueOpen(input.format);
    return new Party(input.id, input.format, input.leader);
  }

  get leaderId(): string {
    return this.#members[0].id;
  }

  get members(): readonly PartyMember[] {
    return this.#members;
  }

  get state(): PartyState {
    return this.#state;
  }

  get full(): boolean {
    return this.#members.length >= MATCH_RULES[this.format].partySize;
  }

  get waiting(): boolean {
    return this.#state.kind === 'gathering' || this.#state.kind === 'searching';
  }

  isMember(trainerId: string | null | undefined): boolean {
    return this.#members.some((member) => member.id === trainerId);
  }

  search(byId: string | null, at: number): void {
    this.assertLeads(byId);
    switch (this.#state.kind) {
      case 'searching':
        return;
      case 'gathering':
        if (!this.full) throw conflict('Falta tu compañero para buscar rival.');
        this.#state = { kind: 'searching', since: at };
        return;
      case 'matched':
      case 'closed':
        throw conflict('Esta cola ya no está buscando.');
    }
  }

  stop(byId: string | null): void {
    this.assertLeads(byId);
    if (this.#state.kind === 'searching') this.#state = { kind: 'gathering' };
  }

  aiBlocker(byId: string | null): DomainError | null {
    if (byId !== this.leaderId) return forbidden('Solo quien armó la cola puede elegir la IA.');
    return this.waiting ? null : conflict('Esta cola ya no está buscando.');
  }

  matched(challengeId: string): void {
    if (!this.waiting) throw conflict('Esta cola ya no está buscando.');
    this.#state = { kind: 'matched', challengeId };
  }

  leave(memberId: string): void {
    if (memberId === this.leaderId && this.waiting) this.#state = { kind: 'closed' };
  }

  private assertLeads(byId: string | null): void {
    if (byId !== this.leaderId) throw forbidden('Solo quien armó la cola puede buscar rival.');
  }
}
