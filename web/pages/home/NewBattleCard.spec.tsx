import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { toastState } from '../../state/toast.ts';
import { answering, mountAt, settle, trainer } from './home.setup.tsx';
import { NewBattleCard } from './NewBattleCard.tsx';

const CLIMB = { floor: 7, length: 25, difficulty: 'hard', party: [{}, {}, {}], cleared: 1 };

beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: false })));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function mountCard(url = '/', routes: Record<string, (body: unknown) => unknown> = {}, me = trainer()) {
  const sent = answering({ 'GET /api/tower': () => ({ run: null }), ...routes });
  const mounted = await mountAt(url, () => <NewBattleCard me={me} />);
  await settle();
  const group = (label: string) => mounted.main.querySelector<HTMLElement>(`[role="group"][aria-label="${label}"]`)!;
  const field = (label: string) => group(label).closest('.nb-field')!;
  const pick = async (label: string, option: string) => {
    fireEvent.click([...group(label).querySelectorAll('button')].find((button) => button.textContent?.includes(option))!);
    await settle();
  };
  const start = mounted.main.querySelector<HTMLButtonElement>('button.nb-start')!;
  const shown = () => [...mounted.main.querySelectorAll('.nb-field:not(.is-hidden) > .nb-label')].map((label) => label.textContent);
  const posted = () => sent.filter((request) => request.method === 'POST').map(({ path, body }) => [path, body]);
  return { ...mounted, sent, group, field, pick, start, shown, posted };
}

test('the card opens on a public duel against another player, with the room explained and the start button saying what happens', async () => {
  const card = await mountCard();
  expect(card.main.querySelector('.nb-head h2')?.textContent).toBe('Nueva batalla');
  expect(card.main.querySelector('.nb-head p')?.textContent).toBe('Cada uno ve los 6 del otro y elige 3 · turnos de 60 s');
  expect([...card.group('Tipo de juego').querySelectorAll('button.pick-item')].map((button) => [button.querySelector('b')?.textContent, button.getAttribute('aria-pressed')])).toEqual([
    ['Contra otro jugador', 'true'],
    ['La IA', 'false'],
    ['Torneo', 'false'],
    ['La Torre', 'false'],
  ]);
  expect(card.shown()).toEqual(['Juego', 'Modo', 'Sala']);
  expect(card.field('Tipo de sala').querySelector('.nb-note')?.textContent).toBe('Si ya hay una sala abierta con este modo, entras a esa. Si no, abrimos la tuya y aparece en Salas abiertas.');
  expect([card.start.querySelector('svg')?.getAttribute('class'), card.start.textContent]).toEqual(['glyph g-swords', ' Buscar rival']);
});

test('a public duel joins or opens a room and goes to it', async () => {
  const card = await mountCard('/', { 'POST /api/challenges': () => ({ challenge: { id: 'duel1234', host: { name: 'Misty' } }, joined: true }) });
  fireEvent.click(card.start);
  await settle();
  expect(card.posted()).toEqual([['/api/challenges', { mode: 'team', visibility: 'public' }]]);
  expect(toastState().message).toBe('Te uniste a la sala de Misty');
  expect(card.elsewhere()).toBe('/b/duel1234');
});

test('a private random duel says so on the button and sends both choices', async () => {
  const card = await mountCard('/', { 'POST /api/challenges': () => ({ challenge: { id: 'priv1234', host: { name: 'Ash' } }, joined: false }) });
  await card.pick('Modo de juego', 'Batalla aleatoria');
  await card.pick('Tipo de sala', 'Privada');
  expect(card.field('Tipo de sala').querySelector('.nb-note')?.textContent).toBe('No aparece en Salas abiertas: solo entra quien tenga el link que te damos.');
  expect(card.start.textContent).toBe(' Crear sala privada');
  fireEvent.click(card.start);
  await settle();
  expect(card.posted()).toEqual([['/api/challenges', { mode: 'random', visibility: 'private' }]]);
  expect(card.elsewhere()).toBe('/b/priv1234');
});

