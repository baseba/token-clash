import { fireEvent, render } from '@solidjs/testing-library';
import { createRouter, useLocation, useNavigate } from '@solidjs/router';
import { vi } from 'vitest';
import type { MoveView, Stats } from '../../api/mon.ts';
import { rememberSession, setMe } from '../../auth/session.ts';
import { answering, KEY, settle, trainer } from '../home/home.setup.tsx';
import { climb } from '../stats/stats.setup.tsx';
import type { Floor, Growth, Offer, Reward, Room, TowerData, TowerMon, TowerMove, TowerRun } from './tower.ts';
import { TowerPage } from './TowerPage.tsx';

const STATS: Stats = { hp: 40, atk: 50, def: 40, satk: 30, sdef: 35, spd: 60 };

export const move = (key: string, name: string, extra: Partial<MoveView> = {}): TowerMove => ({ key, name, desc: `${name}.`, type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 35, ...extra });

export const TACKLE = move('tackle', 'Placaje');
export const EMBER = move('ember', 'Ascuas', { type: 'fire', category: 'special' });
export const GROWL = move('growl', 'Gruñido', { category: 'status', power: 0, desc: 'Baja el ataque del rival.' });
export const SCRATCH = move('scratch', 'Arañazo');
export const FLAMETHROWER = move('flamethrower', 'Lanzallamas', { type: 'fire', category: 'special', power: 90 });

export const towerMon = (uid: string, name: string, extra: Partial<TowerMon> = {}): TowerMon => ({
  uid,
  name,
  speciesName: name,
  speciesId: Number(uid) || 4,
  types: ['fire'],
  level: 8,
  sprite: uid,
  shiny: false,
  gender: 'male',
  stats: STATS,
  speciesBase: STATS,
  evs: {},
  abilityInfo: { key: 'blaze', name: 'Mar Llamas', desc: 'Potencia los ataques de Fuego.' },
  natureInfo: { key: 'hardy', name: 'Fuerte', up: null, down: null },
  moves: [TACKLE, EMBER],
  exp: { now: 50, from: 0, to: 100 },
  known: [TACKLE, EMBER, GROWL, SCRATCH],
  equipped: ['tackle', 'ember'],
  item: null,
  ability: 'blaze',
  abilities: [{ key: 'blaze', name: 'Mar Llamas', desc: 'Potencia los ataques de Fuego.' }],
  abilityOptions: [
    { key: 'blaze', name: 'Mar Llamas', desc: 'Potencia los ataques de Fuego.', hidden: false },
    { key: 'solar-power', name: 'Poder Solar', desc: 'Más ataque especial con sol.', hidden: true },
  ],
  line: [
    { id: 4, name: 'Charmander', sprite: '4', level: null },
    { id: 5, name: 'Charmeleon', sprite: '5', level: 16 },
  ],
  atCap: false,
  locked: { capsule: [], patch: [{ key: 'solar-power', name: 'Poder Solar', desc: 'Más ataque especial con sol.', hidden: true }] },
  stone: null,
  cord: null,
  evolvesInto: null,
  evolutionHeld: false,
  ...extra,
});

export const CHARMANDER = towerMon('4', 'Charmander');
export const SQUIRTLE = towerMon('7', 'Squirtle', { types: ['water'], abilityInfo: { key: 'torrent', name: 'Torrente', desc: 'Potencia los ataques de Agua.' } });
export const BULBASAUR = towerMon('1', 'Bulbasaur', { types: ['grass', 'poison'] });

export const offer = (id: string, mon: TowerMon): Offer => ({ id, guide: { key: 'prof_oak', title: 'Profesor Oak' }, level: 5, mon, line: mon.line });

const FOE = { key: 'youngster', title: 'Joven', name: 'Tomás' };

export const floor = (extra: Partial<Floor> = {}): Floor => ({
  kind: 'trainer',
  room: 'trainer',
  foe: FOE,
  types: ['water'],
  scene: 'path',
  level: 9,
  levels: { min: 8, max: 10 },
  teamSize: 3,
  trained: false,
  lines: { hello: '¡Te reto!', lose: 'Perdí…' },
  ...extra,
});

export const room = (kind: Room['kind'], extra: Partial<Room> = {}): Room => ({ kind, label: kind, icon: 'swords', hint: `Pista ${kind}`, foe: null, level: 9, levels: null, teamSize: 3, trained: false, ...extra });

export const reward = (id: string, kind: string, extra: Partial<Reward> = {}): Reward => ({ id, kind, tier: 'common', fits: ['4', '7'], reasons: {}, ...extra });

export const growth = (mon: TowerMon, extra: Partial<Growth> = {}): Growth => ({
  uid: mon.uid,
  fromLevel: 8,
  toLevel: 10,
  fromSpecies: mon.speciesId,
  toSpecies: mon.speciesId,
  fromName: mon.name,
  toName: mon.name,
  fromSprite: mon.sprite,
  toSprite: mon.sprite,
  gender: mon.gender,
  statsBefore: STATS,
  statsAfter: { ...STATS, atk: STATS.atk + 3 },
  learned: [],
  ...extra,
});

