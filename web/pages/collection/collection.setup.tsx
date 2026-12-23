import { fireEvent, render } from '@solidjs/testing-library';
import { createRouter, useLocation, useNavigate } from '@solidjs/router';
import type { NatureInfo, StatKey, Stats } from '../../api/mon.ts';
import type { Me, RosterMon } from '../../auth/session.ts';
import { answering, rosterMon, settle, trainer } from '../home/home.setup.tsx';
import { signInAs } from '../profile/profile.setup.tsx';
import { CollectionPage } from './CollectionPage.tsx';
import type { AbilityOption, MonDetail, MoveOption } from './collection.ts';

const NATURE_SHIFTS: Record<string, [StatKey, StatKey] | null> = {
  hardy: null, lonely: ['atk', 'def'], brave: ['atk', 'spd'], adamant: ['atk', 'satk'], naughty: ['atk', 'sdef'],
  bold: ['def', 'atk'], docile: null, relaxed: ['def', 'spd'], impish: ['def', 'satk'], lax: ['def', 'sdef'],
  timid: ['spd', 'atk'], hasty: ['spd', 'def'], serious: null, jolly: ['spd', 'satk'], naive: ['spd', 'sdef'],
  modest: ['satk', 'atk'], mild: ['satk', 'def'], quiet: ['satk', 'spd'], bashful: null, rash: ['satk', 'sdef'],
  calm: ['sdef', 'atk'], gentle: ['sdef', 'def'], sassy: ['sdef', 'spd'], careful: ['sdef', 'satk'], quirky: null,
};
const NATURE_NAMES: Record<string, string> = {
  hardy: 'Fuerte', lonely: 'Huraña', brave: 'Audaz', adamant: 'Firme', naughty: 'Pícara', bold: 'Osada', docile: 'Dócil', relaxed: 'Plácida',
  impish: 'Agitada', lax: 'Floja', timid: 'Miedosa', hasty: 'Activa', serious: 'Seria', jolly: 'Alegre', naive: 'Ingenua', modest: 'Modesta',
  mild: 'Afable', quiet: 'Mansa', bashful: 'Tímida', rash: 'Alocada', calm: 'Serena', gentle: 'Amable', sassy: 'Grosera', careful: 'Cauta', quirky: 'Rara',
};

export const NATURES: NatureInfo[] = Object.entries(NATURE_SHIFTS).map(([key, shift]): NatureInfo => (shift ? { key, name: NATURE_NAMES[key], up: shift[0], down: shift[1] } : { key, name: NATURE_NAMES[key], up: null, down: null }));
export const natureNamed = (key: string): NatureInfo => NATURES.find((nature) => nature.key === key)!;

const stats = (value: number): Stats => ({ hp: value, atk: value, def: value, satk: value, sdef: value, spd: value });

export const move = (key: string, name: string, type: string, extra: Partial<MoveOption> = {}): MoveOption => ({
  key,
  name,
  desc: `${name} golpea.`,
  type,
  category: 'special',
  power: 90,
  accuracy: 100,
  pp: 15,
  origin: 'level',
  level: 1,
  supported: true,
  chosen: false,
  ...extra,
});

export const MOVEPOOL: MoveOption[] = [
  move('flamethrower', 'Lanzallamas', 'fire', { chosen: true, level: 36 }),
  move('air-slash', 'Tajo Aéreo', 'flying', { chosen: true, origin: 'machine', level: null, power: 75 }),
  move('dragon-claw', 'Garra Dragón', 'dragon', { category: 'physical', power: 80, origin: 'tutor', level: null }),
  move('hidden-power', 'Poder Oculto', 'fighting', { power: 60, origin: 'machine', level: null }),
  move('earthquake', 'Terremoto', 'ground', { category: 'physical', power: 100, origin: 'machine', level: null }),
  move('swords-dance', 'Danza Espada', 'normal', { category: 'status', power: 0, accuracy: null, origin: 'machine', level: null }),
  move('splash', 'Salpicadura', 'water', { category: 'status', power: 0, origin: 'egg', level: null, supported: false }),
];

export const ABILITIES: AbilityOption[] = [
  { key: 'blaze', name: 'Mar Llamas', desc: 'Potencia sus ataques de Fuego cuando le quedan pocos PS.', hidden: false },
  { key: 'solar-power', name: 'Poder Solar', desc: 'Más At. Esp. con sol.', hidden: true, inert: 'Sin clima en Token Clash todavía.' },
];