test('against the AI only the levels the server offers show, each with its note, and the battle starts at the chosen level', async () => {
  const card = await mountCard('/', { 'POST /api/challenges': () => ({ challenge: { id: 'aibt1234', host: { name: 'Ash' } }, joined: false }) });
  await card.pick('Tipo de juego', 'La IA');
  expect(card.shown()).toEqual(['Juego', 'Modo', 'Dificultad']);
  expect([...card.group('Dificultad de la IA').querySelectorAll('button.seg-item')].map((button) => [button.textContent, button.getAttribute('aria-pressed')])).toEqual([
    ['Fácil', 'false'],
    ['Media', 'true'],
    ['Difícil', 'false'],
    ['Muy difícil', 'false'],
  ]);
  await card.pick('Dificultad de la IA', 'Difícil');
  expect(card.field('Dificultad de la IA').querySelector('.nb-note')?.textContent).toMatch(/^Sus 6 salen del 60 % más fuerte, entrenados/);
  await card.pick('Modo de juego', 'Batalla aleatoria');
  expect(card.field('Dificultad de la IA').querySelector('.nb-note')?.textContent).toMatch(/^Sus 6 salen de los dados, solo entre Pokémon evolucionados. Prefiere el mayor daño/);
  expect([card.start.querySelector('svg')?.getAttribute('class'), card.start.textContent]).toEqual(['glyph g-robot', ' Pelear contra la IA · Difícil']);
  fireEvent.click(card.start);
  await settle();
  expect(card.posted()).toEqual([['/api/challenges', { mode: 'random', ai: 'hard' }]]);
  expect(card.elsewhere()).toBe('/b/aibt1234');
});

test('against the AI the battle can be doubles at any level but Skynet, which picks four and sends the format', async () => {
  const card = await mountCard('/', { 'POST /api/challenges': () => ({ challenge: { id: 'dbls1234', host: { name: 'Ash' } }, joined: false }) });
  await card.pick('Tipo de juego', 'La IA');
  expect([...card.group('Formato de la batalla').querySelectorAll('button.seg-item')].map((button) => [button.textContent, button.getAttribute('aria-pressed')])).toEqual([
    ['Individual', 'true'],
    ['Dobles', 'false'],
  ]);
  await card.pick('Formato de la batalla', 'Dobles');
  expect(card.main.querySelector('.nb-head p')?.textContent).toBe('Cada uno ve los 6 del otro y elige 4 · turnos de 90 s');
  expect(card.field('Formato de la batalla').querySelector('.nb-format + .nb-note')?.textContent).toBe('Dos contra dos a la vez: eliges 4 de tus 6, los 2 primeros salen juntos y cada turno mandas a los dos.');
  for (const level of ['Fácil', 'Media', 'Difícil', 'Muy difícil']) {
    await card.pick('Dificultad de la IA', level);
    expect(card.start.textContent).toBe(` Pelear contra la IA · ${level} · Dobles`);
  }
  await card.pick('Tipo de juego', 'Torneo');
  expect(card.main.querySelector('.nb-head p')?.textContent).toBe('Cada uno ve los 6 del otro y elige 3 · turnos de 60 s');
  await card.pick('Tipo de juego', 'La IA');
  fireEvent.click(card.start);
  await settle();
  expect(card.posted()).toEqual([['/api/challenges', { mode: 'team', ai: 'veryhard', format: 'doubles' }]]);
  expect(card.elsewhere()).toBe('/b/dbls1234');
});

test('Skynet offers no doubles and starts a singles battle even after doubles was picked', async () => {
  const card = await mountCard('/', { 'POST /api/challenges': () => ({ challenge: { id: 'skyn1234', host: { name: 'Ash' } }, joined: false }) }, trainer({ aiLevels: ['easy', 'mid', 'hard', 'veryhard', 'skynet'] }));
  await card.pick('Tipo de juego', 'La IA');
  await card.pick('Formato de la batalla', 'Dobles');
  await card.pick('Dificultad de la IA', 'Skynet');
  expect(card.main.querySelector('[role="group"][aria-label="Formato de la batalla"]')).toBeNull();
  expect(card.main.querySelector('.nb-head p')?.textContent).toBe('Cada uno ve los 6 del otro y elige 3 · turnos de 60 s');
  expect(card.start.textContent).toBe(' Pelear contra la IA · Skynet');
  fireEvent.click(card.start);
  await settle();
  expect(card.posted()).toEqual([['/api/challenges', { mode: 'team', ai: 'skynet' }]]);
});

