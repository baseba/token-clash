import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { aiLevelOf } from '../../combat/domain/ai.js';
import { SkynetService } from '../../combat/application/skynet.service.js';
import { AppConfig, type ArenaTimings } from '../../platform/config/app-config.js';
import { newId, now } from '../../shared/domain/clock.js';
import { conflict, type DomainError, notFound } from '../../shared/domain/errors.js';
import { AccountsService } from '../../trainers/application/accounts.service.js';
import { TrainersService } from '../../trainers/application/trainers.service.js';
import type { Trainer } from '../../trainers/domain/trainer.js';
import { ChallengeRepository } from '../domain/arena.repositories.js';
import { type BattleMode, type Challenge, MATCH_RULES, teamBlocker } from '../domain/challenge.js';
import { Party, type PartnerChoice, type PartyMember, type PartySeat, type PartyState, type QueueFormat } from '../domain/party.js';
import { nextMerge, pairUp } from '../domain/queue.js';
import type { ClientConnection } from './connection.js';
import { ArenaViews } from './arena-views.js';
import { DuelService, type TableSeat } from './duel.service.js';
import { refusalOf } from './room-frames.js';

type PartyAction = 'search' | 'stop' | 'ai' | 'seat';

const refusal = (action: PartyAction, error: string) => ({ type: 'party-refused', action, error });

type PartyStateView = Exclude<PartyState, { kind: 'searching' } | { kind: 'matched' }> | { kind: 'searching'; waitedMs: number } | { kind: 'matched'; room: string };

export interface PartyMemberView extends PartyMember {
  online: boolean;
}

export interface PartySeatView extends PartyMemberView {
  ai: string | null;
  avatar: string;
  frame: string | null;
}

export interface PartyView {
  id: string;
  format: QueueFormat;
  mode: BattleMode;
  matchmaking: boolean;
  leaderId: string;
  members: PartyMemberView[];
  seats: (PartySeatView | null)[];
  searching: number;
  state: PartyStateView;
}

