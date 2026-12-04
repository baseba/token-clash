import { conflict, type DomainError, notFound } from '../../shared/domain/errors.js';
import type { BattleMode, Challenge } from './challenge.js';
import { isFull, type Tournament } from './tournament.js';

export const HOST_GRACE_MS = 20_000;

type RoomLike = Pick<Challenge, 'status' | 'createdAt' | 'hostId' | 'ai' | 'visibility' | 'mode'>;
type Listing = Pick<Challenge | Tournament, 'createdAt'>;
type HostWaiting<T> = (listing: T) => boolean;

const hostPresent = <T extends Listing>(listing: T, now: number, hostWaiting: HostWaiting<T>) =>
  now - listing.createdAt < HOST_GRACE_MS || hostWaiting(listing);

export function openRooms<T extends RoomLike>(challenges: Record<string, T> | T[], { now, hostWaiting = () => false }: { now: number; hostWaiting?: HostWaiting<T> }): T[] {
  return Object.values(challenges)
    .filter((c) => c.status === 'open' && !c.ai && c.visibility === 'public' && hostPresent(c, now, hostWaiting))
    .sort((a, b) => a.createdAt - b.createdAt);
}

export function openTournaments(tournaments: Tournament[], { now, hostWaiting = () => false }: { now: number; hostWaiting?: HostWaiting<Tournament> }): Tournament[] {
  return tournaments
    .filter((t) => t.status === 'open' && t.visibility === 'public' && !isFull(t) && hostPresent(t, now, hostWaiting))
    .sort((a, b) => a.createdAt - b.createdAt);
}

export function matchFor<T extends RoomLike>(rooms: T[], { trainerId, mode }: { trainerId: string; mode: BattleMode }): { own: T | null; rival: T | null } {
  const same = rooms.filter((c) => c.mode === mode);
  return { own: same.find((c) => c.hostId === trainerId) ?? null, rival: same.find((c) => c.hostId !== trainerId) ?? null };
}

export function joinBlocker(
  room: Challenge | undefined,
  { trainerId, now, hostWaiting = () => false }: { trainerId: string; now: number; hostWaiting?: HostWaiting<Challenge> },
): DomainError | null {
  if (!room) return notFound('Esa sala ya no existe.');
  const blocked = room.joinBlocker(trainerId);
  if (blocked) return blocked;
  if (room.visibility === 'public' && !hostPresent(room, now, hostWaiting))
    return conflict('El anfitrión ya no está en la sala. Busca otra o abre la tuya.');
  return null;
}
