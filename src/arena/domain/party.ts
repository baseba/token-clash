import { conflict, type DomainError, forbidden } from '../../shared/domain/errors.js';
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

export class Party {
  readonly #members: PartyMember[];
  #state: PartyState = { kind: 'gathering' };

  private constructor(
    readonly id: string,
    readonly format: QueueFormat,
    leader: PartyMember,
    readonly rematchOf: string | null,
  ) {
    this.#members = [{ ...leader }];
  }

  static open(input: { id: string; format: QueueFormat; leader: PartyMember; rematchOf?: string }): Party {
    return new Party(input.id, input.format, input.leader, input.rematchOf ?? null);
  }

  get solo(): boolean {
    return MATCH_RULES[this.format].partySize === 1;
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

  get searchingSince(): number | null {
    return this.#state.kind === 'searching' ? this.#state.since : null;
  }

  get waiting(): boolean {
    return this.#state.kind === 'gathering' || this.#state.kind === 'searching';
  }

  isMember(trainerId: string | null | undefined): boolean {
    return this.#members.some((member) => member.id === trainerId);
  }

  search(byId: string | null, at: number, present: (memberId: string) => boolean = () => true): void {
    this.assertLeads(byId);
    switch (this.#state.kind) {
      case 'searching':
        return;
      case 'gathering': {
        if (!this.full) throw conflict('Falta tu compañero para buscar rival.');
        const away = this.#members.find((member) => !present(member.id));
        if (away) throw conflict(`${away.name} no está conectado: espera a que vuelva para buscar rival.`);
        this.#state = { kind: 'searching', since: at };
        return;
      }
      case 'matched':
      case 'closed':
        throw conflict('Esta cola ya no está buscando.');
    }
  }

  stop(byId: string | null): void {
    this.assertLeads(byId);
    if (this.#state.kind === 'searching') this.#state = { kind: 'gathering' };
  }

  aiBlocker(byId: string | null, present: (memberId: string) => boolean = () => true): DomainError | null {
    if (byId !== this.leaderId) return forbidden('Solo quien armó la cola puede elegir la IA.');
    if (!this.waiting) return conflict('Esta cola ya no está buscando.');
    if (!this.full) return conflict('Falta tu compañero para jugar contra la IA.');
    const away = this.#members.find((member) => !present(member.id));
    return away ? conflict(`${away.name} no está conectado: espera a que vuelva para jugar contra la IA.`) : null;
  }

  joinBlocker(trainerId: string): DomainError | null {
    if (this.isMember(trainerId)) return null;
    if (this.solo) return forbidden('Esta cola es de otro jugador.');
    if (!this.waiting) return conflict('Esta pareja ya no está buscando rival.');
    return this.full ? conflict('Esta pareja ya está completa.') : null;
  }

  join(member: PartyMember): void {
    const blocked = this.joinBlocker(member.id);
    if (blocked) throw blocked;
    if (!this.isMember(member.id)) this.#members.push({ ...member });
  }

  matched(challengeId: string): void {
    if (!this.waiting) throw conflict('Esta cola ya no está buscando.');
    this.#state = { kind: 'matched', challengeId };
  }

  leave(memberId: string): void {
    if (!this.waiting) return;
    if (memberId === this.leaderId) {
      this.#state = { kind: 'closed' };
      return;
    }
    const at = this.#members.findIndex((member) => member.id === memberId);
    if (at === -1) return;
    this.#members.splice(at, 1);
    this.#state = { kind: 'gathering' };
  }

  private assertLeads(byId: string | null): void {
    if (byId !== this.leaderId) throw forbidden('Solo quien armó la cola puede buscar rival.');
  }
}
