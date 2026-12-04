import type { Logger } from '@nestjs/common';
import { actionsOf, choices, needsAction, publicState, validActions, viewEvents, type BattleEvent, type BattleState } from '../../combat/domain/battle.js';
import { partnersIn, previewView, type PreviewState } from '../../combat/domain/team-preview.js';
import { now } from '../../shared/domain/clock.js';
import { DomainError } from '../../shared/domain/errors.js';
import type { ClientConnection } from './connection.js';
import { inRoom, type BattlePhase, type CountdownPlayer, type Room } from './presence.js';

export type FrameCause =
  | { type: 'lobby' | 'countdown' | 'preview' | 'presence' | 'ready' | 'start' }
  | { type: 'events'; events: BattleEvent[]; timedOut: boolean };

export function sideIn(sides: { trainerId: string }[], trainerId: string | null | undefined): number | null {
  if (!trainerId) return null;
  const index = sides.findIndex((side) => side.trainerId === trainerId);
  return index === -1 ? null : index;
}

export function battleSideOf(battle: BattleState, trainerId: string | null | undefined): number | null {
  const seat = sideIn(battle.seats, trainerId);
  return seat === null ? null : battle.seats[seat].side;
}

function duoView({ battle, away, autopilot, surrenders }: BattlePhase) {
  return {
    seats: battle.seats.map((seat) => ({ name: seat.name, side: seat.side })),
    owners: battle.sides.map((side) => side.team.map((fighter) => fighter.seat)),
    owing: battle.seats.flatMap((_, seat) => (needsAction(battle, seat) ? [seat] : [])),
    away: [...away.keys()].sort((a, b) => a - b),
    autopilot: [...autopilot].sort((a, b) => a - b),
    surrenders: [...surrenders].sort((a, b) => a - b),
  };
}

function withPartners(room: Room, players: CountdownPlayer[]): (CountdownPlayer & { partner?: string })[] {
  const seats = room.challenge.seats();
  return players.map((player, side) => {
    const partner = seats.find((seat) => seat.side === side && seat.id !== player.id);
    return partner ? { ...player, partner: partner.name } : player;
  });
}

export function frameFor(room: Room, ws: ClientConnection, cause: FrameCause): Record<string, unknown> {
  const { phase } = room;
  switch (phase.kind) {
    case 'waiting':
      return { type: 'waiting', watchers: room.sockets.size };
    case 'readyCheck': {
      const you = phase.players.findIndex((player) => player.id === ws.trainerId);
      return {
        type: 'lobby',
        players: phase.players.map((player) => ({ ...player, ready: phase.ready.has(player.id), online: inRoom(room, player.id) })),
        you: you === -1 ? null : you,
      };
    }
    case 'countdown':
      return {
        ...cause,
        type: 'countdown',
        ms: Math.max(0, phase.endsAt - now()),
        players: withPartners(room, phase.players),
        you: room.challenge.sideOf(ws.trainerId),
        tournament: phase.tournament,
        waiting: phase.waiting,
      };
    case 'preview': {
      const you = sideIn(phase.preview.sides, ws.trainerId);
      return {
        ...cause,
        type: cause.type === 'presence' || cause.type === 'ready' ? 'preview' : cause.type,
        preview: previewView(phase.preview, you),
        you,
        deadline: phase.deadline,
        watchers: room.sockets.size,
      };
    }
    case 'battle': {
      const { battle } = phase;
      const seat = sideIn(battle.seats, ws.trainerId);
      const you = battleSideOf(battle, ws.trainerId);
      return {
        ...cause,
        ...(cause.type === 'events' ? { events: viewEvents(cause.events, you) } : {}),
        state: publicState(battle, you),
        you,
        actions: seat === null ? [] : validActions(battle, seat),
        forced: seat !== null && actionsOf(battle, seat).some((action) => action.auto),
        deadline: phase.deadline,
        watchers: room.sockets.size,
        ...(battle.slots === 2 ? { seat, choices: seat === null ? [] : choices(battle, seat) } : {}),
        ...(battle.seats.length > battle.sides.length ? { duo: duoView(phase) } : {}),
      };
    }
  }
}

export function broadcast(room: Room, cause: FrameCause): void {
  for (const ws of room.sockets) if (ws.open) ws.send(frameFor(room, ws, cause));
}

export function broadcastDraft(room: Room, preview: PreviewState, drafter: number): void {
  const partners = partnersIn(preview, drafter);
  for (const ws of room.sockets) {
    const seat = sideIn(preview.sides, ws.trainerId);
    if (ws.open && (seat === null || partners[seat])) ws.send(frameFor(room, ws, { type: 'preview' }));
  }
}

export function refusalOf(error: unknown, logger: Pick<Logger, 'error'>): string {
  if (error instanceof DomainError) return error.message;
  logger.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
  return 'Algo falló en el servidor. Intenta de nuevo.';
}

export function refuse(ws: ClientConnection, error: unknown, logger: Pick<Logger, 'error'>): void {
  ws.send({ type: 'error', error: refusalOf(error, logger) });
}
