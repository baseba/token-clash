import { type Party, type Placement, type QueueFormat, sideOfSeat } from './party.js';

const searchingSince = (party: Party): number | null => (party.state.kind === 'searching' ? party.state.since : null);

function searchingOldestFirst(parties: readonly Party[], format: QueueFormat): Party[] {
  return parties
    .flatMap((party) => {
      const since = searchingSince(party);
      return party.format === format && since !== null ? [{ party, since }] : [];
    })
    .sort((a, b) => a.since - b.since)
    .map(({ party }) => party);
}

const shareSomeone = (one: Party, other: Party): boolean => other.members.some((member) => one.isMember(member.id));

export function pairUp(parties: readonly Party[], format: QueueFormat): [Party, Party] | null {
  const [first, ...rest] = searchingOldestFirst(parties, format).filter((party) => party.full);
  if (!first) return null;
  const rival = rest.find((other) => other.mode === first.mode && !shareSomeone(first, other));
  return rival ? [first, rival] : null;
}

export function placementInto(host: Party, guest: Party): Placement[] | null {
  const groups = [0, 1].map((side) => guest.seats.flatMap((seat, index) => (seat && !seat.ai && sideOfSeat(index) === side ? [{ id: seat.id, name: seat.name }] : [])));
  for (const flip of [false, true]) {
    const placements = groups.flatMap((group, side) => {
      const free = host.freeSeatsOn((flip ? 1 - side : side) as 0 | 1);
      return group.length <= free.length ? group.map((member, i) => ({ member, seat: free[i] })) : [];
    });
    if (placements.length === guest.members.length) return placements;
  }
  return null;
}

export interface Merge {
  host: Party;
  guest: Party;
  placements: Placement[];
}

export function nextMerge(parties: readonly Party[]): Merge | null {
  const open = searchingOldestFirst(parties, 'duo').filter((party) => !party.full);
  for (const [i, host] of open.entries()) {
    for (const guest of open.slice(i + 1)) {
      if (guest.mode !== host.mode || shareSomeone(host, guest)) continue;
      const placements = placementInto(host, guest);
      if (placements) return { host, guest, placements };
    }
  }
  return null;
}
