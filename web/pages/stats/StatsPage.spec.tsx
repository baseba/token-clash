import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { CONTRIBUTOR_TIP } from '../../trainer/ContributorBadge.tsx';
import { forgetSession, rememberSession, setMe } from '../../auth/session.ts';
import { answering, KEY, settle } from '../home/home.setup.tsx';
import { EMPTY_STATS, mountStatsRoutes, ranked, STATS, statsServer, stopFollowingLinks, ashSignedIn } from './stats.setup.tsx';

class FakeObserver {
  static made: FakeObserver[] = [];
  readonly watched: Element[] = [];
  disconnected = false;

  constructor(
    readonly callback: (entries: { isIntersecting: boolean }[]) => void,
    readonly options: IntersectionObserverInit,
  ) {
    FakeObserver.made.push(this);
  }

  observe(target: Element) {
    this.watched.push(target);
  }

  disconnect() {
    this.disconnected = true;
  }

  reach() {
    this.callback([{ isIntersecting: true }]);
  }
}

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.open) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});

beforeEach(() => {
  forgetSession();
  localStorage.clear();
  FakeObserver.made = [];
  vi.stubGlobal('IntersectionObserver', FakeObserver);
});
afterEach(() => {
  stopFollowingLinks();
  cleanup();
  vi.unstubAllGlobals();
});

const signedIn = () => {
  setMe(ashSignedIn());
  rememberSession(KEY);
};

const text = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? null;

async function mountStats() {
  const mounted = await mountStatsRoutes('/stats');
  await settle();
  const { main } = mounted;
  const box = (title: string) => [...main.querySelectorAll('h2')].find((heading) => heading.textContent?.trim() === title)?.closest<HTMLElement>('.foldable')!;
  const heading = (title: string) => [...main.querySelectorAll<HTMLElement>('h2')].find((candidate) => candidate.textContent?.trim() === title)!;
  return { ...mounted, box, heading, folded: (title: string) => box(title).classList.contains('is-folded') };
}

test('signed out, the stats page shows the server head, the search, the ranking with its podium, and no battles of your own', async () => {
  const sent = statsServer();
  const { main, box } = await mountStats();
  expect(document.title).toBe('Stats · Token Clash');
  expect(text(main.querySelector(':scope > section h1'))).toBe('Stats');
  expect([...main.querySelectorAll(':scope > section:first-child .chip')].map(text)).toEqual(['1 batalla en vivo', '5 entrenadores', '1,5 mil Pokémon', '12 shiny', '48 M tokens']);
  expect(main.querySelector(':scope > section:first-child .chip:nth-child(2)')?.getAttribute('data-tip')).toBe('6 cuentas: quien importó el mismo save en varias cuenta una sola vez');
  expect(main.querySelector('#trainer-search')).not.toBeNull();
  expect(box('Tus batallas')).toBeUndefined();
  expect(sent.map((request) => request.path)).not.toContain('/api/me/challenges?offset=0&limit=6');

  const podium = [...box('Ranking').querySelectorAll('.podium-card')];
  expect(podium.map((card) => card.className)).toEqual(['podium-card place-1', 'podium-card place-2', 'podium-card place-3']);
  expect(podium.map((card) => card.querySelector('.podium-medal')?.getAttribute('aria-label'))).toEqual(['Puesto 1', 'Puesto 2', 'Puesto 3']);
  expect(text(podium[0].querySelector('.podium-name'))).toBe('Misty');
  expect(podium[0].querySelector('.podium-name a.trainer-link')?.getAttribute('href')).toBe('/entrenador/misty1');
  expect(text(podium[0].querySelector('.chip'))).toBe('1100 Elo');
  expect(text(podium[0].querySelector('.record'))).toBe('4V 1D');
  expect(podium[0].querySelector('.rate')?.getAttribute('data-tip')).toBe('4 de 5 batallas ganadas');
  expect(text(podium[0].querySelector('.rate-num'))).toBe('80%');
  expect(text(podium[0].querySelector('small.muted'))).toBe('120 Pokémon · 3 shiny · 9 M tokens');
  expect([...box('Ranking').querySelectorAll('.rank-list .item')].map((row) => text(row.querySelector('.rank')) + ' ' + text(row.querySelector('.rank-who strong')))).toEqual(['#4 Gary']);
  expect(text(box('Ranking').querySelector('.fold-head .muted.small'))).toBe('Por Elo · solo batallas entre jugadores');
});

