import { entryOfSeat, humanCount, teamCountOf, type TournamentState } from '../../arena/domain/tournament.js';
import { isHumanDuel, type ChallengeState } from '../../arena/domain/challenge.js';
import { collectible, uniqueSpecies } from '../../catalog/domain/variant.js';
import { TURN_LIMIT } from '../../combat/domain/battle.js';
import { isContributor } from '../../trainers/domain/contributors.js';
import type { Equipped, TrainerState } from '../../trainers/domain/trainer.js';
import { eloRatings, type RatedDuel } from '../domain/elo.js';
import { byRanking } from '../domain/ranking.js';

const RECENT = 12;
const TOP_MONS = 12;
const ACTIVE_NOW_MS = 15 * 60_000;
const ACTIVE_DAY_MS = 24 * 60 * 60_000;
const LEADERBOARD_SIZE = 50;

type TrainerLike = Pick<TrainerState, 'id' | 'name' | 'wins' | 'losses' | 'roster'> & Partial<Pick<TrainerState, 'totalTokens' | 'lastSeen' | 'github'>>;

export interface StatsSource {
  trainers: Record<string, TrainerLike>;
  challenges: Record<string, ChallengeState>;
  tournaments?: Record<string, TournamentState>;
}

const nameOf = (source: StatsSource, id: string | null | undefined, fallback?: string | null) => (id ? source.trainers[id]?.name : undefined) ?? fallback ?? '¿?';

const championOf = (tournament: TournamentState) => (tournament.champion === undefined ? undefined : tournament.seats[tournament.champion]);

const championName = (source: StatsSource, tournament: TournamentState): string =>
  tournament.seats
    .filter((_, seat) => entryOfSeat(tournament.format, seat) === tournament.champion)
    .map((seat) => nameOf(source, seat.ai ? null : seat.id, seat.name))
    .join(' y ');

const ratedDuelOf = (challenge: ChallengeState): RatedDuel[] =>
  isHumanDuel(challenge) && challenge.status === 'finished' && challenge.guestId
    ? [{ id: challenge.id, players: [challenge.hostId, challenge.guestId], winnerId: challenge.winnerId ?? null, finishedAt: challenge.finishedAt }]
    : [];

const eloOf = (challenges: readonly ChallengeState[]) => eloRatings(challenges.flatMap(ratedDuelOf));

export function rankingOf(trainers: TrainerLike[], challenges: readonly ChallengeState[]) {
  const ratings = eloOf(challenges);
  return trainers
    .flatMap((trainer) => {
      const elo = ratings.get(trainer.id);
      if (elo === undefined) return [];
      const games = trainer.wins + trainer.losses;
      return {
        id: trainer.id,
        name: trainer.name,
        contributor: isContributor(trainer.github),
        elo,
        wins: trainer.wins,
        losses: trainer.losses,
        games,
        winRate: games ? trainer.wins / games : null,
        rosterSize: uniqueSpecies(collectible(trainer.roster)).length,
        shinies: collectible(trainer.roster).filter((e) => e.shiny).length,
        totalTokens: trainer.totalTokens ?? 0,
      };
    })
    .sort(byRanking);
}

type LeaderboardTrainer = TrainerLike & Pick<TrainerState, 'totalTokens'> & { look: string; equipped?: Equipped; shinies: number };

export function leaderboardOf(trainers: LeaderboardTrainer[], challenges: readonly ChallengeState[]) {
  const ratings = eloOf(challenges);
  return trainers
    .map((trainer) => ({
      id: trainer.id,
      name: trainer.name,
      contributor: isContributor(trainer.github),
      avatar: trainer.look,
      frame: trainer.equipped?.frame ?? null,
      elo: ratings.get(trainer.id) ?? null,
      wins: trainer.wins,
      losses: trainer.losses,
      rosterSize: uniqueSpecies(collectible(trainer.roster)).length,
      shinies: trainer.shinies,
      totalTokens: trainer.totalTokens,
    }))
    .sort(byRanking)
    .slice(0, LEADERBOARD_SIZE);
}

export function playersOf<T extends TrainerLike>(trainers: T[]): T[][] {
  const parent = trainers.map((_, i) => i);
  const find = (node: number): number => (parent[node] === node ? node : (parent[node] = find(parent[node])));
  const ownerOf = new Map<string, number>();
  trainers.forEach((trainer, i) => {
    for (const entry of trainer.roster) {
      if (!entry.id) continue;
      const owner = ownerOf.get(entry.id);
      if (owner === undefined) ownerOf.set(entry.id, i);
      else parent[find(i)] = find(owner);
    }
  });
  const groups = new Map<number, T[]>();
  trainers.forEach((t, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), t]));
  return [...groups.values()];
}

function uniqueEntries(trainers: TrainerLike[]) {
  const byKey = new Map<string, TrainerLike['roster'][number]>();
  for (const trainer of trainers) trainer.roster.forEach((e, i) => byKey.set(e.id ?? `${trainer.id}:${i}`, e));
  return [...byKey.values()];
}

const activeSince = (players: TrainerLike[][], since: number) => players.filter((group) => group.some((t) => (t.lastSeen ?? 0) >= since)).length;

