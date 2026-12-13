import { trainerShort } from '../../names.ts';
import type { BattleFrame, BattleSide, DuoSeat } from '../battle.ts';

type DuoFrame = Pick<BattleFrame, 'you' | 'seat' | 'duo'>;

export interface Partner {
  name: string;
  owing: boolean;
  away: boolean;
  autopilot: boolean;
  surrendered: boolean;
}

export function partnerOf(frame: DuoFrame): Partner | null {
  const { duo, seat } = frame;
  if (!duo || seat == null) return null;
  const { seats } = duo;
  const at = seats.findIndex((other, index) => index !== seat && other.side === seats[seat]?.side);
  if (at === -1) return null;
  return { name: trainerShort(seats[at].name), owing: duo.owing.includes(at), away: duo.away.includes(at), autopilot: duo.autopilot.includes(at), surrendered: duo.surrenders.includes(at) };
}

export function pairName(frame: DuoFrame, side: number): string | null {
  const names = frame.duo?.seats.filter((seat) => seat.side === side).map((seat) => trainerShort(seat.name)) ?? [];
  return names.length > 1 ? names.join(' y ') : null;
}

export const sideTitle = (frame: DuoFrame & { state: { sides: { name: string }[] } }, side: number): string => pairName(frame, side) ?? trainerShort(frame.state.sides[side]?.name ?? '');

export const sideTitles = (frame: DuoFrame & { state: { sides: { name: string }[] } }): [string, string] => [sideTitle(frame, 0), sideTitle(frame, 1)];

export const youSurrendered = (frame: DuoFrame): boolean => frame.seat != null && Boolean(frame.duo?.surrenders.includes(frame.seat));

export function sideTrainers(frame: Pick<BattleFrame, 'duo'> & { state: { sides: Pick<BattleSide, 'name' | 'avatar'>[] } }, side: number): Pick<DuoSeat, 'name' | 'avatar'>[] {
  const seats = frame.duo?.seats.filter((seat) => seat.side === side) ?? [];
  const captain = frame.state.sides[side];
  return seats.length > 1 ? seats : [{ name: captain.name, avatar: captain.avatar }];
}

export function ownerOf(frame: Pick<BattleFrame, 'duo'>, side: number, index: number): { ball: string | null; partner: boolean } {
  const owner = frame.duo?.owners[side]?.[index];
  const seats = frame.duo?.seats ?? [];
  const seat = owner === undefined ? undefined : seats[owner];
  if (!seat) return { ball: null, partner: false };
  return { ball: seat.ball ?? null, partner: seats.findIndex((other) => other.side === side) !== owner };
}

export const partnerFighter = (frame: DuoFrame, side: number, index: number): boolean => {
  const owner = frame.duo?.owners[side]?.[index];
  return frame.you === side && owner !== undefined && owner !== frame.seat;
};

export const ownerName = (frame: DuoFrame, side: number, index: number): string | null => fighterOwner(frame, side, index)?.name ?? null;

export interface DuoColumns {
  names: [string, string];
  order: number[];
  places: Record<number, { 'grid-column': string; 'grid-row': string }>;
}

export function duoColumns(frame: DuoFrame, side: number): DuoColumns | null {
  const owners = frame.duo?.owners[side];
  const seats = frame.duo?.seats ?? [];
  const sideSeats = seats.flatMap((seat, at) => (seat.side === side ? [at] : []));
  if (!owners || sideSeats.length !== 2) return null;
  const columnSeats = frame.seat != null && sideSeats.includes(frame.seat) ? [frame.seat, ...sideSeats.filter((at) => at !== frame.seat)] : sideSeats;
  const byColumn = columnSeats.map((seat) => owners.flatMap((owner, index) => (owner === seat ? [index] : [])));
  const places = Object.fromEntries(byColumn.flatMap((indexes, column) => indexes.map((index, row) => [index, { 'grid-column': String(column + 1), 'grid-row': String(row + 2) }])));
  return { names: [trainerShort(seats[columnSeats[0]].name), trainerShort(seats[columnSeats[1]].name)], order: byColumn.flat(), places };
}

export function fighterOwner(frame: DuoFrame, side: number, index: number): { you: boolean; name: string } | null {
  const owner = frame.duo?.owners[side]?.[index];
  const seat = owner === undefined ? undefined : frame.duo?.seats[owner];
  return seat ? { you: owner === frame.seat, name: trainerShort(seat.name) } : null;
}

export function yourFightersDown(frame: DuoFrame & { state: { sides: { team: { hp: number }[] }[] } }): boolean {
  if (!frame.duo || frame.you == null || frame.seat == null) return false;
  const owners = frame.duo.owners[frame.you] ?? [];
  const team = frame.state.sides[frame.you]?.team ?? [];
  const yours = team.filter((_, index) => owners[index] === frame.seat);
  return yours.length > 0 && yours.every((fighter) => fighter.hp <= 0);
}
