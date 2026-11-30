import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { CONTRIBUTOR_TIP } from '../../components/ContributorBadge.tsx';
import { forgetSession, rememberSession, setMe } from '../../state/session.ts';
import { KEY, settle } from '../home/home.setup.tsx';
import { CLIMBS, mountStatsRoutes, PROFILES, statsServer, stopFollowingLinks, ashSignedIn } from './stats.setup.tsx';
import type { TrainerProfile } from './stats.ts';

beforeEach(() => {
  forgetSession();
  localStorage.clear();
});
afterEach(() => {
  stopFollowingLinks();
  cleanup();
  vi.unstubAllGlobals();
});

const text = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? null;

const cardTitled = (main: HTMLElement, title: string) => [...main.querySelectorAll('h2')].find((heading) => heading.textContent?.trim() === title)?.parentElement;

async function mountTrainer(id: string) {
  const mounted = await mountStatsRoutes(`/entrenador/${id}`);
  await settle();
  return { ...mounted, card: (title: string) => cardTitled(mounted.main, title) };
}

test('a public profile shows who the trainer is, their record and their ranking, without the owner controls', async () => {
  const sent = statsServer();
  const { main } = await mountTrainer('ash01');
  expect(document.title).toBe('Ash · Token Clash');
  expect(sent.map((request) => request.path)).toEqual(expect.arrayContaining(['/api/stats/trainers/ash01', '/api/tower/records']));
  const head = main.querySelector(':scope > section.card.shop-head.trainer-head')!;
  expect(head.querySelector('.profile-identity > .avatar.avatar-lg.ring-gold')).not.toBeNull();
  expect(text(head.querySelector('.profile-name-line h1'))).toBe('Ash');
  expect(head.querySelector('.chip.match-you')).toBeNull();
  expect(head.querySelector('.chip.contributor')).toBeNull();
  expect(head.querySelector('a.btn[href="/perfil"]')).toBeNull();
  const meta = [...head.querySelectorAll('.row.profile-meta > *')];
  expect(meta.map(text)).toEqual(['Red', '#2', '1050 Elo', '4V · 1D']);
  expect(meta[0].className).toBe('trainer-title skin-title');
  expect(meta[0].getAttribute('data-tip')).toBe('Red');
  expect(meta[1].getAttribute('data-tip')).toBe('Su puesto en el ranking de batallas entre jugadores');
});

test('the profile of who contributed code to the game shows the contributor badge next to the name', async () => {
  statsServer({ profiles: { ...PROFILES, misty1: { ...PROFILES.misty1, contributor: true } } });
  const { main } = await mountTrainer('misty1');
  const badge = main.querySelector('.trainer-head .profile-name-line .chip.contributor');
  expect(text(badge)).toBe('Contributor');
  expect(badge?.getAttribute('data-tip')).toBe(CONTRIBUTOR_TIP);
});

