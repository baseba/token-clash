import { render } from '@solidjs/testing-library';
import { createRouter, useLocation, useNavigate } from '@solidjs/router';
import { flush, untrack } from 'solid-js';
import { vi } from 'vitest';
import { RoomBarSlot } from '../../../shell/RoomBarSlot.tsx';
import { me, rememberSession, setMe, type Me } from '../../../auth/session.ts';
import { answering, FakeSocket, KEY, settle, trainer } from '../../home/home.setup.tsx';
import { ROOM_ID } from '../tournament/tournament.ts';
import type { BattleFighter, BattleFrame, BattleSide, BattleState, Challenge, CountdownFrame, LobbyFrame, PrepFighter, PreviewFrame, PrepSide } from './battle.ts';
import { BattlePage } from './BattlePage.tsx';

export const ROOM = 'duel1234';
export const ASH = trainer({ shop: { balance: 0, earned: 0, spent: 0, owned: [], equipped: { ball: null, window: null, frame: null } } });

type ChallengeExtra = Partial<Omit<Challenge, 'status' | 'final'>> & (Partial<Pick<Extract<Challenge, { final: null }>, 'status' | 'final'>> | Pick<Extract<Challenge, { status: 'finished' }>, 'status' | 'final'>);

export const challengeOf = (extra: ChallengeExtra = {}): Challenge => ({
  id: ROOM,
  status: 'active',
  mode: 'team',
  format: 'singles',
  ai: null,
  visibility: 'public',
  tournament: null,
  host: { id: 'u1', name: 'Ash', avatar: 'red', frame: null },
  guest: { id: 'u2', name: 'Misty', avatar: 'misty', frame: null },
  hostTeam: [],
  hostTeamSize: 3,
  final: null,
  staging: null,
  ...extra,
});

const move = (name: string, extra: Partial<BattleFighter['moves'][number]> = {}) => ({ key: name.toLowerCase().replace(/ /g, '-'), name, desc: `${name} pega.`, type: 'normal', category: 'physical' as const, power: 40, accuracy: 100, pp: 35, priority: 0, ...extra });

export const fighter = (name: string, extra: Partial<BattleFighter> = {}): BattleFighter => ({
  uid: name.toLowerCase(),
  name,
  speciesName: name,
  sprite: name.toLowerCase(),
  shiny: false,
  rarity: 'common',
  level: 100,
  types: ['normal'],
  gender: null,
  abilityInfo: null,
  stats: { hp: 200, atk: 100, def: 100, satk: 100, sdef: 100, spd: 100 },
  hp: 200,
  boosts: {},
  status: null,
  volatiles: {},
  moves: [move('Placaje'), move('Ascuas', { type: 'fire', category: 'special' }), move('Danza Espada', { category: 'status', power: 0, type: 'normal' })],
  ...extra,
});

export const sideOf = (name: string, team: BattleFighter[], extra: Partial<BattleSide> = {}): BattleSide => ({ trainerId: name === 'Ash' ? 'u1' : 'u2', name, avatar: name === 'Ash' ? 'red' : 'misty', frame: null, ball: 'pb', team, active: 0, ready: false, ...extra });

export const stateOf = (extra: Partial<BattleState> = {}): BattleState => ({
  status: 'active',
  phase: 'choose',
  turn: 2,
  winner: null,
  field: {},
  sides: [sideOf('Ash', [fighter('Pikachu', { types: ['electric'] }), fighter('Charizard', { types: ['fire', 'flying'] })]), sideOf('Misty', [fighter('Starmie', { types: ['water', 'psychic'] }), fighter('Psyduck', { types: ['water'] })])],
  ...extra,
});

export const frameOf = (extra: Partial<BattleFrame> = {}): BattleFrame & { type: string } => ({
  type: 'presence',
  state: stateOf(),
  you: 0,
  actions: [
    { type: 'move', move: 0 },
    { type: 'move', move: 1 },
    { type: 'move', move: 2 },
    { type: 'switch', to: 1 },
  ],
  deadline: Date.now() + 60_000,
  ...extra,
});