type RunIn<Status extends TowerRun['status']> = Extract<TowerRun, { status: Status }>;

export const towerRun = (extra: Partial<RunIn<'climbing'>> = {}): RunIn<'climbing'> => ({
  id: 'run1',
  difficulty: 'mid',
  length: 10,
  status: 'climbing',
  floor: 3,
  cleared: 2,
  twist: null,
  points: 1200,
  log: [{ floor: 2, kind: 'trainer', room: null, rival: 'Joven Ana', base: 100, team: 40, multiplier: 1, points: 140 }],
  starters: 3,
  cap: 12,
  picks: 0,
  rerolls: 0,
  rooms: [],
  room: 'trainer',
  challengeId: null,
  party: [CHARMANDER, SQUIRTLE],
  offers: [],
  rewards: [],
  natures: [
    { key: 'hardy', name: 'Fuerte', up: null, down: null },
    { key: 'adamant', name: 'Firme', up: 'atk', down: 'satk' },
  ],
  current: floor(),
  trail: [
    { number: 2, kind: 'trainer', known: true, foe: { key: 'lass', title: 'Chica', name: 'Ana' }, scene: 'path' },
    { number: 3, kind: 'trainer', known: true, foe: FOE, scene: 'path' },
    { number: 4, kind: 'trainer', known: false },
    { number: 5, kind: 'gym', known: false },
  ],
  lastResult: null,
  ...extra,
});

export const labRun = (extra: Partial<RunIn<'drafting'>> = {}): RunIn<'drafting'> => ({
  ...towerRun(),
  status: 'drafting',
  floor: 1,
  cleared: 0,
  room: null,
  challengeId: null,
  lastResult: null,
  party: [],
  offers: [offer('o1', CHARMANDER), offer('o2', SQUIRTLE), offer('o3', BULBASAUR), offer('o4', towerMon('25', 'Pikachu', { types: ['electric'] }))],
  ...extra,
});

export const restRun = (extra: Partial<RunIn<'resting'>> = {}): RunIn<'resting'> => ({
  ...towerRun(),
  status: 'resting',
  floor: 4,
  room: null,
  challengeId: null,
  lastResult: { floor: 3, room: 'trainer', rival: { ...FOE, lose: 'Perdí…' }, growth: [] },
  ...extra,
});

export const lostRun = (extra: Partial<RunIn<'lost'>> = {}): RunIn<'lost'> => ({
  ...towerRun(),
  status: 'lost',
  floor: 4,
  cleared: 3,
  points: 2100,
  challengeId: null,
  lastResult: { floor: 4, rival: null, growth: [] },
  ...extra,
});

export const RECORDS = [climb('u1', 'Ash', 'mid', 3900), climb('misty1', 'Misty', 'hard', 5100)];

export const summaryData = (last: TowerRun = lostRun()): TowerData => ({ run: null, last, records: RECORDS });

export const towerServer = ({ data, routes = {} }: { data: TowerData; routes?: Record<string, (body: unknown) => unknown> }) =>
  answering({
    'GET /api/me': () => ({ me: trainer() }),
    'GET /api/tower': () => data,
    ...routes,
  });

export function signInAsh() {
  rememberSession(KEY);
  setMe(trainer());
}

const CANVAS_CONTEXT = new Proxy({}, { get: (_, key) => (key === 'getImageData' ? () => ({ data: new Uint8ClampedArray(4) }) : () => undefined), set: () => true });

export function stubBrowser({ reduced = true, desk = true } = {}) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: (reduced && query === '(prefers-reduced-motion: reduce)') || (desk && query === '(min-width: 900px)') }));
  HTMLCanvasElement.prototype.getContext = (() => CANVAS_CONTEXT) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  Element.prototype.scrollIntoView = vi.fn();
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.open) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}

const linkFollowers: ((event: MouseEvent) => void)[] = [];

export function stopFollowingLinks() {
  for (const follow of linkFollowers.splice(0)) document.removeEventListener('click', follow);
}

export async function mountTower(url = '/torre') {
  window.history.replaceState(null, '', url);
  let navigate!: ReturnType<typeof useNavigate>;
  const Router = createRouter({
    routes: [
      { path: '/torre', component: TowerPage },
      { path: '*path', component: () => <p class="elsewhere">{useLocation().pathname + useLocation().search}</p> },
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
  await settle();
  const main = view.container.querySelector<HTMLElement>('main#app')!;
  return { view, main, elsewhere: () => main.querySelector('.elsewhere')?.textContent ?? null };
}

export const dialogs = () => [...document.querySelectorAll<HTMLDialogElement>('dialog')];
export const openDialog = () => dialogs().at(-1)!;
export const text = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
export const buttonWith = (root: ParentNode, label: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((button) => text(button)?.includes(label))!;

export const click = async (element: Element) => {
  fireEvent.click(element);
  await settle();
};