test('the ranking marks who contributed code to the game, on the podium and in the list', async () => {
  const ranking = [ranked('misty1', 'Misty', 1100, { contributor: true }), ranked('ash01', 'Ash', 1050), ranked('brock1', 'Brock', 1010), ranked('gary01', 'Gary', 990, { contributor: true }), ranked('erika1', 'Erika', 980)];
  statsServer({ stats: { ...STATS, ranking } });
  const { box } = await mountStats();
  const podium = [...box('Ranking').querySelectorAll('.podium-card')];
  expect(podium.map((card) => text(card.querySelector('.chip.contributor')))).toEqual(['Contributor', null, null]);
  expect(podium[0].querySelector('.chip.contributor')?.getAttribute('data-tip')).toBe(CONTRIBUTOR_TIP);
  const rows = [...box('Ranking').querySelectorAll('.rank-list .item')];
  expect(rows.map((row) => text(row.querySelector('.rank-who strong .chip.contributor')))).toEqual(['Contributor', null]);
});

test('the stats page lists recent battles, the numbers, the tournaments, the tower and the most used Pokémon', async () => {
  statsServer();
  const { main, box } = await mountStats();
  const recent = [...box('Batallas recientes').querySelectorAll('a.item.recent')];
  expect(recent.map((row) => row.getAttribute('href'))).toEqual(['/b/b001', '/b/b002']);
  expect(text(recent[0].querySelector('.recent-vs'))).toBe('Ash vs Misty');
  expect(recent[0].querySelector('.winner')?.textContent?.trim()).toBe('Misty');
  expect(text(recent[1].querySelector('.recent-vs'))).toBe('Brock vs Gary · empate');
  expect(text(recent[0].querySelector('.recent-meta'))).toBe('· 12 turnos · hace 5 min');
  expect(text(recent[1].querySelector('.recent-meta'))).toBe('· hace 2 h');

  expect([...box('En números').querySelectorAll('.item')].map(text)).toEqual([
    'Batallas entre jugadores40',
    'De ellas, aleatorias10',
    'De ellas, empates2',
    'Turnos por batalla (promedio)18.5',
    'Peleas contra la IAlos jugadores ganaron 75%8',
    'Especies distintas en el servidor300',
    'Jugadores activosen los últimos 15 min2',
    'Jugadores activos hoyen las últimas 24 h4',
  ]);

  const tournaments = box('Torneos');
  expect([...tournaments.querySelectorAll('.tour-totals .chip')].map(text)).toEqual(['3 torneos', '9 peleas de torneo', '1 título de la IA']);
  expect(text(tournaments.querySelector('.tour-stats .rank-list .item'))).toBe('#1Misty3 torneos · 3 finales 27V 1D');
  expect(tournaments.querySelector('.tour-stats a.item.recent')?.getAttribute('href')).toBe('/t/t001');
  expect(text(tournaments.querySelector('.tour-stats a.item.recent'))).toBe('Misty · Torneo de 4 · 3 jugadores · hace 3 h');

  const mons = box('Pokémon más usados');
  expect(mons.tagName).toBe('SECTION');
  expect([...mons.querySelectorAll('.mon.top-mon')].map((mon) => `${text(mon.querySelector('.badge'))} ${text(mon.querySelector('.nm'))} ${text(mon.querySelector('.top-mon-line'))}`)).toEqual([
    '#1 Pikachu 10 batallas · ganó 70%',
    '#2 Charizard 4 batallas · ganó 25%',
  ]);
  expect(mons.querySelector('.top-mon-line')?.getAttribute('data-tip')).toBe('Peleó en 10 batallas y su equipo ganó 7 veces');
  expect(text(main.querySelector(':scope > section:last-child p.center'))).toBe('Versión abc123 · servidor encendido hace 2 h');
});

test('the ranking opens by default and the rest of the sections start folded, as buttons that say so', async () => {
  statsServer();
  const { box, heading, folded } = await mountStats();
  expect(folded('Ranking')).toBe(false);
  expect(heading('Ranking').getAttribute('aria-expanded')).toBe('true');
  for (const title of ['Batallas recientes', 'En números', 'Torneos', 'La Torre', 'Pokémon más usados']) {
    expect(folded(title)).toBe(true);
    expect(heading(title).getAttribute('aria-expanded')).toBe('false');
    expect(heading(title).getAttribute('role')).toBe('button');
    expect(heading(title).tabIndex).toBe(0);
  }
  expect(heading('Batallas recientes').className).toBe('fold-head fold-title');
  expect(box('La Torre').querySelector(':scope > .row.between.fold-head > h2.fold-title')).not.toBeNull();
});

