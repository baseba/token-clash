export interface SeatedPlayer {
  side: number;
  human: boolean;
}

export interface SideVotes {
  surrenders: ReadonlySet<number>;
  autopilot: ReadonlySet<number>;
}

const humansOn = (seats: readonly SeatedPlayer[], side: number): number[] => seats.flatMap((seat, index) => (seat.human && seat.side === side ? [index] : []));

export function autopilotAllowed(seats: readonly SeatedPlayer[], seat: number): boolean {
  const own = seats[seat];
  return !!own?.human && humansOn(seats, own.side).length > 1;
}

export function surrenderSettled(seats: readonly SeatedPlayer[], { surrenders, autopilot }: SideVotes, side: number): boolean {
  const humans = humansOn(seats, side);
  return humans.some((seat) => surrenders.has(seat)) && humans.every((seat) => surrenders.has(seat) || autopilot.has(seat));
}

export function sideAbandoned(seats: readonly SeatedPlayer[], autopilot: ReadonlySet<number>, side: number): boolean {
  const humans = humansOn(seats, side);
  return humans.length > 1 && humans.every((seat) => autopilot.has(seat));
}
