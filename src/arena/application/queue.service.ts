import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { SkynetService } from '../../combat/application/skynet.service.js';
import { AppConfig, type ArenaTimings } from '../../platform/config/app-config.js';
import { newId, now } from '../../shared/domain/clock.js';
import { conflict, type DomainError, notFound } from '../../shared/domain/errors.js';
import { AccountsService } from '../../trainers/application/accounts.service.js';
import { TrainersService } from '../../trainers/application/trainers.service.js';
import type { Trainer } from '../../trainers/domain/trainer.js';
import { ChallengeRepository } from '../domain/arena.repositories.js';
import { type Challenge, MATCH_RULES, teamBlocker } from '../domain/challenge.js';
import { Party, type PartyMember, type PartyState, type QueueFormat } from '../domain/party.js';
import { pairUp } from '../domain/queue.js';
import type { ClientConnection } from './connection.js';
import { DuelService, type QueuedTeam } from './duel.service.js';
import { refusalOf } from './room-frames.js';

type PartyAction = 'search' | 'stop' | 'ai';

const refusal = (action: PartyAction, error: string) => ({ type: 'party-refused', action, error });

type PartyStateView = Exclude<PartyState, { kind: 'searching' } | { kind: 'matched' }> | { kind: 'searching'; waitedMs: number } | { kind: 'matched'; room: string };

export interface PartyMemberView extends PartyMember {
  online: boolean;
}

export interface PartyView {
  id: string;
  format: QueueFormat;
  leaderId: string;
  members: PartyMemberView[];
  state: PartyStateView;
}

function stateView(state: PartyState, at: number): PartyStateView {
  switch (state.kind) {
    case 'gathering':
    case 'closed':
      return state;
    case 'searching':
      return { kind: 'searching', waitedMs: Math.max(0, at - state.since) };
    case 'matched':
      return { kind: 'matched', room: state.challengeId };
  }
}

const partyView = (party: Party, at: number, online: (memberId: string) => boolean): PartyView => ({
  id: party.id,
  format: party.format,
  leaderId: party.leaderId,
  members: party.members.map((member) => ({ ...member, online: online(member.id) })),
  state: stateView(party.state, at),
});

const absenceKey = (party: Party, memberId: string): string => `${party.id}:${memberId}`;

