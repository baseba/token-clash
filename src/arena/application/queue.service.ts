import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { SkynetService } from '../../combat/application/skynet.service.js';
import { AppConfig, type ArenaTimings } from '../../platform/config/app-config.js';
import { newId, now } from '../../shared/domain/clock.js';
import { type DomainError, notFound } from '../../shared/domain/errors.js';
import { AccountsService } from '../../trainers/application/accounts.service.js';
import { TrainersService } from '../../trainers/application/trainers.service.js';
import type { Trainer } from '../../trainers/domain/trainer.js';
import { type Challenge, lineupFor, MATCH_RULES, teamBlocker } from '../domain/challenge.js';
import { Party, type PartyMember, type PartyState, type QueueFormat } from '../domain/party.js';
import { pairUp } from '../domain/queue.js';
import type { ClientConnection } from './connection.js';
import { DuelService } from './duel.service.js';
import { refusalOf } from './room-frames.js';

type PartyAction = 'search' | 'stop' | 'ai';

const refusal = (action: PartyAction, error: string) => ({ type: 'party-refused', action, error });

type PartyStateView = Exclude<PartyState, { kind: 'searching' } | { kind: 'matched' }> | { kind: 'searching'; waitedMs: number } | { kind: 'matched'; room: string };

export interface PartyView {
  id: string;
  format: QueueFormat;
  leaderId: string;
  members: PartyMember[];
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

const partyView = (party: Party, at: number): PartyView => ({ id: party.id, format: party.format, leaderId: party.leaderId, members: [...party.members], state: stateView(party.state, at) });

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
  ) {
    this.timings = config.timings;
  }

  onModuleDestroy(): void {
    for (const timer of this.absences.values()) clearTimeout(timer);
    this.absences.clear();
  }

  open(trainer: Trainer, { format }: { format: QueueFormat }): PartyView {
    const party = Party.open({ id: newId(), format, leader: { id: trainer.id, name: trainer.name } });
    const blocked = teamBlocker(format, trainer.teamSnapshot());
    if (blocked) throw blocked;
    for (const old of this.parties.values()) if (old.isMember(trainer.id)) this.leave(old, trainer.id);
    this.parties.set(party.id, party);
    this.sockets.set(party.id, new Set());
    this.awaitReturn(party);
    return partyView(party, now());
  }

  enter(ws: ClientConnection, partyId: string, token: string | undefined): void {
    if (token !== undefined) ws.signIn(this.accounts.authenticate(token));
    const party = this.parties.get(partyId);
    if (!party) return ws.send({ type: 'gone' });
    if (!party.isMember(ws.trainerId)) return ws.send({ type: 'foreign' });
    if (!ws.enterParty(party.id)) return;
    this.socketsOf(party).add(ws);
    this.cancelAbsence(party);
    ws.send(this.frame(party));
  }

  search(ws: ClientConnection): void {
    this.act(ws, 'search', (party, trainerId) => {
      party.search(trainerId, now());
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
      const blocked = party.aiBlocker(trainerId);
      if (blocked) throw blocked;
      this.skynet.assertOffered(level, MATCH_RULES[party.format].slots);
      const leader = this.trainers.byId(party.leaderId);
      if (!leader) throw notFound('No encontramos tu cuenta.');
      const challenge = this.duels.startAgainstAi(leader, { mode: 'team', level, lineup: lineupFor(party.format, { opponent: 'ai' }) });
      party.matched(challenge.id);
      this.broadcast(party);
    });
  }

  left(ws: ClientConnection): void {
    const party = this.partyOf(ws);
    if (!party) return;
    this.socketsOf(party).delete(ws);
    if (this.present(party, party.leaderId)) return;
    if (party.state.kind === 'searching') {
      party.stop(party.leaderId);
      this.broadcast(party);
    }
    this.awaitReturn(party);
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
    const homeLeader = this.seatable(home);
    const awayLeader = this.seatable(away);
    if (!homeLeader || !awayLeader) return;
    let challenge: Challenge;
    try {
      challenge = this.duels.startQueued({ lineup: lineupFor(home.format, { opponent: 'queue' }), home: homeLeader, away: awayLeader });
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

  private seatable(party: Party): Trainer | null {
    const leader = this.trainers.byId(party.leaderId);
    if (!leader) return this.dismiss(party, notFound('No encontramos tu cuenta.'));
    const blocked = teamBlocker(party.format, leader.teamSnapshot());
    return blocked ? this.dismiss(party, blocked) : leader;
  }

  private dismiss(party: Party, reason: DomainError): null {
    party.leave(party.leaderId);
    for (const ws of this.socketsOf(party)) if (ws.open) ws.send({ type: 'gone', reason: reason.message });
    this.drop(party);
    return null;
  }

  private awaitReturn(party: Party): void {
    this.cancelAbsence(party);
    const timer = setTimeout(() => {
      this.absences.delete(party.id);
      if (this.parties.get(party.id) !== party || this.present(party, party.leaderId)) return;
      this.leave(party, party.leaderId);
      this.drop(party);
    }, this.timings.seatGraceMs);
    timer.unref();
    this.absences.set(party.id, timer);
  }

  private cancelAbsence(party: Party): void {
    clearTimeout(this.absences.get(party.id));
    this.absences.delete(party.id);
  }

  private leave(party: Party, trainerId: string): void {
    party.leave(trainerId);
    this.broadcast(party);
    if (!party.waiting) this.drop(party);
  }

  private drop(party: Party): void {
    if (this.parties.get(party.id) !== party) return;
    this.cancelAbsence(party);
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
    return { type: 'party', party: partyView(party, now()) };
  }

  private broadcast(party: Party): void {
    const frame = this.frame(party);
    for (const ws of this.socketsOf(party)) if (ws.open) ws.send(frame);
  }
}
