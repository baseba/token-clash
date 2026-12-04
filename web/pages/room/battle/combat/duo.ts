import { trainerShort } from '../../names.ts';
import type { BattleFrame } from '../battle.ts';

type DuoFrame = Pick<BattleFrame, 'you' | 'seat' | 'duo'>;

export interface Partner {
  name: string;
  owing: boolean;
  autopilot: boolean;
  surrendered: boolean;
}

export function partnerOf(frame: DuoFrame): Partner | null {
  const { duo, seat } = frame;
  if (!duo || seat == null) return null;
  const { seats } = duo;
  const at = seats.findIndex((other, index) => index !== seat && other.side === seats[seat]?.side);
  if (at === -1) return null;
  return { name: trainerShort(seats[at].name), owing: duo.owing.includes(at), autopilot: duo.autopilot.includes(at), surrendered: duo.surrenders.includes(at) };
}

export const youSurrendered = (frame: DuoFrame): boolean => frame.seat != null && Boolean(frame.duo?.surrenders.includes(frame.seat));

export const partnerFighter = (frame: DuoFrame, side: number, index: number): boolean => {
  const owner = frame.duo?.owners[side]?.[index];
  return frame.you === side && owner !== undefined && owner !== frame.seat;
};
