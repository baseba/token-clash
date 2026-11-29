import { connectTournamentFeed, type TournamentFeed } from '../../components/room/tournament-feed.ts';
import { setCameFromMatch } from '../../state/tournament-handoff.ts';
import type { Tournament } from '../tournament/tournament.ts';
import { battlePath, RESULT_HOLD_MS, RESULT_WAIT_MS, sleep, type Challenge } from './battle.ts';

export interface FollowOptions {
  resultShown: () => Promise<void> | null;
  navigate: (path: string) => void;
}

export function followTournament(challenge: Pick<Challenge, 'id'> & { tournament: { id: string } }, { resultShown, navigate }: FollowOptions): TournamentFeed {
  let previous: { current: string | null } | null = null;
  let leaving = false;
  let stopped = false;
  const leave = async (tournament: Tournament) => {
    if (leaving) return;
    leaving = true;
    const shown = resultShown();
    if (shown) await Promise.race([shown, sleep(RESULT_WAIT_MS)]);
    await sleep(RESULT_HOLD_MS);
    if (stopped) return;
    setCameFromMatch({ tournamentId: tournament.id, challengeId: challenge.id });
    navigate(`/t/${tournament.id}`);
  };
  const feed = connectTournamentFeed<Tournament>(challenge.tournament.id, {
    onTournament(tournament) {
      const current = tournament.current?.challengeId ?? null;
      const was = previous;
      previous = { current };
      if (!was || stopped) return;
      if (was.current === challenge.id && current !== challenge.id) return void leave(tournament);
      if (current && current !== challenge.id && current !== was.current && !leaving) navigate(battlePath(current));
    },
  });
  return {
    send: feed.send,
    stop() {
      stopped = true;
      feed.stop();
    },
  };
}