export interface NewParty {
  format: QueueFormat;
  mode?: BattleMode;
  partner?: PartnerChoice;
  rematchOf?: string;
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

const absenceKey = (party: Party, memberId: string): string => `${party.id}:${memberId}`;

const entryTeam = (trainer: Trainer, mode: BattleMode) => (mode === 'random' ? trainer.roster : trainer.teamSnapshot());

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
    private readonly views: ArenaViews,
  ) {
    this.timings = config.timings;
  }

  onModuleDestroy(): void {
    for (const timer of this.absences.values()) clearTimeout(timer);
    this.absences.clear();
  }

  open(trainer: Trainer, { format, mode = 'team', partner = 'friend', rematchOf }: NewParty): PartyView {
    const blocked = teamBlocker(format, entryTeam(trainer, mode));
    if (blocked) throw blocked;
    const rematch = format === 'duo' && rematchOf ? this.rematchTable(rematchOf, trainer.id) : undefined;
    if (rematch) return this.joinRematch(rematch, trainer.id);
    const party = Party.open({ id: newId(), format, mode, matchmaking: partner === 'random', leader: { id: trainer.id, name: trainer.name }, ...(format === 'duo' && rematchOf ? { rematchOf } : {}) });
    for (const old of this.parties.values()) if (old.isMember(trainer.id)) this.leave(old, trainer.id);
    if (party.rematchOf) this.reseatAis(party, party.rematchOf);
    this.parties.set(party.id, party);
    this.sockets.set(party.id, new Set());
    this.awaitReturn(party, trainer.id);
    return this.view(party);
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
    this.cancelAbsence(party, trainerId);
    this.socketsOf(party).add(ws);
    this.broadcast(party);
    this.startIfSeated(party);
  }

  search(ws: ClientConnection): void {
    this.act(ws, 'search', (party, trainerId) => {
      party.search(trainerId, now(), (memberId) => this.present(party, memberId));
      this.broadcast(party);
      this.matchAll(party.format);
      this.refreshSearchers(party);
    });
  }

  stop(ws: ClientConnection): void {
    this.act(ws, 'stop', (party, trainerId) => {
      party.stop(trainerId);
      this.broadcast(party);
      this.refreshSearchers(party);
    });
  }

  playAgainstAi(ws: ClientConnection, level: string): void {
    this.act(ws, 'ai', (party, trainerId) => {
      const blocked = party.aiBlocker(trainerId, (memberId) => this.present(party, memberId));
      if (blocked) throw blocked;
      this.skynet.assertOffered(level, MATCH_RULES[party.format].slots);
      const leader = this.leaderReady(party);
      if (!leader) return;
      const challenge = this.duels.startAgainstAi(leader, { mode: party.mode, level, format: party.format });
      party.matched(challenge.id);
      this.broadcast(party);
    });
  }

  seatAi(ws: ClientConnection, seat: number, level: string): void {
    this.act(ws, 'seat', (party, trainerId) => {
      this.skynet.assertOffered(level, MATCH_RULES[party.format].slots);
      party.addAi(trainerId, seat, level);
      this.broadcast(party);
      this.startIfSeated(party);
    });
  }

  freeSeat(ws: ClientConnection, seat: number): void {
    this.act(ws, 'seat', (party, trainerId) => {
      const freed = party.removeSeat(trainerId, seat);
      if (!freed.ai) this.unsubscribe(party, freed.id, { type: 'gone', reason: `${party.seats[0]?.name ?? 'Quien armó la sala'} te sacó de la sala.` });
      this.broadcast(party);
      this.matchAll(party.format);
    });
  }

  quit(ws: ClientConnection): void {
    const party = this.partyOf(ws);
    const trainerId = ws.trainerId;
    if (!party || !trainerId || !party.isMember(trainerId)) return;
    this.leave(party, trainerId);
    if (!party.isMember(trainerId)) this.unsubscribe(party, trainerId);
    this.matchAll(party.format);
  }

  left(ws: ClientConnection): void {
    const party = this.partyOf(ws);
    const trainerId = ws.trainerId;
    if (!party || !trainerId) return;
    this.socketsOf(party).delete(ws);
    if (!party.isMember(trainerId) || this.present(party, trainerId)) return;
    if (party.solo && party.state.kind === 'searching') party.stop(party.leaderId);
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
    if (format === 'duo') {
      for (let merge = nextMerge([...this.parties.values()]); merge; merge = nextMerge([...this.parties.values()])) this.merge(merge.host, merge.guest, merge.placements);
      return;
    }
    for (let pair = pairUp([...this.parties.values()], format); pair; pair = pairUp([...this.parties.values()], format)) this.startPair(pair);
  }

  private merge(host: Party, guest: Party, placements: Parameters<Party['seatAll']>[0]): void {
    host.seatAll(placements);
    for (const ws of this.socketsOf(guest)) if (ws.open) ws.send({ type: 'moved', party: host.id });
    this.drop(guest);
    for (const { member } of placements) this.awaitReturn(host, member.id);
    this.broadcast(host);
    this.startIfSeated(host);
  }

  private startIfSeated(party: Party): void {
    if (party.solo || !party.waiting || !party.full || party.members.some((member) => !this.present(party, member.id))) return;
    const seats = party.seats.map((seat) => (seat && this.tableSeat(party, seat)) ?? null);
    if (seats.some((seat) => seat === null)) return;
    let challenge: Challenge;
    try {
      challenge = this.duels.startTable({ mode: party.mode, seats: seats as [TableSeat, TableSeat, TableSeat, TableSeat] });
    } catch (error) {
      for (const ws of this.socketsOf(party)) if (ws.open) ws.send(refusal('search', refusalOf(error, this.logger)));
      return;
    }
    party.matched(challenge.id);
    this.broadcast(party);
  }

  private tableSeat(party: Party, seat: PartySeat): TableSeat | null {
    if (seat.ai) return { ai: seat.ai, id: seat.id, name: seat.name };
    const trainer = this.trainers.byId(seat.id);
    const blocked = trainer ? teamBlocker(party.format, entryTeam(trainer, party.mode)) : notFound('No encontramos a ese jugador.');
    if (!blocked && trainer) return { trainer };
    this.sendOff(party, seat.id, blocked ?? notFound('No encontramos a ese jugador.'));
    return null;
  }

  private startPair([home, away]: [Party, Party]): void {
    const homeLeader = this.leaderReady(home);
    const awayLeader = this.leaderReady(away);
    if (!homeLeader || !awayLeader) return;
    let challenge: Challenge;
    try {
      challenge = this.duels.startQueued({ mode: home.mode, home: homeLeader, away: awayLeader });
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

  private leaderReady(party: Party): Trainer | null {
    const leader = this.trainers.byId(party.leaderId);
    if (!leader) return this.dismiss(party, notFound('No encontramos tu cuenta.'));
    const blocked = teamBlocker(party.format, entryTeam(leader, party.mode));
    return blocked ? this.dismiss(party, blocked) : leader;
  }

  private sendOff(party: Party, memberId: string, reason: DomainError): void {
    if (memberId === party.leaderId) {
      this.dismiss(party, reason);
      return;
    }
    party.leave(memberId);
    this.unsubscribe(party, memberId, { type: 'gone', reason: reason.message });
    for (const ws of this.socketsOf(party)) if (ws.open) ws.send(refusal('search', reason.message));
    this.broadcast(party);
  }

  private joinBlocker(party: Party, trainerId: string): DomainError | null {
    const blocked = party.joinBlocker(trainerId);
    if (blocked || party.isMember(trainerId)) return blocked;
    const trainer = this.trainers.byId(trainerId);
    return trainer ? teamBlocker(party.format, entryTeam(trainer, party.mode)) : notFound('No encontramos tu cuenta.');
  }

  private join(party: Party, trainerId: string, side: 0 | 1 = 0): void {
    const trainer = this.trainers.byId(trainerId);
    if (!trainer) return;
    for (const old of this.parties.values()) if (old !== party && old.isMember(trainerId)) this.leave(old, trainerId);
    party.join({ id: trainer.id, name: trainer.name }, side);
  }

  private oldSides(challengeId: string): Map<string, 0 | 1> {
    return new Map((this.challenges.findById(challengeId)?.seats() ?? []).map((seat) => [seat.id, seat.side]));
  }

  private rematchTable(challengeId: string, trainerId: string): Party | undefined {
    const sides = this.oldSides(challengeId);
    if (!sides.has(trainerId)) return undefined;
    const fromThatBattle = [...this.parties.values()].filter((party) => party.rematchOf === challengeId && party.state.kind !== 'closed');
    return fromThatBattle.find((party) => party.isMember(trainerId)) ?? fromThatBattle.find((party) => party.waiting && !party.full);
  }

  private reseatAis(party: Party, challengeId: string): void {
    const sides = this.oldSides(challengeId);
    const ownSide = sides.get(party.leaderId);
    if (ownSide === undefined) return;
    for (const [id, side] of sides) {
      const level = aiLevelOf(id);
      const [seat] = party.freeSeatsOn(side === ownSide ? 0 : 1);
      if (level && seat !== undefined) party.addAi(party.leaderId, seat, level);
    }
  }

  private joinRematch(party: Party, trainerId: string): PartyView {
    if (!party.isMember(trainerId)) {
      const sides = this.oldSides(party.rematchOf ?? '');
      this.join(party, trainerId, sides.get(trainerId) === sides.get(party.leaderId) ? 0 : 1);
      this.broadcast(party);
      if (!this.present(party, trainerId)) this.awaitReturn(party, trainerId);
    }
    return this.view(party);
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
      else if (memberId === party.leaderId && party.members.length > 1) this.dismiss(party, conflict(`${party.members[0].name} se desconectó y se cerró la sala.`));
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

  private searchers(party: Party): number {
    return [...this.parties.values()]
      .filter((other) => other !== party && other.format === party.format && other.mode === party.mode && other.state.kind === 'searching')
      .reduce((sum, other) => sum + other.members.length, 0);
  }

  private refreshSearchers(changed: Party): void {
    for (const party of this.parties.values()) if (party !== changed && party.format === changed.format && party.state.kind === 'searching') this.broadcast(party);
  }

  private seatView(party: Party, seat: PartySeat, online: boolean): PartySeatView {
    return { id: seat.id, name: seat.name, ai: seat.ai, online: seat.ai ? true : online, avatar: this.views.avatarOf(seat.id, { id: party.id, tournamentId: undefined }), frame: this.views.frameOf(seat.id) };
  }

  private view(party: Party): PartyView {
    const online = (memberId: string) => this.present(party, memberId);
    return {
      id: party.id,
      format: party.format,
      mode: party.mode,
      matchmaking: party.matchmaking,
      leaderId: party.leaderId,
      members: party.members.map((member) => ({ ...member, online: online(member.id) })),
      seats: party.seats.map((seat) => seat && this.seatView(party, seat, online(seat.id))),
      searching: this.searchers(party),
      state: stateView(party.state, now()),
    };
  }

  private broadcast(party: Party): void {
    const frame = { type: 'party', party: this.view(party) };
    for (const ws of this.socketsOf(party)) if (ws.open) ws.send(frame);
  }
}
