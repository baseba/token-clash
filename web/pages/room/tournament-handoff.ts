export interface CameFromMatch {
  tournamentId: string;
  challengeId: string;
}

let cameFromMatch: CameFromMatch | null = null;

export function setCameFromMatch(next: CameFromMatch | null): void {
  cameFromMatch = next;
}

export function takeCameFromMatch(tournamentId: string): string | null {
  const challengeId = cameFromMatch?.tournamentId === tournamentId ? cameFromMatch.challengeId : null;
  cameFromMatch = null;
  return challengeId;
}
