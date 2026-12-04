import { AI_ORDER, type AiLevel, type BattleMode } from '../../lib/battle.ts';
import { plural } from '../../lib/format.ts';

export interface Standing {
  id: string;
  name: string;
  wins: number;
  losses: number;
}

export interface RankedTrainer extends Standing {
  contributor: boolean;
  elo: number;
  games: number;
  winRate: number | null;
  rosterSize: number;
  shinies: number;
  totalTokens: number;
}

export interface RecentBattle {
  id: string;
  host: string;
  guest: string;
  winner: 'host' | 'guest' | null;
  mode: BattleMode;
  turns: number | null;
  finishedAt: number;
}

export interface MonUsage {
  name: string;
  sprite?: string;
  types?: string[];
  uses: number;
  wins: number;
}

export interface TournamentChampion extends Standing {
  titles: number;
  finals: number;
  played: number;
}

export interface FinishedTournament {
  id: string;
  size: number;
  mode: BattleMode;
  humans: number;
  champion: string;
  finishedAt: number;
}

export interface TournamentStats {
  totals: { tournaments: number; matches: number; aiTitles: number };
  ranking: TournamentChampion[];
  recent: FinishedTournament[];
}

export interface ServerTotals {
  trainers: number;
  accounts: number;
  pokemon: number;
  species: number;
  shinies: number;
  tokens: number;
  battles: number;
  randomBattles: number;
  draws: number;
  avgTurns: number | null;
  aiBattles: number;
  aiWins: number;
  activeNow: number;
  activeToday: number;
}

export interface ServerStats {
  totals: ServerTotals;
  ranking: RankedTrainer[];
  recent: RecentBattle[];
  topMons: MonUsage[];
  tournaments: TournamentStats | null;
  live: { battles: number; startedAt: number; version: string };
}

export type FloorKind = 'trainer' | 'gym' | 'elite' | 'champion';

export interface FloorScore {
  floor: number;
  kind: FloorKind;
  room: string | null;
  rival: string | null;
  base: number;
  team: number;
  multiplier: number;
  points: number;
}

export interface TowerRecord {
  trainerId: string;
  name: string;
  avatar: string | null;
  difficulty: AiLevel;
  length: number | null;
  points: number;
  cleared: number;
  finished: boolean;
  log: FloorScore[];
}

export interface DirectoryTrainer extends Standing {
  contributor: boolean;
  avatar: string | null;
  frame: string | null;
}

export interface PastChallenge {
  id: string;
  status: 'open' | 'active' | 'finished' | 'cancelled' | 'expired' | string;
  mode: BattleMode;
  visibility: 'public' | 'private';
  opponent: string | null;
  partner?: string | null;
  opponentPartner?: string | null;
  won: boolean | null;
}

export interface PastTournament {
  id: string;
  size: number;
  mode: BattleMode;
  status: 'open' | 'running' | 'finished';
  humans: number;
  champion: boolean;
  reached: string | null;
}

export interface ChallengeHistory {
  challenges: PastChallenge[];
  hasMore: boolean;
  tournaments?: PastTournament[];
}

export interface ShopPick {
  key: string;
  name: string | null;
  rarity: string | null;
}

export type BattleResult = 'won' | 'lost' | 'draw';

export interface TrainerProfile {
  id: string;
  name: string;
  contributor: boolean;
  avatar: string | null;
  lastSeen: number | null;
  record: { wins: number; losses: number; games: number; winRate: number | null; rank: number | null; elo: number | null };
  collection: { pokemon: number; species: number; shinies: number; tokens: number };
  vsAi: { wins: number; losses: number };
  tournaments: { titles: number; finals: number; played: number } | null;
  using: { trainer: ShopPick | null; ball: ShopPick | null; window: ShopPick | null; frame: ShopPick | null };
  favorites: MonUsage[];
  recent: { id: string; rival: { id: string | null; name: string }; result: BattleResult; mode: BattleMode; turns: number | null; finishedAt: number }[];
}

export const TRAINER_ID = /^[A-Za-z0-9_-]{4,20}$/;

export const SEARCH_RESULTS = 8;

export const ELO_TIP = 'Todos parten en 1000 Elo. Ganarle a alguien con más Elo da más puntos que ganarle a alguien con menos, y un empate cuenta como media victoria.';

export const RESULT_CHIP: Record<BattleResult, [tone: string, text: string]> = { won: ['good', 'Ganó'], lost: ['bad', 'Perdió'], draw: ['', 'Empate'] };

export const DIFFICULTY_MULTIPLIER: Record<AiLevel, number> = { easy: 0.5, mid: 1, hard: 1.5, veryhard: 2, skynet: 3 };

export const FLOOR_LABEL: Record<FloorKind, string> = { trainer: 'Ruta', gym: 'Gimnasio', elite: 'Alto Mando', champion: 'Campeón' };

export const percent = (share: number | null | undefined): string => (share == null ? '—' : `${Math.round(share * 100)}%`);

export const pointsText = (points: number): string => `${points.toLocaleString('es')} pts`;

export const lengthLabel = (length: number | null): string => (length ? `${length} pisos` : 'Infinita');

export const trainerPath = (id: string): string => `/entrenador/${encodeURIComponent(id)}`;

export const searchable = (text: string): string => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

export function matchTrainers<T extends { name: string }>(trainers: readonly T[], query: string): T[] {
  const wanted = searchable(query);
  return trainers
    .map((trainer) => ({ trainer, at: searchable(trainer.name).indexOf(wanted) }))
    .filter(({ at }) => at >= 0)
    .sort((a, b) => Number(a.at !== 0) - Number(b.at !== 0) || a.trainer.name.localeCompare(b.trainer.name, 'es'))
    .slice(0, SEARCH_RESULTS)
    .map(({ trainer }) => trainer);
}

export const towerLevels = (records: readonly TowerRecord[]): AiLevel[] => AI_ORDER.filter((level) => records.some((record) => record.difficulty === level));

export const firstTowerLevel = (levels: readonly AiLevel[]): AiLevel | undefined => (levels.includes('mid') ? 'mid' : levels[0]);

export const bestClimbs = (records: readonly TowerRecord[], trainerId: string): TowerRecord[] =>
  AI_ORDER.flatMap((level) => {
    const best = records.filter((record) => record.trainerId === trainerId && record.difficulty === level).sort((a, b) => b.points - a.points)[0];
    return best ? [best] : [];
  });

export const climbSummary = (record: Pick<TowerRecord, 'finished' | 'length' | 'cleared'>): string =>
  record.finished ? `completó ${lengthLabel(record.length)}` : plural(record.cleared, 'piso superado', 'pisos superados');
