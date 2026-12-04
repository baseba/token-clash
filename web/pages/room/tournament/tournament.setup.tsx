import { render } from '@solidjs/testing-library';
import { createRouter, useLocation, useNavigate } from '@solidjs/router';
import { flush } from 'solid-js';
import { vi } from 'vitest';
import { answering, FakeSocket, KEY, settle, trainer } from '../../home/home.setup.tsx';
import { rememberSession, setMe, type Me } from '../../../auth/session.ts';
import { ROOM_ID, type Tournament, type TournamentMatch, type TournamentSeat } from './tournament.ts';
import { TournamentPage } from './TournamentPage.tsx';

export const TOUR_ID = 'tour1234';
export const ASH = trainer();

export const seat = (name: string, extra: Partial<TournamentSeat> = {}): TournamentSeat => ({ name, avatar: null, frame: null, ai: null, ready: false, online: true, wins: 0, losses: 0, rosterSize: 6, ...extra });
export const aiSeat = (name: string, extra: Partial<TournamentSeat> = {}): TournamentSeat => seat(name, { ai: 'mid', ready: true, ...extra });
export const match = (a: number | null, b: number | null, extra: Partial<TournamentMatch> = {}): TournamentMatch => ({ a, b, winner: null, coinFlip: false, challengeId: null, ...extra });

type Lobby = Extract<Tournament, { status: 'open' | 'cancelled' }>;
type Running = Extract<Tournament, { status: 'running' | 'abandoned' }>;
type Finished = Extract<Tournament, { status: 'finished' }>;

export const lobby = (extra: Partial<Lobby> = {}): Lobby => ({
  id: TOUR_ID,
  status: 'open',
  mode: 'team',
  size: 4,
  visibility: 'public',
  host: true,
  you: 0,
  seats: [seat('Ash', { avatar: 'red', wins: 3, losses: 1 })],
  rounds: [],
  current: null,
  drawAt: null,
  nextAt: null,
  champion: null,
  played: 0,
  total: 3,
  aiLevels: ['easy', 'mid', 'hard'],
  serverNow: Date.now(),
  ...extra,
});

export const FOUR = [seat('Ash', { avatar: 'red', wins: 3, losses: 1, ready: true }), aiSeat('crubio ai - difícil', { ai: 'hard' }), seat('Misty', { avatar: 'misty', ready: true }), aiSeat('nora ai - fácil', { ai: 'easy' })];

const DRAWN_LONG_AGO_MS = 60_000;

export const running = (extra: Partial<Running> = {}): Running => {
  const tournament = lobby();
  return {
    ...tournament,
    status: 'running',
    seats: FOUR,
    rounds: [
      { name: 'Semifinales', matches: [match(0, 1, { challengeId: 'semi0001' }), match(2, 3, { challengeId: null })] },
      { name: 'Final', matches: [match(null, null)] },
    ],
    current: { round: 0, index: 0, challengeId: 'semi0001' },
    drawAt: tournament.serverNow - DRAWN_LONG_AGO_MS,
    ...extra,
  };
};

export const finished = (extra: Partial<Finished> = {}): Finished => ({ ...running(), status: 'finished', current: null, nextAt: null, champion: 0, ...extra });

export function signIn(user: Me = ASH) {
  rememberSession(KEY);
  setMe(user);
}

export const settleTimers = async (ms = 0) => {
  flush();
  await vi.advanceTimersByTimeAsync(ms);
  flush();
};

const linkFollowers: ((event: MouseEvent) => void)[] = [];

export function stopFollowingLinks() {
  for (const follow of linkFollowers.splice(0)) document.removeEventListener('click', follow);
}

export async function mountTournament(tournament: Tournament | null, routes: Record<string, (body: unknown) => unknown> = {}, url = `/t/${TOUR_ID}`) {
  const sent = answering({
    'GET /api/me': () => ({ me: ASH }),
    ...(tournament ? { [`GET /api/tournaments/${tournament.id}`]: () => ({ tournament }) } : {}),
    ...routes,
  });
  window.history.replaceState(null, '', url);
  let navigate!: ReturnType<typeof useNavigate>;
  const Router = createRouter({
    routes: [
      { path: '/t/:id', matchFilters: { id: ROOM_ID }, component: TournamentPage },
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
    navigate(link.pathname);
  };
  document.addEventListener('click', follow);
  linkFollowers.push(follow);
  const settleAny = () => (vi.isFakeTimers() ? settleTimers() : settle());
  await settleAny();
  await settleAny();
  const main = view.container.querySelector<HTMLElement>('main#app')!;
  const socket = () => FakeSocket.opened.at(-1)!;
  return {
    view,
    main,
    sent,
    socket,
    navigate: (path: string) => navigate(path),
    elsewhere: () => main.querySelector('.elsewhere')?.textContent ?? null,
    frame: async (next: Tournament) => {
      socket().receive({ t: 'tour', tournament: next });
      await settleAny();
    },
  };
}
