import { render } from '@solidjs/testing-library';
import { createRouter, useLocation, useNavigate } from '@solidjs/router';
import { answering, settle, trainer } from '../home/home.setup.tsx';
import { StatsPage } from './StatsPage.tsx';
import { TrainerPage } from './TrainerPage.tsx';
import { TRAINER_ID, type ChallengeHistory, type DirectoryTrainer, type RankedTrainer, type ServerStats, type TowerRecord, type TrainerProfile } from './stats.ts';

const NOW = Date.now();

export const ashSignedIn = () => trainer({ id: 'ash01' });
const MINUTE = 60_000;

export const ranked = (id: string, name: string, elo: number, extra: Partial<RankedTrainer> = {}): RankedTrainer => ({
  id,
  name,
  contributor: false,
  elo,
  wins: 4,
  losses: 1,
  games: 5,
  winRate: 0.8,
  rosterSize: 120,
  shinies: 3,
  totalTokens: 9_000_000,
  ...extra,
});

export const STATS: ServerStats = {
  totals: {
    trainers: 5,
    accounts: 6,
    pokemon: 1500,
    species: 300,
    shinies: 12,
    tokens: 48_000_000,
    battles: 40,
    randomBattles: 10,
    draws: 2,
    avgTurns: 18.5,
    aiBattles: 8,
    aiWins: 6,
    activeNow: 2,
    activeToday: 4,
  },
  ranking: [ranked('misty1', 'Misty', 1100), ranked('ash01', 'Ash', 1050), ranked('brock1', 'Brock', 1010), ranked('gary01', 'Gary', 990, { wins: 1, losses: 3, games: 4, winRate: 0.25 })],
  recent: [
    { id: 'b001', host: 'Ash', guest: 'Misty', winner: 'guest', mode: 'team', turns: 12, finishedAt: NOW - 5 * MINUTE },
    { id: 'b002', host: 'Brock', guest: 'Gary', winner: null, mode: 'random', turns: null, finishedAt: NOW - 90 * MINUTE },
  ],
  topMons: [
    { name: 'Pikachu', sprite: '25', types: ['electric'], uses: 10, wins: 7 },
    { name: 'Charizard', sprite: '6', types: ['fire', 'flying'], uses: 4, wins: 1 },
  ],
  tournaments: {
    totals: { tournaments: 3, matches: 9, aiTitles: 1 },
    ranking: [{ id: 'misty1', name: 'Misty', titles: 2, finals: 3, played: 3, wins: 7, losses: 1 }],
    recent: [{ id: 't001', size: 4, mode: 'team', humans: 3, champion: 'Misty', finishedAt: NOW - 3 * 60 * MINUTE }],
  },
  live: { battles: 1, startedAt: NOW - 2 * 60 * MINUTE, version: 'abc123' },
};

export const EMPTY_STATS: ServerStats = {
  ...STATS,
  ranking: [],
  recent: [],
  topMons: [],
  tournaments: { totals: { tournaments: 0, matches: 0, aiTitles: 0 }, ranking: [], recent: [] },
};

export const climb = (trainerId: string, name: string, difficulty: TowerRecord['difficulty'], points: number, extra: Partial<TowerRecord> = {}): TowerRecord => ({
  trainerId,
  name,
  avatar: 'red',
  difficulty,
  length: 20,
  points,
  cleared: 7,
  finished: false,
  log: [
    { floor: 1, kind: 'trainer', room: null, rival: 'Youngster Joey', base: 100, team: 40, multiplier: 1, points: 140 },
    { floor: 2, kind: 'gym', room: null, rival: null, base: 300, team: 80, multiplier: 1.5, points: 570 },
  ],
  ...extra,
});

export const CLIMBS: TowerRecord[] = [
  climb('misty1', 'Misty', 'mid', 4200),
  climb('ash01', 'Ash', 'mid', 3900, { finished: true }),
  climb('ash01', 'Ash', 'hard', 5100, { cleared: 1 }),
  climb('ash01', 'Ash', 'hard', 2000),
];

export const DIRECTORY: DirectoryTrainer[] = [
  { id: 'ash01', name: 'Ash', contributor: false, avatar: 'red', frame: null, wins: 3, losses: 1 },
  { id: 'angela', name: 'Ángela', contributor: false, avatar: 'lass', frame: 'gold', wins: 0, losses: 2 },
  { id: 'brock1', name: 'Brock', contributor: false, avatar: 'brock', frame: null, wins: 6, losses: 2 },
  { id: 'misty1', name: 'Misty', contributor: false, avatar: 'misty', frame: null, wins: 8, losses: 1 },
  { id: 'brandon', name: 'Brandon', contributor: true, avatar: 'red', frame: null, wins: 1, losses: 1 },
];