test('a profile lists the trainer stats, recent battles, shop picks, tower climbs and most used Pokémon', async () => {
  statsServer();
  const { main, card } = await mountTrainer('ash01');
  expect([...card('Sus stats')!.querySelectorAll('.item')].map(text)).toEqual([
    'Batallas entre jugadoresganó 80%5',
    'Peleas contra la IA5 ganadas · 2 perdidas7',
    'Torneos1 título · 2 finales4',
    'Pokémon en su colección90 especies120',
    'Shinies3',
    'Tokenssegún PokeTokenBar9 M',
    'Última vez en Token Clashhace 10 min',
  ]);

  const battles = [...card('Sus batallas')!.querySelectorAll('.item.recent')];
  expect(battles.map((battle) => text(battle.querySelector('.recent-vs')))).toEqual(['Perdió vs Misty', 'Ganó vs Invitado', 'Empate vs Brock']);
  expect(battles.map((battle) => battle.querySelector('.result-chip')?.className)).toEqual(['chip result-chip bad', 'chip result-chip good', 'chip result-chip']);
  expect(battles.map((battle) => battle.querySelector('.recent-vs a.trainer-link')?.getAttribute('href') ?? null)).toEqual(['/entrenador/misty1', null, '/entrenador/brock1']);
  expect(battles.map((battle) => battle.querySelector('a.recent-meta')?.getAttribute('href'))).toEqual(['/b/b001', '/b/b003', '/b/b004']);
  expect(text(battles[0].querySelector('a.recent-meta'))).toBe('· 12 turnos · hace 5 min');

  const slots = [...card('Lo que usa de la tienda')!.querySelectorAll('.using-grid > .using-slot')];
  expect(slots.map((slot) => [text(slot.querySelector(':scope > small.muted')), text(slot.querySelector(':scope > b')), text(slot.querySelector('.rarity-tag'))])).toEqual([
    ['Entrenador', 'Red', null],
    ['Poké Ball', 'Ultra Ball', 'Raro'],
    ['Ventana', 'Ventana normal', 'Gratis'],
    ['Marco de perfil', 'Marco dorado', 'Épico'],
  ]);
  expect(slots[1].querySelector('.rarity-tag')?.className).toBe('rarity-tag rarity-rare');
  expect([...slots[1].querySelectorAll('.shop-ball img')].map((img) => img.getAttribute('src'))).toEqual(['/anims/ui/ub.png?v=test', '/anims/ui/ub_open.png?v=test']);
  expect(slots[2].querySelector('.say-sample')?.className).toBe('say-sample');
  expect(text(slots[2].querySelector('.say-sample small'))).toBe('Ash entra en combate.');
  expect(slots[0].querySelector('.trainer-frame img.trainer-img')?.getAttribute('src')).toBe('/trainers/red.png?v=test');

  expect([...card('La Torre')!.querySelectorAll('.item')].map(text)).toEqual(['Mediacompletó 20 pisos3900 pts', 'Difícil1 piso superado5100 pts']);

  const favorites = main.querySelector(':scope > section:last-child')!;
  expect(text(favorites.querySelector(':scope > .row.between'))).toBe('Sus Pokémon más usadosLos que sacó a pelear contra otros jugadores');
  expect([...favorites.querySelectorAll('.mon.top-mon')].map((mon) => [mon.querySelector('.badge'), text(mon.querySelector('.nm')), text(mon.querySelector('.top-mon-line'))])).toEqual([[null, 'Pikachu', '6 batallas · ganó 67%']]);
  expect(main.querySelector('.foldable, .fold-title')).toBeNull();
});

test('a profile with no tournaments, battles, climbs or favorites says so, and shows its shop picks with their rarity', async () => {
  statsServer({ climbs: [] });
  const { main, card } = await mountTrainer('misty1');
  expect(document.title).toBe('Misty · Token Clash');
  expect([...card('Sus stats')!.querySelectorAll('.item')].map(text)).toEqual(['Batallas entre jugadoresganó 89%9', 'Peleas contra la IA5 ganadas · 2 perdidas7', 'Torneos0', 'Pokémon en su colección90 especies120', 'Shinies3', 'Tokenssegún PokeTokenBar9 M']);
  expect(text(card('Sus batallas')!.querySelector('p.muted'))).toBe('Todavía no pelea contra otros jugadores.');
  expect(card('La Torre')).toBeUndefined();
  expect(text(main.querySelector(':scope > section:last-child > .card p.muted'))).toBe('Aparecen cuando pelee contra otros jugadores.');
  const slots = [...card('Lo que usa de la tienda')!.querySelectorAll('.using-slot')];
  expect(slots.map((slot) => [text(slot.querySelector(':scope > b')), text(slot.querySelector('.rarity-tag'))])).toEqual([
    ['Misty', 'Legendario'],
    ['Poké Ball', 'Gratis'],
    ['Ventana marina', 'Común'],
    ['Sin marco', 'Gratis'],
  ]);
  expect([...slots[1].querySelectorAll('img')].map((img) => img.getAttribute('src'))).toEqual(['/anims/ui/pb.png?v=test', '/anims/ui/pb_open.png?v=test']);
  expect(slots[2].querySelector('.say-sample')?.className).toBe('say-sample win-theme win-ocean');
});

test('your own profile marks you and offers to edit it', async () => {
  setMe(ashSignedIn());
  rememberSession(KEY);
  statsServer();
  const { main } = await mountTrainer('ash01');
  const head = main.querySelector('.trainer-head')!;
  expect(text(head.querySelector('.profile-name-line .chip.match-you'))).toBe('Tú');
  expect(text(head.querySelector('a.btn.sm.ghost[href="/perfil"][data-link]'))).toBe('Editar tu perfil');
});