test('against another player, doubles is the solo queue in the mode picked, with no room to pick, and the button opens a party and goes to its queue', async () => {
  const card = await mountCard('/', { 'POST /api/parties': () => ({ party: { id: 'pty12345', state: { kind: 'gathering' } } }) });
  expect([...card.group('Formato de la batalla').querySelectorAll('button.seg-item')].map((button) => [button.textContent, button.getAttribute('aria-pressed')])).toEqual([
    ['Individual', 'true'],
    ['Dobles', 'false'],
    ['2 vs 2', 'false'],
  ]);
  await card.pick('Modo de juego', 'Batalla aleatoria');
  await card.pick('Formato de la batalla', 'Dobles');
  expect(card.shown()).toEqual(['Juego', 'Modo']);
  expect(card.main.querySelector('.nb-head p')?.textContent).toBe('Cada uno ve los 6 del otro y elige 4 · turnos de 90 s');
  expect(card.field('Formato de la batalla').querySelector('.nb-format + .nb-note')?.textContent).toBe('Solocola: te emparejamos con el próximo jugador que busque dobles en el mismo modo. Eliges 4 de tus 6 y cada turno mandas a los dos. Mientras esperas puedes jugar contra la IA.');
  expect([card.start.querySelector('svg')?.getAttribute('class'), card.start.textContent]).toEqual(['glyph g-swords', ' Buscar rival · Solocola']);
  fireEvent.click(card.start);
  await settle();
  expect(card.posted()).toEqual([['/api/parties', { format: 'doubles', mode: 'random' }]]);
  expect(card.elsewhere()).toBe('/cola/pty12345');
});

test('against another player, 2 vs 2 opens a room to fill by link, shown in Salas abiertas unless it is private', async () => {
  const card = await mountCard('/', { 'POST /api/parties': () => ({ party: { id: 'duo12345', state: { kind: 'gathering' } } }) });
  await card.pick('Formato de la batalla', '2 vs 2');
  expect(card.shown()).toEqual(['Juego', 'Modo', 'Sala']);
  expect(card.main.querySelector('.nb-head p')?.textContent).toBe('Cada uno ve los 6 del otro y elige 3 · turnos de 60 s');
  expect(card.field('Formato de la batalla').querySelector('.nb-format + .nb-note')?.textContent).toMatch(/^Sala 2 vs 2: cuatro asientos, dos por lado\./);
  expect([card.start.querySelector('svg')?.getAttribute('class'), card.start.textContent]).toEqual(['glyph g-users', ' Armar sala · 2 vs 2']);
  expect(card.field('Tipo de sala').querySelector('.nb-note')?.textContent).toMatch(/^Aparece en Salas abiertas/);
  await card.pick('Tipo de sala', 'Privada');
  await card.pick('Modo de juego', 'Batalla aleatoria');
  fireEvent.click(card.start);
  await settle();
  expect(card.posted()).toEqual([['/api/parties', { format: 'duo', mode: 'random', visibility: 'private' }]]);
  expect(card.elsewhere()).toBe('/cola/duo12345?formato=duo');
});

test('the AI offers no 2 vs 2: a 2 vs 2 picked against another player shows as singles against the AI', async () => {
  const card = await mountCard('/', { 'POST /api/challenges': () => ({ challenge: { id: 'aibt1234', host: { name: 'Ash' } }, joined: false }) });
  await card.pick('Formato de la batalla', '2 vs 2');
  await card.pick('Tipo de juego', 'La IA');
  expect([...card.group('Formato de la batalla').querySelectorAll('button.seg-item')].map((button) => [button.textContent, button.getAttribute('aria-pressed')])).toEqual([
    ['Individual', 'true'],
    ['Dobles', 'false'],
  ]);
  fireEvent.click(card.start);
  await settle();
  expect(card.posted()).toEqual([['/api/challenges', { mode: 'team', ai: 'mid' }]]);
});

test('back on singles against another player, the room comes back with the mode that was picked', async () => {
  const card = await mountCard('/', { 'POST /api/challenges': () => ({ challenge: { id: 'duel1234', host: { name: 'Misty' } }, joined: false }) });
  await card.pick('Formato de la batalla', 'Dobles');
  await card.pick('Formato de la batalla', 'Individual');
  expect(card.shown()).toEqual(['Juego', 'Modo', 'Sala']);
  expect(card.start.textContent).toBe(' Buscar rival');
  fireEvent.click(card.start);
  await settle();
  expect(card.posted()).toEqual([['/api/challenges', { mode: 'team', visibility: 'public' }]]);
});

