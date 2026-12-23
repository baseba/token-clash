import type { AiLevel, BattleMode, QueueFormat } from '../lib/battle.ts';

export interface PartyMember {
  id: string;
  name: string;
  online: boolean;
}

export interface PartySeat extends PartyMember {
  ai: AiLevel | null;
  avatar?: string | null;
  frame?: string | null;
}

export interface QueueParty {
  id: string;
  format: QueueFormat;
  mode: BattleMode;
  visibility?: 'public' | 'private';
  leaderId: string;
  members: PartyMember[];
  seats: (PartySeat | null)[];
  searching: number;
}

export const freeSeatCount = (party: Pick<QueueParty, 'seats'>): number => party.seats.filter((seat) => !seat).length;

export type PartyState = { kind: 'gathering' } | { kind: 'searching'; waitedMs: number } | { kind: 'matched'; room: string } | { kind: 'closed' };

export type QueueFrame =
  | { type: 'party'; party: QueueParty & { state: PartyState } }
  | { type: 'gone'; reason?: string }
  | { type: 'foreign' }
  | { type: 'refused'; error: string }
  | { type: 'party-refused'; action: 'search' | 'ai' | 'seat'; error: string }
  | { type: 'error'; error: string };