test('an unknown trainer gets a banner with the reason and a way back to the ranking, keeping the generic title', async () => {
  statsServer();
  const { main } = await mountTrainer('nobody');
  expect(document.title).toBe('Entrenador · Token Clash');
  expect(text(main.querySelector('.card.banner h2'))).toBe('No encontré a ese entrenador');
  expect(text(main.querySelector('.card.banner p.muted'))).toBe('No encontrado');
  const back = main.querySelector('.card.banner a.btn')!;
  expect(back.getAttribute('href')).toBe('/stats');
  expect(back.hasAttribute('data-link')).toBe(true);
  expect(text(back)).toBe('Ver el ranking');
});

test('an id outside the trainer pattern is not a profile route', async () => {
  const sent = statsServer();
  const { elsewhere } = await mountStatsRoutes('/entrenador/ab');
  expect(elsewhere()).toBe('/entrenador/ab');
  expect(sent.map((request) => request.path)).not.toContain('/api/stats/trainers/ab');
});

test('following a rival link reloads the same page for the new trainer, with its loading screen in between', async () => {
  let answerMisty!: () => void;
  const mistyAnswered = new Promise<void>((resolve) => (answerMisty = resolve));
  statsServer({ profiles: { ash01: PROFILES.ash01 } });
  const routes = vi.mocked(fetch).getMockImplementation()!;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (path !== '/api/stats/trainers/misty1') return routes(path, init);
      await mistyAnswered;
      return new Response(JSON.stringify({ trainer: PROFILES.misty1 }));
    }),
  );
  const { main } = await mountTrainer('ash01');
  expect(text(main.querySelector('h1'))).toBe('Ash');
  fireEvent.click(main.querySelector<HTMLAnchorElement>('.recent-vs a.trainer-link[href="/entrenador/misty1"]')!);
  await settle();
  expect(window.location.pathname).toBe('/entrenador/misty1');
  expect(document.title).toBe('Entrenador · Token Clash');
  expect(text(main.querySelector('.loading-screen .loading-text'))).toBe('Buscando al entrenador…');
  expect(main.querySelector('h1')).toBeNull();
  answerMisty();
  await settle();
  await settle();
  expect(text(main.querySelector('h1'))).toBe('Misty');
  expect(document.title).toBe('Misty · Token Clash');
});

test('a late answer for the trainer you left never replaces the one you opened since', async () => {
  const pending = new Map<string, () => void>();
  const answered = (profile: TrainerProfile) => new Promise<void>((resolve) => pending.set(profile.id, resolve));
  const gates = { ash01: answered(PROFILES.ash01), misty1: answered(PROFILES.misty1) };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      const id = /^\/api\/stats\/trainers\/(\w+)$/.exec(path)?.[1] as keyof typeof gates | undefined;
      if (path === '/api/tower/records') return new Response(JSON.stringify({ records: CLIMBS }));
      if (!id) return new Response('{}', { status: 404 });
      await gates[id];
      return new Response(JSON.stringify({ trainer: PROFILES[id] }));
    }),
  );
  const { main, navigate } = await mountStatsRoutes('/entrenador/ash01');
  navigate('/entrenador/misty1');
  await settle();
  pending.get('misty1')!();
  await settle();
  await settle();
  expect(text(main.querySelector('h1'))).toBe('Misty');
  pending.get('ash01')!();
  await settle();
  await settle();
  expect(text(main.querySelector('h1'))).toBe('Misty');
  expect(document.title).toBe('Misty · Token Clash');
});

test('leaving the profile before it answers drops the answer', async () => {
  let answer!: () => void;
  const gate = new Promise<void>((resolve) => (answer = resolve));
  statsServer();
  const routes = vi.mocked(fetch).getMockImplementation()!;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (path === '/api/stats/trainers/ash01') await gate;
      return routes(path, init);
    }),
  );
  const { main, navigate, elsewhere } = await mountStatsRoutes('/entrenador/ash01');
  navigate('/coleccion');
  await settle();
  document.title = 'Colección · Token Clash';
  answer();
  await settle();
  await settle();
  expect(elsewhere()).toBe('/coleccion');
  expect(main.querySelector('h1')).toBeNull();
  expect(document.title).toBe('Colección · Token Clash');
});
