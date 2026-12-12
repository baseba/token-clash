import { render } from '@solidjs/testing-library';
import { createRouter, useLocation, useNavigate } from '@solidjs/router';
import { vi } from 'vitest';
import type { Goal, ShopRarity, TrainerProgress } from '../home/achievements.ts';
import { rememberSession, setMe, type Me } from '../../auth/session.ts';
import { shop as shopModule } from '../../served.ts';
import { answering, KEY, settle, trainer } from '../home/home.setup.tsx';
import { RecyclingPage } from '../recycling/RecyclingPage.tsx';
import { ProfilePage } from './ProfilePage.tsx';
import type { Shop, SoldItem } from './shop.ts';

const MINUTE = 60_000;

export const item = (kind: SoldItem['kind'], key: string, name: string, rarity: SoldItem['rarity'], price: number, extra: Partial<SoldItem> = {}): SoldItem => ({
  id: `${kind}:${key}`,
  kind,
  key,
  name,
  rarity,
  price,
  desc: `${name} para tus peleas.`,
  owned: false,
  ...extra,
});

const soldTrainer = (key: string, requiresName: string, available: boolean): SoldItem => ({ ...shopModule.shopItemOf('trainer', key)!, owned: false, requiresName, available });

export const SHOP: Shop = {
  balance: 500_000_000,
  earned: 600_000_000,
  spent: 100_000_000,
  recycled: 50_000_000,
  total: 550_000_000,
  updatedAt: Date.now() - 5 * MINUTE,
  owned: ['ball:gb', 'frame:bronze'],
  equipped: { ball: 'gb', window: null, frame: null },
  avatar: 'youngster_m',
  items: [
    item('ball', 'gb', 'Super Ball', 'common', 100_000_000, { owned: true }),
    item('ball', 'ub', 'Ultra Ball', 'rare', 300_000_000),
    item('ball', 'mb', 'Master Ball', 'legendary', 2_000_000_000),
    item('window', '5', 'Ventana Grafito', 'common', 100_000_000),
    item('frame', 'bronze', 'Marco de bronce', 'common', 100_000_000, { owned: true }),
    item('frame', 'gold', 'Marco de oro', 'epic', 800_000_000),
    soldTrainer('youngster_m__forest', 'Principiante', true),
    soldTrainer('youngster_f__forest', 'Principiante', true),
    soldTrainer('bugsy__bronze', 'Bugsy', false),
  ],
};

const goal = (text: string, have: number, need: number, hint?: string) => ({ text, have, need, ...(hint ? { hint } : {}) });

const trainerProgress = (key: string, group: string, rarity: ShopRarity, title: string, ways: Goal[][], unlocked = false): TrainerProgress => ({ key, group, rarity, title, unlocked, goals: ways[0], ways });

const YOUNGSTER = [goal('Especies en tu colección', 1, 1)];
const HAS_YOUNGSTER = goal('Desbloquear a Principiante', 1, 1);
const GHOSTS = goal('Pokémon tipo Fantasma en tu colección', 2, 5);
const BUYS_FOREST = goal('Comprarlo en tu perfil por 60 M de tokens', 0, 1);
const HAS_BUGSY = goal('Desbloquear a Bugsy', 0, 1);

export const PROGRESS: TrainerProgress[] = [
  trainerProgress('youngster_m', 'class', 'common', 'Principiante', [YOUNGSTER], true),
  trainerProgress('youngster_f', 'class', 'common', 'Principiante', [YOUNGSTER], true),
  trainerProgress('youngster_m__forest', 'shop', 'common', 'Tienda · Raro', [[HAS_YOUNGSTER, BUYS_FOREST]]),
  trainerProgress('youngster_f__forest', 'shop', 'common', 'Tienda · Raro', [[HAS_YOUNGSTER, BUYS_FOREST]]),
  trainerProgress('youngster_m__violet', 'variant', 'common', 'Variante Violeta', [[HAS_YOUNGSTER, GHOSTS]]),
  trainerProgress('youngster_f__violet', 'variant', 'common', 'Variante Violeta', [[HAS_YOUNGSTER, GHOSTS]]),
  trainerProgress('bugsy', 'gym', 'rare', 'Líder de gimnasio · Bicho', [
    [goal('Pokémon tipo Bicho en tu colección', 1, 3)],
    [goal('Tener a Scizor o Kleavor en tu colección', 0, 1, 'Cuenta cualquiera: Scizor, Kleavor'), goal('Pokémon tipo Bicho en tu colección', 1, 2)],
  ]),
  trainerProgress('bugsy__lime', 'variant', 'rare', 'Variante Lima', [[HAS_BUGSY, goal('Pokémon tipo Planta en tu colección', 0, 8)]]),
  trainerProgress('bugsy__bronze', 'shop', 'rare', 'Tienda · Épico', [[HAS_BUGSY, goal('Comprarlo en tu perfil por 150 M de tokens', 0, 1)]]),
];

export const ashWithShop = (extra: Partial<Me> = {}): Me =>
  trainer({
    avatar: 'youngster_m',
    shop: { balance: SHOP.balance, earned: SHOP.earned, spent: SHOP.spent, owned: SHOP.owned, equipped: SHOP.equipped },
    ...extra,
  });

export function signInAs(user: Me) {
  rememberSession(KEY);
  setMe(user);
}

export interface ProfileServerOptions {
  me?: Me;
  shop?: Shop;
  progress?: TrainerProgress[];
  routes?: Record<string, (body: unknown) => unknown>;
}

export const profileRoutes = ({ me = ashWithShop(), shop = SHOP, progress = PROGRESS }: ProfileServerOptions = {}): Record<string, (body: unknown) => unknown> => ({
  'GET /api/me': () => ({ me }),
  'GET /api/shop': () => ({ shop }),
  'GET /api/me/achievements': () => ({ sprites: progress }),
});

export const profileServer = (options: ProfileServerOptions = {}) => answering({ ...profileRoutes(options), ...options.routes });

export function fakeDialogs() {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.open) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}

export class FakeResizeObserver {
  static made: FakeResizeObserver[] = [];
  disconnected = false;

  constructor(readonly callback: () => void) {
    FakeResizeObserver.made.push(this);
  }

  observe() {}

  disconnect() {
    this.disconnected = true;
  }
}

const linkFollowers: ((event: MouseEvent) => void)[] = [];

export function stopFollowingLinks() {
  for (const follow of linkFollowers.splice(0)) document.removeEventListener('click', follow);
}

export async function mountPages(url: string) {
  window.history.replaceState(null, '', url);
  let navigate!: ReturnType<typeof useNavigate>;
  const Router = createRouter({
    routes: [
      { path: '/perfil', component: ProfilePage },
      { path: '/reciclaje', component: RecyclingPage },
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
    navigate(link.pathname + link.search + link.hash);
  };
  document.addEventListener('click', follow);
  linkFollowers.push(follow);
  await settle();
  await settle();
  const main = view.container.querySelector<HTMLElement>('main#app')!;
  return { view, main, navigate: (path: string) => navigate(path), elsewhere: () => main.querySelector('.elsewhere')?.textContent ?? null };
}

export const stubMotion = (reduced: boolean) => vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduced && query === '(prefers-reduced-motion: reduce)' }));
