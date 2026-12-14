import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { aiLevelOf, chooseAction, chooseOrder, JEV_LEVEL, playToTheEnd, type AiLevel } from '../../combat/domain/ai.js';
import { actionsOf, autoAction, autoOrder, captainOf, createBattle, forcedOrder, forfeit, needsAction, publicState, submit, timeOut, type Action, type BattleEvent, type BattleSideInput, type BattleState, type SeatInput } from '../../combat/domain/battle.js';
import { chosenEntries, type PreviewState } from '../../combat/domain/team-preview.js';
import { SkynetService } from '../../combat/application/skynet.service.js';
import { AppConfig, type ArenaTimings } from '../../platform/config/app-config.js';
import { now } from '../../shared/domain/clock.js';
import { TrainersService } from '../../trainers/application/trainers.service.js';
import { ChallengeRepository } from '../domain/arena.repositories.js';
import { isHumanDuel, MATCH_RULES, turnLimitFor } from '../domain/challenge.js';
import { autopilotAllowed, sideAbandoned, surrenderSettled, type SeatedPlayer } from '../domain/partners.js';
import { viewersBehind } from '../domain/tournament.js';
import { ArenaEvents } from './arena-events.js';
import { ArenaViews } from './arena-views.js';
import type { ClientConnection } from './connection.js';
import { LobbyService } from './lobby.service.js';
import { inRoom, Presence, someoneAbsent, type BattlePhase, type Room } from './presence.js';
import { broadcast, duoOf, refuse, sideIn } from './room-frames.js';
import { Timers } from './timers.js';

const FINISHED_ROOM_MS = 10 * 60_000;

const AUTOPILOT_LEVEL: AiLevel = 'mid';

const aiOnly = (battle: BattleState) => battle.seats.every((seat) => aiLevelOf(seat.trainerId));

const seatedPlayers = (battle: BattleState): SeatedPlayer[] => battle.seats.map((seat) => ({ side: seat.side, human: !aiLevelOf(seat.trainerId) }));

function battleSides(preview: PreviewState, seatInput: (seat: number) => SeatInput): BattleSideInput[] {
  const seatsOn = (side: number) => preview.sides.flatMap((seat, index) => ((seat.side ?? index) === side ? [index] : []));
  return [0, 1].map((side) => {
    const [captain, partner] = seatsOn(side);
    return { ...seatInput(captain), ...(partner === undefined ? {} : { partner: seatInput(partner) }) };
  });
}

@Injectable()
export class LiveBattleService implements OnModuleDestroy {
  private readonly logger = new Logger(LiveBattleService.name);
  private readonly timings: ArenaTimings;
  private readonly timers = new Timers();
  private readonly seenTurns = new WeakMap<ClientConnection, number>();

  constructor(
    config: AppConfig,
    private readonly challenges: ChallengeRepository,
    private readonly trainers: TrainersService,
    private readonly presence: Presence,
    private readonly events: ArenaEvents,
    private readonly skynet: SkynetService,
    private readonly lobby: LobbyService,
    private readonly views: ArenaViews,
  ) {
    this.timings = config.timings;
  }

  onModuleDestroy(): void {
    this.timers.clear();
  }

  start(room: Room, preview: PreviewState): void {
    const seatInput = (seat: number): SeatInput => {
      const side = preview.sides[seat];
      return { trainerId: side.trainerId, name: side.name, avatar: side.avatar ?? this.views.avatarOf(side.trainerId, room.challenge), frame: side.frame ?? this.views.frameOf(side.trainerId), ball: this.views.ballOf(side.trainerId), entries: chosenEntries(preview, seat) };
    };
    const phase: BattlePhase = {
      kind: 'battle',
      battle: createBattle({ id: room.challenge.id, slots: MATCH_RULES[room.challenge.lineup.format].slots, sides: battleSides(preview, seatInput) }),
      startedAt: now(),
      deadline: null,
      jevAsked: new Set(),
      away: new Map(),
      autopilot: new Set(),
      surrenders: new Set(),
    };
    room.phase = phase;
    phase.battle.seats.forEach((seat, index) => {
      if (!inRoom(room, seat.trainerId)) this.markAway(room, phase, index);
    });
    this.armTimer(room, phase);
    broadcast(room, { type: 'start' });
    this.lobby.notify();
    this.nextAiTurn(room, phase);
  }

  fastForward(room: Room): void {
    const { phase } = room;
    if (phase.kind !== 'battle' || phase.battle.status !== 'active') return;
    const { battle } = phase;
    playToTheEnd(battle, (seat) => aiLevelOf(battle.seats[seat].trainerId) ?? AUTOPILOT_LEVEL);
    phase.surrenders.clear();
    if (battle.status === 'finished') this.finish(room, phase);
    else this.armTimer(room, phase);
    broadcast(room, { type: 'skipped' });
    if (battle.status === 'active') this.nextAiTurn(room, phase);
  }