test('a section folds and unfolds with a click or the keyboard, and the page remembers it next time', async () => {
  statsServer();
  const first = await mountStats();
  fireEvent.click(first.heading('Ranking'));
  fireEvent.keyDown(first.heading('En números'), { key: 'Enter' });
  fireEvent.keyDown(first.heading('Torneos'), { key: ' ' });
  fireEvent.keyDown(first.heading('Torneos'), { key: 'a' });
  await settle();
  expect(first.folded('Ranking')).toBe(true);
  expect(first.folded('En números')).toBe(false);
  expect(first.folded('Torneos')).toBe(false);
  expect(JSON.parse(localStorage.getItem('tc_stats_folds')!)).toEqual({ Ranking: false, 'En números': true, Torneos: true });
  cleanup();

  statsServer();
  const again = await mountStats();
  expect(again.folded('Ranking')).toBe(true);
  expect(again.folded('En números')).toBe(false);
  expect(again.folded('Batallas recientes')).toBe(true);
});

test('signed in, your battles and tournaments open on top, your rows are marked, and more battles load as the list scrolls', async () => {
  signedIn();
  const sent = statsServer();
  const { box, folded } = await mountStats();
  expect(folded('Tus batallas')).toBe(false);
  const mine = box('Tus batallas');
  const rows = () => [...mine.querySelectorAll('.history-list > a.item')];
  expect(rows().map((row) => row.getAttribute('href'))).toEqual(['/b/b010', '/b/b011', '/b/b012', '/b/b013', '/b/b014', '/b/b015']);
  expect(rows().map(text)).toEqual([
    'vs Misty · En curso',
    'Sala pública · esperando rival · Abierta',
    'vs Brock · Ganaste',
    'Con Brock vs Gary y Erika · Perdiste',
    'Sala privada · esperando rival · Vencida',
    'vs Misty · Cortado',
  ]);
  expect(rows().map((row) => row.lastElementChild?.className)).toEqual(['pulse', 'muted', 'w', 'l', 'muted', 'muted']);
  expect(mine.querySelector('.history-list .glyph, .history-list svg')).not.toBeNull();

  const tours = mine.querySelector<HTMLElement>('.my-tours')!;
  expect(tours.hidden).toBe(false);
  expect(text(tours.querySelector('h3'))).toBe('Tus torneos');
  expect([...tours.querySelectorAll('a.item')].map((row) => `${row.getAttribute('href')} ${text(row)}`)).toEqual([
    '/t/t010 Torneo de 8 · · 5 jugadoresEn juego',
    '/t/t011 Torneo de 4 · · 2 jugadores Campeón',
    '/t/t012 Torneo de 4 · · 3 jugadoresLlegaste a la Final',
    '/t/t013 Torneo de 4 · · 1 jugadorEsperando jugadores',
  ]);

  expect(box('Ranking').querySelector('.podium-card.place-2')?.classList.contains('is-me')).toBe(true);
  expect(text(box('Ranking').querySelector('.podium-card.place-2 .podium-name'))).toBe('Ash (tú)');
  expect(box('La Torre').querySelectorAll('.tw-rank-item.is-me')).toHaveLength(1);

  const [observer] = FakeObserver.made;
  expect(observer.options.root).toBe(mine.querySelector('.history-list'));
  expect(observer.watched[0]?.className).toBe('history-more');
  observer.reach();
  await settle();
  await settle();
  expect(sent.map((request) => request.path).filter((path) => path.startsWith('/api/me/challenges'))).toEqual(['/api/me/challenges?offset=0&limit=6', '/api/me/challenges?offset=6&limit=6']);
  expect(rows().at(-1)?.getAttribute('href')).toBe('/b/b016');
  expect(text(rows().at(-1)?.lastElementChild)).toBe('Cancelado');
  expect(mine.querySelector('.history-more')).toBeNull();
  observer.reach();
  await settle();
  expect(sent.filter((request) => request.path.startsWith('/api/me/challenges'))).toHaveLength(2);

  cleanup();
  expect(observer.disconnected).toBe(true);
});

test('signed in with no battles yet, the card says so and keeps the tournaments box hidden', async () => {
  signedIn();
  answering({
    'GET /api/stats': () => EMPTY_STATS,
    'GET /api/tower/records': () => ({ records: [] }),
    'GET /api/me/challenges?offset=0&limit=6': () => ({ challenges: [], hasMore: false, tournaments: [] }),
  });
  const { box } = await mountStats();
  expect(text(box('Tus batallas').querySelector('.history-list'))).toBe('Todavía no hay batallas. ¡Busca rival!');
  expect(box('Tus batallas').querySelector<HTMLElement>('.my-tours')!.hidden).toBe(true);
  expect(FakeObserver.made).toEqual([]);
});