export const lobbyOf = (extra: Partial<LobbyFrame> = {}): LobbyFrame => ({
  type: 'lobby',
  you: 0,
  players: [
    { id: 'u1', name: 'Ash', avatar: 'red', frame: null, ai: null, ready: false, online: true, wins: 3, losses: 1 },
    { id: 'u2', name: 'Misty', avatar: 'misty', frame: null, ai: null, ready: true, online: true, wins: 1, losses: 2 },
  ],
  ...extra,
});

export const countdownOf = (extra: Partial<CountdownFrame> = {}): CountdownFrame => ({
  type: 'countdown',
  ms: 3000,
  you: 0,
  tournament: null,
  waiting: null,
  players: [
    { id: 'u1', name: 'Ash', avatar: 'red', frame: null, ai: null, wins: 3, losses: 1, rosterSize: 120, shinies: 3 },
    { id: 'u2', name: 'Misty', avatar: 'misty', frame: null, ai: null, wins: 1, losses: 2, rosterSize: 40, shinies: 0 },
  ],
  ...extra,
});

export const prepFighter = (name: string, extra: Partial<PrepFighter> = {}): PrepFighter => ({ ...fighter(name), level: 100, ...extra }) as PrepFighter;

export const prepSide = (name: string, party: PrepFighter[], extra: Partial<PrepSide> = {}): PrepSide => ({ trainerId: name === 'Ash' ? 'u1' : 'u2', name, avatar: name === 'Ash' ? 'red' : 'misty', frame: null, party, needed: 3, ready: false, ...extra });

export const ownParty = () => ['Pikachu', 'Charizard', 'Blastoise', 'Venusaur', 'Snorlax', 'Lapras'].map((name) => prepFighter(name));
export const seenParty = () => ['Starmie', 'Psyduck', 'Golduck', 'Staryu', 'Horsea', 'Goldeen'].map((name) => prepFighter(name, { moves: undefined, abilityInfo: null }));

export const previewOf = (extra: Partial<PreviewFrame> = {}, sides: Partial<PrepSide>[] = [{}, {}]): PreviewFrame => ({
  type: 'preview',
  you: 0,
  deadline: Date.now() + 60_000,
  preview: { mode: 'team', revealed: false, sides: [prepSide('Ash', ownParty(), sides[0]), prepSide('Misty', seenParty(), sides[1])] },
  ...extra,
});

export function signIn(user: Me = ASH) {
  rememberSession(KEY);
  setMe(user);
}

const linkFollowers: ((event: MouseEvent) => void)[] = [];

export function stopFollowingLinks() {
  for (const follow of linkFollowers.splice(0)) document.removeEventListener('click', follow);
}

export const settleTimers = async (ms = 0) => {
  flush();
  await vi.advanceTimersByTimeAsync(ms);
  flush();
};

export async function mountBattle(challenge: Challenge | null, routes: Record<string, (body: unknown) => unknown> = {}, url = `/b/${challenge?.id ?? ROOM}`) {
  FakeSocket.opened = [];
  const sent = answering({
    'GET /api/me': () => ({ me: untrack(me) }),
    ...(challenge ? { [`GET /api/challenges/${challenge.id}`]: () => ({ challenge }) } : {}),
    ...routes,
  });
  window.history.replaceState(null, '', url);
  let navigate!: ReturnType<typeof useNavigate>;
  const Router = createRouter({
    routes: [
      { path: '/b/:id', matchFilters: { id: ROOM_ID }, component: BattlePage },
      { path: '*path', component: () => <p class="elsewhere">{useLocation().pathname + useLocation().search}</p> },
    ],
    explicitLinks: true,
    scrollRestoration: false,
  });
  const view = render(() => (
    <Router>
      {(route) => {
        navigate = useNavigate();
        return (
          <>
            <header class="top" />
            <RoomBarSlot />
            <main id="app">{route.children}</main>
          </>
        );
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
  const room = () => FakeSocket.opened.find((socket) => socket.sent.some((message) => (message as { type: string }).type === 'hello')) ?? FakeSocket.opened.at(-1)!;
  return {
    view,
    main,
    sent,
    room,
    bar: () => view.container.querySelector<HTMLElement>('.room-bar'),
    navigate: (path: string) => navigate(path),
    elsewhere: () => main.querySelector('.elsewhere')?.textContent ?? null,
    receive: async (message: unknown) => {
      room().receive(message);
      await settleAny();
    },
  };
}

export { FakeSocket, KEY, settle };