test('a refused queue shows why and lets the trainer try again', async () => {
  const card = await mountCard('/', {
    'POST /api/parties': () => {
      throw new Error('Para pelear dobles necesitas al menos 2 Pokémon.');
    },
  });
  await card.pick('Formato de la batalla', 'Dobles');
  fireEvent.click(card.start);
  await settle();
  expect(toastState().message).toBe('Para pelear dobles necesitas al menos 2 Pokémon.');
  expect(card.start.disabled).toBe(false);
  expect(card.elsewhere()).toBeNull();
});

test('a tournament picks its size and room, and goes to its bracket', async () => {
  const card = await mountCard('/', { 'POST /api/tournaments': () => ({ tournament: { id: 'tour1234' }, joined: true }) });
  await card.pick('Tipo de juego', 'Torneo');
  expect(card.shown()).toEqual(['Juego', 'Modo', 'Jugadores', 'Sala']);
  expect(card.start.textContent).toBe(' Buscar torneo de 8');
  await card.pick('Jugadores del torneo', '16');
  await card.pick('Tipo de sala', 'Privada');
  expect(card.start.textContent).toBe(' Crear torneo privado de 16');
  fireEvent.click(card.start);
  await settle();
  expect(card.posted()).toEqual([['/api/tournaments', { mode: 'team', size: 16, visibility: 'private', format: 'singles' }]]);
  expect(toastState().message).toBe('Te uniste a un torneo abierto');
  expect(card.elsewhere()).toBe('/t/tour1234');
});

test('a tournament can be 2 vs 2: the pairs are drawn when it starts', async () => {
  const card = await mountCard('/', { 'POST /api/tournaments': () => ({ tournament: { id: 'tour5678' }, joined: false }) });
  await card.pick('Tipo de juego', 'Torneo');
  await card.pick('Formato de la batalla', '2 vs 2');
  expect(card.field('Formato de la batalla').querySelector('.nb-format + .nb-note')?.textContent).toMatch(/^Parejas sorteadas al empezar/);
  expect(card.start.textContent).toBe(' Buscar torneo de 8 · 2 vs 2');
  fireEvent.click(card.start);
  await settle();
  expect(card.posted()).toEqual([['/api/tournaments', { mode: 'team', size: 8, visibility: 'public', format: 'duo' }]]);
  expect(card.elsewhere()).toBe('/t/tour5678');
});

test('?rival=torre opens on the tower, which starts a climb at the chosen level and length', async () => {
  const card = await mountCard('/?rival=torre', { 'POST /api/tower': () => ({ run: CLIMB }) });
  expect(card.shown()).toEqual(['Juego', 'Dificultad', 'Pisos']);
  expect([...card.group('Pisos de la torre').querySelectorAll('button')].map((button) => button.textContent)).toEqual(['10 pisos', '25 pisos', '50 pisos', 'Infinita']);
  expect(card.field('Dificultad de la IA').querySelector('.nb-note')?.textContent).toBe('Rivales a tu nivel. La IA evita lo inútil y busca el KO, como un entrenador normal.');
  await card.pick('Pisos de la torre', 'Infinita');
  expect([card.start.querySelector('svg')?.getAttribute('class'), card.start.textContent]).toEqual(['glyph g-flag', ' Subir a la torre · Media · Infinita']);
  fireEvent.click(card.start);
  await settle();
  expect(card.posted()).toEqual([['/api/tower', { difficulty: 'mid', length: null }]]);
  expect(card.elsewhere()).toBe('/torre');
});

test('a climb in progress replaces the tower setup, and the button continues it without starting another', async () => {
  const card = await mountCard('/?rival=torre', { 'GET /api/tower': () => ({ run: CLIMB }) });
  expect(card.shown()).toEqual(['Juego', 'En curso']);
  expect(card.main.querySelector('.nb-climb')?.textContent).toBe('Subida en curso · piso 7 de 25 Difícil · 3 Pokémon · 1 piso superado');
  expect(card.start.textContent).toBe(' Continuar subida · piso 7');
  fireEvent.click(card.start);
  await settle();
  expect(card.posted()).toEqual([]);
  expect(card.elsewhere()).toBe('/torre');
});

test('a refused battle shows why and lets the trainer try again', async () => {
  const card = await mountCard('/', {
    'POST /api/challenges': () => {
      throw new Error('Tu equipo necesita 6 Pokémon');
    },
  });
  fireEvent.click(card.start);
  await settle();
  expect(toastState().message).toBe('Tu equipo necesita 6 Pokémon');
  expect(card.start.disabled).toBe(false);
  expect(card.elsewhere()).toBeNull();
});