  seatLeft(room: Room, trainerId: string | null): void {
    const { phase } = room;
    if (phase.kind !== 'battle' || inRoom(room, trainerId)) return;
    const seat = sideIn(phase.battle.seats, trainerId);
    if (seat !== null) this.markAway(room, phase, seat);
  }

  seatBack(room: Room, trainerId: string | null): void {
    const { phase } = room;
    if (phase.kind !== 'battle') return;
    const seat = sideIn(phase.battle.seats, trainerId);
    if (seat === null) return;
    phase.away.delete(seat);
    phase.autopilot.delete(seat);
  }

  act(ws: ClientConnection, actions: (Action | null)[]): void {
    const room = this.presence.roomOf(ws);
    if (room?.phase.kind !== 'battle' || room.phase.battle.status !== 'active') return;
    const { phase } = room;
    const seat = sideIn(phase.battle.seats, ws.trainerId);
    if (seat === null) return;
    let events: BattleEvent[] | null;
    try {
      events = submit(phase.battle, seat, ...actions);
    } catch (error) {
      return refuse(ws, error, this.logger);
    }
    if (events) this.afterResolve(room, phase, events);
    else broadcast(room, { type: 'ready' });
  }

  surrender(ws: ClientConnection): void {
    const room = this.presence.roomOf(ws);
    if (room?.phase.kind !== 'battle' || room.phase.battle.status !== 'active') return;
    const { phase } = room;
    const seat = sideIn(phase.battle.seats, ws.trainerId);
    if (seat === null) return;
    const { side } = phase.battle.seats[seat];
    phase.surrenders.add(seat);
    if (surrenderSettled(seatedPlayers(phase.battle), phase, side)) this.forfeitSide(room, phase, side);
    else broadcast(room, { type: 'presence' });
  }

  seen(ws: ClientConnection, turn: number): void {
    this.seenTurns.set(ws, Math.max(this.seenTurns.get(ws) ?? 0, turn));
  }

  private nextAiTurn(room: Room, phase: BattlePhase): void {
    const { battle } = phase;
    if (!aiOnly(battle)) return this.aiTurn(room, phase);
    const turn = battle.turn;
    const since = now();
    const check = () => {
      if (room.phase !== phase) return;
      const waited = now() - since;
      const watching = [...room.sockets].filter((ws) => ws.open).map((ws) => this.seenTurns.get(ws));
      if (waited >= this.timings.aiVsAiPauseMs && (waited >= this.timings.aiVsAiViewerWaitMs || !viewersBehind(watching, turn)))
        return this.aiTurn(room, phase);
      this.timers.after(250, check);
    };
    this.timers.after(Math.min(this.timings.aiVsAiPauseMs, 250), check);
  }

  private aiTurn(room: Room, phase: BattlePhase): void {
    const { battle } = phase;
    if (battle.status !== 'active') return;
    let acted = false;
    for (const [seatIndex, seat] of battle.seats.entries()) {
      const level = aiLevelOf(seat.trainerId) ?? (phase.autopilot.has(seatIndex) ? AUTOPILOT_LEVEL : null);
      if (!level || !needsAction(battle, seatIndex)) continue;
      if (level === JEV_LEVEL) {
        void this.jevTurn(room, phase, seatIndex).catch((e) => this.logger.error(`Skynet: ${e}`));
        continue;
      }
      const planned = chooseOrder(battle, seatIndex, level);
      const order = planned.length ? planned : autoOrder(battle, seatIndex);
      if (!order.length) continue;
      acted = true;
      const events = this.submitOrAuto(battle, seatIndex, order);
      if (events) return this.afterResolve(room, phase, events);
    }
    if (acted) broadcast(room, { type: 'ready' });
  }

  private submitOrAuto(battle: BattleState, seat: number, order: Action[]): BattleEvent[] | null {
    try {
      return submit(battle, seat, ...order);
    } catch (error) {
      this.logger.warn(`La IA no pudo jugar su orden (${error}): juega una automática.`);
      return submit(battle, seat, ...autoOrder(battle, seat));
    }
  }

  private async jevTurn(room: Room, phase: BattlePhase, seat: number): Promise<void> {
    const { battle, jevAsked } = phase;
    const at = `${battle.turn}:${battle.phase}`;
    if (jevAsked.has(at)) return;
    jevAsked.add(at);
    const picked = await this.skynet.choose(battle, seat);
    jevAsked.delete(at);
    if (room.phase !== phase || battle.status !== 'active' || `${battle.turn}:${battle.phase}` !== at || !needsAction(battle, seat)) return;
    const action = picked ?? chooseAction(battle, seat, JEV_LEVEL) ?? autoAction(battle, seat);
    if (!action) return;
    let events: BattleEvent[] | null;
    try {
      events = submit(battle, seat, action);
    } catch (error) {
      this.logger.warn(`Skynet: no se pudo jugar su acción (${error}).`);
      return;
    }
    if (events) this.afterResolve(room, phase, events);
    else broadcast(room, { type: 'ready' });
  }