export const profile = (id: string, name: string, extra: Partial<TrainerProfile> = {}): TrainerProfile => ({
  id,
  name,
  contributor: false,
  avatar: 'red',
  lastSeen: NOW - 10 * MINUTE,
  record: { wins: 4, losses: 1, games: 5, winRate: 0.8, rank: 2, elo: 1050 },
  collection: { pokemon: 120, species: 90, shinies: 3, tokens: 9_000_000 },
  vsAi: { wins: 5, losses: 2 },
  tournaments: { titles: 1, finals: 2, played: 4 },
  using: { trainer: null, ball: { key: 'ub', name: 'Ultra Ball', rarity: 'rare' }, window: null, frame: { key: 'gold', name: 'Marco dorado', rarity: 'epic' } },
  favorites: [{ name: 'Pikachu', sprite: '25', types: ['electric'], uses: 6, wins: 4 }],
  recent: [
    { id: 'b001', rival: { id: 'misty1', name: 'Misty' }, result: 'lost', mode: 'team', turns: 12, finishedAt: NOW - 5 * MINUTE },
    { id: 'b003', rival: { id: null, name: 'Invitado' }, result: 'won', mode: 'random', turns: null, finishedAt: NOW - 30 * MINUTE },
    { id: 'b004', rival: { id: 'brock1', name: 'Brock' }, result: 'draw', mode: 'team', turns: 50, finishedAt: NOW - 60 * MINUTE },
  ],
  ...extra,
});

export const PROFILES: Record<string, TrainerProfile> = {
  ash01: profile('ash01', 'Ash'),
  misty1: profile('misty1', 'Misty', {
    avatar: 'misty',
    record: { wins: 8, losses: 1, games: 9, winRate: 0.89, rank: 1, elo: 1100 },
    tournaments: null,
    using: { trainer: { key: 'misty', name: 'Misty', rarity: 'legendary' }, ball: null, window: { key: 'ocean', name: 'Ventana marina', rarity: 'common' }, frame: null },
    favorites: [],
    recent: [],
    lastSeen: null,
  }),
};

export const HISTORY: ChallengeHistory = {
  challenges: [
    { id: 'b010', status: 'active', mode: 'team', visibility: 'private', opponent: 'Misty', won: null },
    { id: 'b011', status: 'open', mode: 'random', visibility: 'public', opponent: null, won: null },
    { id: 'b012', status: 'finished', mode: 'team', visibility: 'private', opponent: 'Brock', won: true },
    { id: 'b013', status: 'finished', mode: 'team', visibility: 'private', opponent: 'Gary', partner: 'Brock', opponentPartner: 'Erika', won: false },
    { id: 'b014', status: 'expired', mode: 'team', visibility: 'private', opponent: null, won: null },
    { id: 'b015', status: 'aborted', mode: 'team', visibility: 'private', opponent: 'Misty', won: null },
  ],
  hasMore: true,
  tournaments: [
    { id: 't010', size: 8, mode: 'team', status: 'running', humans: 5, champion: false, reached: null },
    { id: 't011', size: 4, mode: 'random', status: 'finished', humans: 2, champion: true, reached: 'Final' },
    { id: 't012', size: 4, mode: 'team', status: 'finished', humans: 3, champion: false, reached: 'Final' },
    { id: 't013', size: 4, mode: 'team', status: 'open', humans: 1, champion: false, reached: null },
  ],
};

export const HISTORY_PAGE_TWO: ChallengeHistory = {
  challenges: [{ id: 'b016', status: 'cancelled', mode: 'team', visibility: 'private', opponent: null, won: null }],
  hasMore: false,
  tournaments: [],
};

export interface StatsServerOptions {
  stats?: ServerStats;
  climbs?: TowerRecord[];
  profiles?: Record<string, TrainerProfile>;
  me?: unknown;
}

export const statsServer = ({ stats = STATS, climbs = CLIMBS, profiles = PROFILES, me }: StatsServerOptions = {}) =>
  answering({
    ...(me ? { 'GET /api/me': () => ({ me }) } : {}),
    'GET /api/stats': () => stats,
    'GET /api/tower/records': () => ({ records: climbs }),
    'GET /api/stats/trainers': () => ({ trainers: DIRECTORY }),
    'GET /api/me/challenges?offset=0&limit=6': () => HISTORY,
    'GET /api/me/challenges?offset=6&limit=6': () => HISTORY_PAGE_TWO,
    ...Object.fromEntries(Object.entries(profiles).map(([id, trainer]) => [`GET /api/stats/trainers/${id}`, () => ({ trainer })])),
  });

const linkFollowers: ((event: MouseEvent) => void)[] = [];

export function stopFollowingLinks() {
  for (const follow of linkFollowers.splice(0)) document.removeEventListener('click', follow);
}

export async function mountStatsRoutes(url: string) {
  window.history.replaceState(null, '', url);
  let navigate!: ReturnType<typeof useNavigate>;
  const Router = createRouter({
    routes: [
      { path: '/stats', component: StatsPage },
      { path: '/entrenador/:id', matchFilters: { id: TRAINER_ID }, component: TrainerPage },
      { path: '*path', component: () => <p class="elsewhere">{useLocation().pathname}</p> },
    ],
    explicitLinks: true,
    scrollRestoration: false,
  });
  const view = render(() => (
    <Router>
      {(route) => {
        navigate = useNavigate();
        return <main id="app">{route.children}</main>;
      }}
    </Router>
  ));
  const follow = (event: MouseEvent) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[data-link]');
    if (!link) return;
    event.preventDefault();
    navigate(link.pathname + link.search);
  };
  document.addEventListener('click', follow);
  linkFollowers.push(follow);
  await settle();
  const main = view.container.querySelector<HTMLElement>('main#app')!;
  return { view, main, navigate: (path: string) => navigate(path), elsewhere: () => main.querySelector('.elsewhere')?.textContent ?? null };
}
