import type { Party, QueueFormat } from './party.js';

const searchingSince = (party: Party): number | null => (party.state.kind === 'searching' ? party.state.since : null);

export function pairUp(parties: readonly Party[], format: QueueFormat): [Party, Party] | null {
  const waiting = parties
    .flatMap((party) => {
      const since = searchingSince(party);
      return party.format === format && party.full && since !== null ? [{ party, since }] : [];
    })
    .sort((a, b) => a.since - b.since)
    .map(({ party }) => party);
  const [first, ...rest] = waiting;
  if (!first) return null;
  const rival = rest.find((other) => !other.members.some((member) => first.isMember(member.id)));
  return rival ? [first, rival] : null;
}