  private armTimer(room: Room, phase: BattlePhase): void {
    clearTimeout(room.timer ?? undefined);
    room.timer = null;
    phase.deadline = null;
    const { battle } = phase;
    if (battle.status !== 'active') return;
    const limit = turnLimitFor(room.challenge.lineup.format, this.timings.turnLimitMs);
    const ms = someoneAbsent(room, battle.seats.filter((_, seat) => !phase.autopilot.has(seat))) ? Math.min(this.timings.absentLimitMs, limit) : limit;
    phase.deadline = now() + ms;
    room.timer = setTimeout(() => {
      try {
        this.timeUp(room, phase);
      } catch (error) {
        this.logger.error(`Turno vencido: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
      }
    }, ms);
    room.timer.unref();
  }

  private timeUp(room: Room, phase: BattlePhase): void {
    this.afterResolve(room, phase, timeOut(phase.battle), true);
  }

  private afterResolve(room: Room, phase: BattlePhase, events: BattleEvent[], timedOut = false): void {
    phase.surrenders.clear();
    if (phase.battle.status === 'finished') this.finish(room, phase);
    else this.armTimer(room, phase);
    broadcast(room, { type: 'events', events, timedOut });
    if (!aiOnly(phase.battle) && this.playForcedMoves(room, phase)) return;
    this.nextAiTurn(room, phase);
  }

  private playForcedMoves(room: Room, phase: BattlePhase): boolean {
    const { battle } = phase;
    let submitted = false;
    for (const seat of battle.seats.keys()) {
      const order = forcedOrder(battle, seat);
      if (!order) continue;
      submitted = true;
      const events = submit(battle, seat, ...order);
      for (const chosen of actionsOf(battle, seat)) chosen.auto = true;
      if (events) {
        this.afterResolve(room, phase, events);
        return true;
      }
    }
    if (submitted) broadcast(room, { type: 'ready' });
    return false;
  }

  private markAway(room: Room, phase: BattlePhase, seat: number): void {
    if (!autopilotAllowed(seatedPlayers(phase.battle), seat)) return;
    const leave = {};
    phase.away.set(seat, leave);
    this.timers.after(this.timings.seatGraceMs, () => {
      if (room.phase !== phase || phase.away.get(seat) !== leave || phase.battle.status !== 'active') return;
      this.takeOver(room, phase, seat);
    });
  }

  private takeOver(room: Room, phase: BattlePhase, seat: number): void {
    const { battle } = phase;
    const { side } = battle.seats[seat];
    phase.autopilot.add(seat);
    if (surrenderSettled(seatedPlayers(battle), phase, side)) return this.forfeitSide(room, phase, side);
    if (sideAbandoned(seatedPlayers(battle), phase.autopilot, side)) {
      const leaves = [...phase.away.entries()].filter(([away]) => battle.seats[away].side === side);
      this.timers.after(this.timings.absentLimitMs, () => {
        if (room.phase === phase && battle.status === 'active' && leaves.every(([away, leave]) => phase.away.get(away) === leave)) this.forfeitSide(room, phase, side);
      });
    }
    broadcast(room, { type: 'presence' });
    this.aiTurn(room, phase);
  }

  private forfeitSide(room: Room, phase: BattlePhase, side: number): void {
    clearTimeout(room.timer ?? undefined);
    this.afterResolve(room, phase, forfeit(phase.battle, side));
  }

  private finish(room: Room, phase: BattlePhase): void {
    clearTimeout(room.timer ?? undefined);
    phase.deadline = null;
    const { battle } = phase;
    const { challenge } = room;
    const winnerId = battle.winner !== null ? captainOf(battle, battle.winner).trainerId : null;
    challenge.finish({ winnerId, turns: battle.turn, final: { ...publicState(battle), ...duoOf(phase) }, at: now() });
    if (battle.winner !== null && isHumanDuel(challenge))
      this.trainers.recordRankedResult(captainOf(battle, battle.winner).trainerId, captainOf(battle, 1 - battle.winner).trainerId);
    this.challenges.save(challenge);
    this.lobby.notify();
    this.events.matchFinished({ challenge, winnerSide: battle.winner });
    this.timers.after(FINISHED_ROOM_MS, () => this.presence.dropIfEmpty(room));
  }
}
