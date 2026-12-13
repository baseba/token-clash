import type { Party, QueueFormat } from './party.js';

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