@Injectable()
export class QueueService implements OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  private readonly timings: ArenaTimings;
  private readonly parties = new Map<string, Party>();
  private readonly sockets = new Map<string, Set<ClientConnection>>();
  private readonly absences = new Map<string, NodeJS.Timeout>();

  constructor(
    config: AppConfig,
    private readonly accounts: AccountsService,
    private readonly trainers: TrainersService,
    private readonly duels: DuelService,
    private readonly skynet: SkynetService,
    private readonly challenges: ChallengeRepository,
  ) {
    this.timings = config.timings;
  }

  onModuleDestroy(): void {
    for (const timer of this.absences.values()) clearTimeout(timer);
    this.absences.clear();
  }

  open(trainer: Trainer, { format, rematchOf }: { format: QueueFormat; rematchOf?: string }): PartyView {
    const blocked = teamBlocker(format, trainer.teamSnapshot());
    if (blocked) throw blocked;
    const partnerParty = format === 'duo' && rematchOf ? this.partnerPartyFrom(rematchOf, trainer.id) : undefined;
    if (partnerParty) return this.joinRematch(partnerParty, trainer.id);
    const party = Party.open({ id: newId(), format, leader: { id: trainer.id, name: trainer.name }, ...(format === 'duo' && rematchOf ? { rematchOf } : {}) });
    for (const old of this.parties.values()) if (old.isMember(trainer.id)) this.leave(old, trainer.id);
    this.parties.set(party.id, party);
    this.sockets.set(party.id, new Set());
    this.awaitReturn(party, trainer.id);
    return partyView(party, now(), () => false);
  }

  enter(ws: ClientConnection, partyId: string, token: string | undefined): void {
    if (token !== undefined) ws.signIn(this.accounts.authenticate(token));
    const party = this.parties.get(partyId);
    if (!party) return ws.send({ type: 'gone' });
    const trainerId = ws.trainerId;
    if (!trainerId || (party.solo && !party.isMember(trainerId))) return ws.send({ type: 'foreign' });
    const blocked = this.joinBlocker(party, trainerId);
    if (blocked) return ws.send({ type: 'refused', error: blocked.message });
    if (!ws.enterParty(party.id)) return;
    if (!party.isMember(trainerId)) this.join(party, trainerId);
    this.socketsOf(party).add(ws);
    this.broadcast(party);
  }

  search(ws: ClientConnection): void {
    this.act(ws, 'search', (party, trainerId) => {
      party.search(trainerId, now(), (memberId) => this.present(party, memberId));
      this.broadcast(party);
      this.matchAll(party.format);
    });
  }

  stop(ws: ClientConnection): void {
    this.act(ws, 'stop', (party, trainerId) => {
      party.stop(trainerId);
      this.broadcast(party);
    });
  }

  playAgainstAi(ws: ClientConnection, level: string): void {
    this.act(ws, 'ai', (party, trainerId) => {
      const blocked = party.aiBlocker(trainerId, (memberId) => this.present(party, memberId));
      if (blocked) throw blocked;
      this.skynet.assertOffered(level, MATCH_RULES[party.format].slots);
      const team = this.teamOf(party);
      if (!team) return;
      const challenge = this.duels.startAgainstAi(team.leader, { mode: 'team', level, format: party.format, partner: team.partner });
      party.matched(challenge.id);
      this.broadcast(party);
    });
  }

  quit(ws: ClientConnection): void {
    const party = this.partyOf(ws);
    const trainerId = ws.trainerId;
    if (!party || !trainerId || !party.isMember(trainerId)) return;
    this.leave(party, trainerId);
    if (!party.isMember(trainerId)) this.unsubscribe(party, trainerId);
  }

  left(ws: ClientConnection): void {
    const party = this.partyOf(ws);
    const trainerId = ws.trainerId;
    if (!party || !trainerId) return;
    this.socketsOf(party).delete(ws);
    if (!party.isMember(trainerId) || this.present(party, trainerId)) return;
    if (party.state.kind === 'searching') party.stop(party.leaderId);
    this.broadcast(party);
    this.awaitReturn(party, trainerId);
  }

  private act(ws: ClientConnection, action: PartyAction, run: (party: Party, trainerId: string | null) => void): void {
    const party = this.partyOf(ws);
    if (!party) return;
    try {
      run(party, ws.trainerId);
    } catch (error) {
      ws.send(refusal(action, refusalOf(error, this.logger)));
    }
  }

  private matchAll(format: QueueFormat): void {
    for (let pair = pairUp([...this.parties.values()], format); pair; pair = pairUp([...this.parties.values()], format)) this.startMatch(pair);
  }

  private startMatch([home, away]: [Party, Party]): void {
    const homeTeam = this.teamOf(home);
    const awayTeam = this.teamOf(away);
    if (!homeTeam || !awayTeam) return;
    let challenge: Challenge;
    try {
      challenge = this.duels.startQueued({ format: home.format, home: homeTeam, away: awayTeam });
    } catch (error) {
      const reason = refusalOf(error, this.logger);
      for (const party of [home, away]) this.unqueue(party, reason);
      return;
    }
    for (const party of [home, away]) {
      party.matched(challenge.id);
      this.broadcast(party);
    }
  }

  private unqueue(party: Party, reason: string): void {
    party.stop(party.leaderId);
    for (const ws of this.socketsOf(party)) if (ws.open) ws.send(refusal('search', reason));
    this.broadcast(party);
  }

  private teamOf(party: Party): QueuedTeam | null {
    const [leader, partner] = party.members.map((member) => this.trainers.byId(member.id));
    if (!leader) return this.dismiss(party, notFound('No encontramos tu cuenta.'));
    const blocked = teamBlocker(party.format, leader.teamSnapshot());
    if (blocked) return this.dismiss(party, blocked);
    if (party.solo) return { leader, partner: null };
    const partnerBlocked = partner ? teamBlocker(party.format, partner.teamSnapshot()) : notFound('No encontramos a tu compañero.');
    return partnerBlocked ? this.dropPartner(party, partnerBlocked) : { leader, partner: partner ?? null };
  }

  private dropPartner(party: Party, reason: DomainError): null {
    const partner = party.members.find((member) => member.id !== party.leaderId);
    if (partner) {
      party.leave(partner.id);
      this.unsubscribe(party, partner.id, { type: 'gone', reason: reason.message });
    }
    for (const ws of this.socketsOf(party)) if (ws.open) ws.send(refusal('search', reason.message));
    this.broadcast(party);
    return null;
  }

  private joinBlocker(party: Party, trainerId: string): DomainError | null {
    const blocked = party.joinBlocker(trainerId);
    if (blocked || party.isMember(trainerId)) return blocked;
    const trainer = this.trainers.byId(trainerId);
    return trainer ? teamBlocker(party.format, trainer.teamSnapshot()) : notFound('No encontramos tu cuenta.');
  }

  private join(party: Party, trainerId: string): void {
    const trainer = this.trainers.byId(trainerId);
    if (!trainer) return;
    for (const old of this.parties.values()) if (old !== party && old.isMember(trainerId)) this.leave(old, trainerId);
    party.join({ id: trainer.id, name: trainer.name });
  }

  private partnerPartyFrom(challengeId: string, trainerId: string): Party | undefined {
    const seats = this.challenges.findById(challengeId)?.seats() ?? [];
    const side = seats.find((seat) => seat.id === trainerId)?.side;
    const partners = seats.filter((seat) => seat.side === side && seat.id !== trainerId).map((seat) => seat.id);
    const fromThatBattle = [...this.parties.values()].filter((party) => party.rematchOf === challengeId && partners.includes(party.leaderId));
    return fromThatBattle.find((party) => party.isMember(trainerId) && party.state.kind !== 'closed') ?? fromThatBattle.find((party) => party.state.kind === 'gathering' && !party.full);
  }

  private joinRematch(party: Party, trainerId: string): PartyView {
    if (!party.isMember(trainerId)) {
      this.join(party, trainerId);
      this.broadcast(party);
      if (!this.present(party, trainerId)) this.awaitReturn(party, trainerId);
    }
    return partyView(party, now(), (memberId) => this.present(party, memberId));
  }

  private dismiss(party: Party, reason: DomainError): null {
    party.leave(party.leaderId);
    for (const ws of this.socketsOf(party)) if (ws.open) ws.send({ type: 'gone', reason: reason.message });
    this.drop(party);
    return null;
  }

  private awaitReturn(party: Party, memberId: string): void {
    this.cancelAbsence(party, memberId);
    const key = absenceKey(party, memberId);
    const timer = setTimeout(() => {
      this.absences.delete(key);
      if (this.parties.get(party.id) !== party || this.present(party, memberId)) return;
      if (party.state.kind === 'matched') this.forgetOnceEmpty(party);
      else if (memberId === party.leaderId && party.members.length > 1) this.dismiss(party, conflict(`${party.members[0].name} se desconectó y se deshizo la pareja.`));
      else this.leave(party, memberId);
    }, this.timings.seatGraceMs);
    timer.unref();
    this.absences.set(key, timer);
  }

  private cancelAbsence(party: Party, memberId: string): void {
    const key = absenceKey(party, memberId);
    clearTimeout(this.absences.get(key));
    this.absences.delete(key);
  }

  private leave(party: Party, trainerId: string): void {
    party.leave(trainerId);
    this.broadcast(party);
    if (party.state.kind === 'closed') this.drop(party);
  }

  private forgetOnceEmpty(party: Party): void {
    if (party.members.every((member) => !this.present(party, member.id) && !this.absences.has(absenceKey(party, member.id)))) this.drop(party);
  }

  private unsubscribe(party: Party, trainerId: string, farewell: object | null = null): void {
    this.cancelAbsence(party, trainerId);
    const sockets = this.socketsOf(party);
    for (const ws of sockets) {
      if (ws.trainerId !== trainerId) continue;
      if (farewell && ws.open) ws.send(farewell);
      sockets.delete(ws);
    }
  }

  private drop(party: Party): void {
    if (this.parties.get(party.id) !== party) return;
    for (const member of party.members) this.cancelAbsence(party, member.id);
    this.parties.delete(party.id);
    this.sockets.delete(party.id);
  }

  private partyOf(ws: ClientConnection): Party | undefined {
    return ws.partyId ? this.parties.get(ws.partyId) : undefined;
  }

  private socketsOf(party: Party): Set<ClientConnection> {
    let sockets = this.sockets.get(party.id);
    if (!sockets) {
      sockets = new Set();
      this.sockets.set(party.id, sockets);
    }
    return sockets;
  }

  private present(party: Party, trainerId: string): boolean {
    return [...this.socketsOf(party)].some((ws) => ws.open && ws.trainerId === trainerId);
  }

  private frame(party: Party): object {
    return { type: 'party', party: partyView(party, now(), (memberId) => this.present(party, memberId)) };
  }

  private broadcast(party: Party): void {
    const frame = this.frame(party);
    for (const ws of this.socketsOf(party)) if (ws.open) ws.send(frame);
  }
}