test('when your battles fail to load the card says so, and the rest of the page still shows', async () => {
  signedIn();
  answering({ 'GET /api/stats': () => EMPTY_STATS, 'GET /api/tower/records': () => ({ records: [] }) });
  const { box } = await mountStats();
  expect(text(box('Tus batallas').querySelector('.history-list'))).toBe('No pude cargar tus batallas.');
  expect(box('Ranking')).toBeDefined();
});

test('an empty server shows the empty message of every section, and a failing tower still lets the page load', async () => {
  answering({ 'GET /api/stats': () => EMPTY_STATS });
  const { box } = await mountStats();
  expect(text(box('Ranking').querySelector('p.muted'))).toBe('Todavía nadie ha peleado contra otro jugador. Crea un link y estrena el ranking.');
  expect(text(box('Batallas recientes').querySelector('p.muted'))).toBe('Todavía no hay batallas entre jugadores.');
  expect(text(box('Torneos').querySelector('p.muted'))).toBe('Todavía no termina ningún torneo con al menos 2 personas. Arma uno desde el inicio.');
  expect(text(box('La Torre').querySelector('p.muted'))).toBe('Nadie ha superado un piso todavía. Sube desde el inicio.');
  expect(box('La Torre').querySelector('.segmented')).toBeNull();
  expect(text(box('Pokémon más usados').querySelector('.card p.muted'))).toBe('Aparecen cuando haya batallas entre jugadores.');
});

test('the tower ranking opens on Media, switches difficulty with its tabs and shows a climb floor by floor in a sheet', async () => {
  signedIn();
  statsServer();
  const { box, heading } = await mountStats();
  fireEvent.click(heading('La Torre'));
  await settle();
  const tower = box('La Torre');
  const tabs = () => [...tower.querySelectorAll<HTMLButtonElement>('.segmented .seg-item')];
  const climbers = () => [...tower.querySelectorAll<HTMLButtonElement>('.rank-list .tw-rank-item')];
  expect(tabs().map(text)).toEqual(['Media ×1', 'Difícil ×1.5']);
  expect(tabs().map((tab) => tab.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
  expect(climbers().map(text)).toEqual(['#1MistyPiso 7 · 20 pisos 4200 pts', '#2AshCompletó 20 pisos 3900 pts']);
  expect(climbers()[0].querySelector('canvas.ow-sprite')).not.toBeNull();

  fireEvent.click(tabs()[1]);
  await settle();
  expect(tabs().map((tab) => tab.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
  expect(climbers().map(text)).toEqual(['#1AshPiso 1 · 20 pisos 5100 pts', '#2AshPiso 7 · 20 pisos 2000 pts']);

  fireEvent.click(climbers()[0]);
  await settle();
  const sheet = document.body.querySelector<HTMLDialogElement>(':scope > dialog.info-dlg.tw-dlg')!;
  expect(sheet.open).toBe(true);
  expect(sheet.getAttribute('aria-label')).toBe('Ash · 5100 pts');
  expect(text(sheet.querySelector('.tw-dlg-head h2'))).toBe('Ash · 5100 pts');
  expect(text(sheet.querySelector('p.nb-note'))).toMatch(/^Difícil \(×1\.5\) · 1 piso superado\. Cada piso suma/);
  expect([...sheet.querySelectorAll('.tw-score-list .item')].map(text)).toEqual(['1Youngster JoeyRuta · 100 + 40 equipo × 1140 pts', '2GimnasioGimnasio · 300 + 80 equipo × 1,5570 pts']);
  fireEvent.click(sheet.querySelector<HTMLButtonElement>('.info-close')!);
  await settle();
  expect(document.body.querySelector('dialog.tw-dlg')).toBeNull();
});

test('while the stats load the page shows its loading screen, and a failure says so with the reason', async () => {
  let fail!: () => void;
  const failing = new Promise<never>((_, reject) => (fail = () => reject(new Error('No encontrado'))));
  answering({ 'GET /api/tower/records': () => ({ records: [] }), 'GET /api/stats': () => failing });
  const mounted = await mountStatsRoutes('/stats');
  expect(text(mounted.main.querySelector('.loading-screen .loading-text'))).toBe('Cargando las stats…');
  fail();
  await settle();
  expect(text(mounted.main.querySelector('.card.banner h2'))).toBe('No pude cargar las stats');
  expect(text(mounted.main.querySelector('.card.banner p.muted'))).toBe('No encontrado');
});