export const monDetail = (mon: RosterMon, extra: Partial<MonDetail> = {}): MonDetail => ({
  ...mon,
  speciesBase: { hp: 78, atk: 84, def: 78, satk: 109, sdef: 85, spd: 100 },
  ivs: stats(31),
  evs: stats(0),
  moves: [],
  ability: 'blaze',
  movepool: MOVEPOOL,
  abilityOptions: ABILITIES,
  currentNature: natureNamed('hardy'),
  savedNature: 'modest',
  natureOptions: NATURES,
  maxMoves: 4,
  ...extra,
});

export const CHARIZARD = rosterMon('6', 'Charizard', { speciesId: 6, shiny: true, types: ['fire', 'flying'] });
export const PIKACHU = rosterMon('25', 'Pikachu', { speciesId: 25, types: ['electric'], gender: 'male' });
export const SHINY_PIKACHU = rosterMon('25s', 'Pikachu', { speciesId: 25, shiny: true, types: ['electric'] });
export const BULBASAUR = rosterMon('1', 'Bulbasaur', { speciesId: 1, types: ['grass', 'poison'], gender: 'female' });
export const SQUIRTLE = rosterMon('7', 'Squirtle', { speciesId: 7, types: ['water'] });

export const collector = (extra: Partial<Me> = {}): Me => trainer({ rosterSize: 5, shinies: 2, team: ['6', '25'], roster: [BULBASAUR, CHARIZARD, SQUIRTLE, PIKACHU, SHINY_PIKACHU], ...extra });

export interface CollectionServer {
  me: Me;
  details?: Record<string, MonDetail>;
  routes?: Record<string, (body: unknown) => unknown>;
}

export function collectionServer({ me, details = {}, routes = {} }: CollectionServer) {
  let current = me;
  const detailOf = (uid: string) => details[uid] ?? monDetail(current.roster.find((mon) => mon.uid === uid)!);
  const monRoutes = Object.fromEntries(
    current.roster.flatMap((mon) => [
      [`GET /api/me/mons/${mon.uid}`, () => ({ mon: detailOf(mon.uid) })],
      [`PUT /api/me/mons/${mon.uid}`, () => ({ mon: detailOf(mon.uid) })],
    ]),
  );
  return answering({
    'GET /api/me': () => ({ me: current }),
    'PUT /api/me': (body) => {
      const change = body as { team?: string[]; preferred?: string; allShiny?: boolean; nickname?: { id: string; name: string } };
      if (change.team) current = { ...current, team: change.team };
      if (change.preferred) current = { ...current, preferred: [change.preferred] };
      if (change.allShiny !== undefined) current = { ...current, team: [], preferred: current.roster.filter((mon) => mon.shiny === change.allShiny).map((mon) => mon.uid) };
      if (change.nickname) current = { ...current, roster: current.roster.map((mon) => (mon.uid === change.nickname!.id ? { ...mon, name: change.nickname!.name || mon.speciesName, nickname: change.nickname!.name || null } : mon)) };
      return { me: current };
    },
    ...monRoutes,
    ...routes,
  });
}

export async function mountCollection(url: string) {
  window.history.replaceState(null, '', url);
  let navigate!: ReturnType<typeof useNavigate>;
  const Router = createRouter({
    routes: [
      { path: '/coleccion', component: CollectionPage },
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
  await settle();
  await settle();
  const main = view.container.querySelector<HTMLElement>('main#app')!;
  return { view, main, navigate: (path: string, options?: { replace?: boolean; scroll?: boolean }) => navigate(path, options), elsewhere: () => main.querySelector('.elsewhere')?.textContent ?? null };
}

export const currentURL = () => window.location.pathname + window.location.search + window.location.hash;

export const button = (root: ParentNode, text: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((candidate) => candidate.textContent?.trim() === text)!;

export async function click(target: Element) {
  fireEvent.click(target);
  await settle();
  await settle();
}

export async function makeDirty(main: HTMLElement) {
  const row = [...main.querySelectorAll<HTMLTableRowElement>('.move-table tbody tr')].find((candidate) => candidate.querySelector('.mv-cell b')?.textContent === 'Garra Dragón');
  if (!row) throw new Error('El editor no muestra Garra Dragón');
  await click(row);
  if (!main.querySelector('.save-bar.dirty')) throw new Error('El editor no quedó con cambios sin guardar');
}

export { settle, signInAs };