function monUsage(battles: ChallengeState[]) {
  const usage = new Map<string, { name: string; sprite?: string; types?: string[]; uses: number; wins: number }>();
  for (const { final } of battles) {
    if (!final) continue;
    final.sides.forEach((side, sideIndex) => {
      for (const fighter of side.team) {
        if (!fighter.speciesName || fighter.hidden) continue;
        const key = fighter.speciesName;
        const row = usage.get(key) ?? { name: fighter.speciesName, sprite: fighter.sprite, types: fighter.types, uses: 0, wins: 0 };
        row.uses += 1;
        if (final.winner === sideIndex) row.wins += 1;
        usage.set(key, row);
      }
    });
  }
  return [...usage.values()].sort((a, b) => b.uses - a.uses || b.wins - a.wins || a.name.localeCompare(b.name)).slice(0, TOP_MONS);
}

export function serverStats(source: StatsSource, now = Date.now()) {
  const trainers = Object.values(source.trainers);
  const players = playersOf(trainers);
  const entries = uniqueEntries(trainers);
  const challenges = Object.values(source.challenges);
  const pvp = challenges.filter((c) => isHumanDuel(c) && c.status === 'finished' && c.final);
  const vsAi = challenges.filter((c) => c.ai && !c.aiOnly && c.status === 'finished');
  const turns = pvp.reduce((sum, c) => sum + Math.min(c.turns ?? 0, TURN_LIMIT), 0);
  return {
    totals: {
      trainers: players.length,
      accounts: trainers.length,
      pokemon: entries.length,
      species: new Set(entries.map((e) => e.finalID)).size,
      shinies: entries.filter((e) => e.shiny).length,
      tokens: players.reduce((sum, group) => sum + Math.max(...group.map((t) => t.totalTokens ?? 0)), 0),
      battles: pvp.length,
      randomBattles: pvp.filter((c) => c.mode === 'random').length,
      draws: pvp.filter((c) => !c.winnerId).length,
      avgTurns: pvp.length ? Math.round((turns / pvp.length) * 10) / 10 : null,
      aiBattles: vsAi.length,
      aiWins: vsAi.filter((c) => c.winnerId && c.winnerId === c.hostId).length,
      activeNow: activeSince(players, now - ACTIVE_NOW_MS),
      activeToday: activeSince(players, now - ACTIVE_DAY_MS),
    },
    ranking: rankingOf(trainers, challenges),
    recent: pvp
      .sort((a, b) => (b.finishedAt ?? b.createdAt) - (a.finishedAt ?? a.createdAt))
      .slice(0, RECENT)
      .map((c) => ({
        id: c.id,
        host: nameOf(source, c.hostId, c.hostName),
        guest: nameOf(source, c.guestId, c.guestName),
        winner: c.winnerId === c.hostId ? 'host' : c.winnerId === c.guestId ? 'guest' : null,
        mode: c.mode,
        turns: c.turns ?? null,
        finishedAt: c.finishedAt ?? c.createdAt,
      })),
    topMons: monUsage(pvp),
    tournaments: tournamentStats(source),
  };
}

export function tournamentStats(source: StatsSource) {
  const done = Object.values(source.tournaments ?? {}).filter((t) => t.status === 'finished' && t.bracket && humanCount(t) >= 2);
  type Row = { id: string; name: string; titles: number; finals: number; played: number; wins: number; losses: number };
  const rows = new Map<string, Row>();
  const row = (seat: { id: string; name: string }) => {
    const known = rows.get(seat.id);
    if (known) return known;
    const created = { id: seat.id, name: nameOf(source, seat.id, seat.name), titles: 0, finals: 0, played: 0, wins: 0, losses: 0 };
    rows.set(seat.id, created);
    return created;
  };
  for (const tournament of done) {
    const bracket = tournament.bracket ?? [];
    const final = bracket.at(-1)?.[0];
    tournament.seats.forEach((seat, at) => {
      if (seat.ai) return;
      const i = entryOfSeat(tournament.format, at);
      const stats = row(seat);
      stats.played += 1;
      if (tournament.champion === i) stats.titles += 1;
      if (final && (final.seatA === i || final.seatB === i)) stats.finals += 1;
      for (const match of bracket.flat()) {
        if (match.winner === null || (match.seatA !== i && match.seatB !== i)) continue;
        if (match.winner === i) stats.wins += 1;
        else stats.losses += 1;
      }
    });
  }
  const ranking = [...rows.values()].sort((a, b) => b.titles - a.titles || b.finals - a.finals || b.wins - a.wins || a.losses - b.losses || a.name.localeCompare(b.name));
  const recent = done
    .sort((a, b) => (b.finishedAt ?? b.createdAt) - (a.finishedAt ?? a.createdAt))
    .slice(0, RECENT)
    .map((tournament) => {
      const champ = championOf(tournament);
      return {
        id: tournament.id,
        size: tournament.size,
        mode: tournament.mode,
        humans: humanCount(tournament),
        champion: champ ? championName(source, tournament) : '¿?',
        championAi: !!champ?.ai,
        finishedAt: tournament.finishedAt ?? tournament.createdAt,
      };
    });
  return {
    totals: { tournaments: done.length, matches: done.reduce((n, t) => n + teamCountOf(t) - 1, 0), aiTitles: done.filter((t) => championOf(t)?.ai).length },
    ranking,
    recent,
  };
}
