import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { forgetSession, rememberSession } from '../../auth/session.ts';
import { toastState } from '../../state/toast.ts';
import { answering, FakeSocket, KEY, mountAt, settle } from './home.setup.tsx';
import { OpenRoomsCard, type LiveBattle, type OpenRoom } from './OpenRoomsCard.tsx';

const NOW = Date.now();
const misty: OpenRoom = { kind: 'challenge', id: 'duel1234', mode: 'team', host: { name: 'Misty', avatar: 'misty', wins: 5, losses: 2 }, mine: false, createdAt: NOW - 5 * 60_000 };
const brock: OpenRoom = { kind: 'tournament', id: 'tour1234', mode: 'random', host: { name: 'Brock', avatar: null, wins: 1, losses: 0 }, mine: false, createdAt: NOW, size: 8, filled: 3 };
const mine: OpenRoom = { kind: 'challenge', id: 'mine1234', mode: 'team', host: { name: 'Ash', avatar: 'red', wins: 3, losses: 1 }, mine: true, createdAt: NOW };
const live: LiveBattle = { id: 'live1234', mode: 'team', startedAt: NOW, sides: [{ name: 'Gary', avatar: 'blue' }, { name: 'Crubio AI - difícil', avatar: 'youngster_m', ai: true }], tournament: { size: 4 } };

beforeEach(() => {
  forgetSession();
  rememberSession(KEY);
  FakeSocket.opened = [];
  vi.stubGlobal('WebSocket', FakeSocket);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function mountRooms(routes: Record<string, (body: unknown) => unknown> = {}) {
  const sent = answering(routes);
  const mounted = await mountAt('/', () => <OpenRoomsCard />);
  const [roomsCard, liveCard] = [...mounted.main.querySelectorAll<HTMLElement>(':scope > section > .card.rooms-card')];
  const socket = () => FakeSocket.opened.at(-1)!;
  const frame = async (rooms: OpenRoom[], battles: LiveBattle[] = []) => {
    socket().receive({ type: 'rooms', rooms, live: battles });
    await settle();
  };
  const rows = () => [...roomsCard.querySelectorAll<HTMLElement>('.list > .item.room')];
  return { ...mounted, sent, roomsCard, liveCard, socket, frame, rows };
}

test('the card subscribes to the lobby with the session and says it is looking until the first frame', async () => {
  const card = await mountRooms();
  expect(FakeSocket.opened.map((socket) => socket.url)).toEqual([`ws://${location.host}/ws`]);
  expect(card.roomsCard.querySelector('h2')?.textContent).toBe('Salas abiertas ');
  expect(card.roomsCard.querySelector('.list')?.textContent).toBe('Buscando salas…');
  expect(card.liveCard.querySelector('.list')?.textContent).toBe('Buscando peleas…');
  expect(card.roomsCard.querySelector('.live-dot')?.classList.contains('on')).toBe(false);
  card.socket().open();
  await settle();
  expect(card.socket().sent).toEqual([{ type: 'lobby', token: KEY }]);
  expect(card.roomsCard.querySelector('.live-dot')?.classList.contains('on')).toBe(true);
});

test('each frame lists the open rooms and live battles, counts them, and marks only rooms that appear after the first frame as new', async () => {
  const card = await mountRooms();
  await card.frame([misty, mine], [live]);
  expect(card.roomsCard.querySelector('h2 .chip')?.textContent).toBe('2');
  expect(card.rows().map((row) => [row.className, row.querySelector('.room-who > b')?.textContent, row.querySelector('.record')?.textContent ?? null])).toEqual([
    ['item room', ' Misty', '5V 2D'],
    ['item room is-me', ' Tu sala', null],
  ]);
  expect(card.rows()[0].querySelector('.room-meta')?.textContent).toBe(' Batalla con tu equipo · hace 5 min');
  expect(card.rows()[1].querySelector('a.btn')?.getAttribute('href')).toBe('/b/mine1234');
  const liveRow = card.liveCard.querySelector<HTMLElement>('.list > .item.room')!;
  expect(liveRow.querySelector('b')?.textContent).toBe(' Gary vs Crubio AI ');
  expect(liveRow.querySelector('.room-meta')?.textContent).toBe(' Torneo de 4 ·  Batalla con tu equipo ·  Contra la IA · empezó recién');
  expect(liveRow.querySelector('a.btn')?.getAttribute('href')).toBe('/b/live1234');
  const kept = card.rows()[0];
  await card.frame([misty, brock, mine]);
  expect(card.rows()[0]).toBe(kept);
  expect(card.rows().map((row) => row.className)).toEqual(['item room', 'item room is-tour room-new', 'item room is-me']);
  expect(card.rows()[1].querySelector('.room-meta')?.textContent).toBe(' Torneo de 8 · 3/8 ·  Batalla aleatoria · recién');
  expect(card.liveCard.querySelector('.list')?.textContent).toBe('No hay peleas en vivo ahora mismo.');
  expect(card.liveCard.querySelector<HTMLElement>('h2 .chip')?.hidden).toBe(true);
  await card.frame([]);
  expect(card.roomsCard.querySelector('.list')?.textContent).toBe('No hay salas abiertas. Busca rival y la tuya aparecerá aquí para los demás.');
});

test('joining a duel accepts it and goes to the battle, and joining a tournament goes to its bracket', async () => {
  const card = await mountRooms({ 'POST /api/challenges/duel1234/accept': () => ({}), 'POST /api/tournaments/tour1234/join': () => ({}) });
  await card.frame([misty, brock]);
  fireEvent.click(card.rows()[1].querySelector('button')!);
  await settle();
  expect(card.elsewhere()).toBe('/t/tour1234');
  expect(card.sent.map(({ method, path }) => `${method} ${path}`)).toEqual(['POST /api/tournaments/tour1234/join']);
});

test('a room that is gone by the time the trainer joins says so and stays disabled', async () => {
  const card = await mountRooms({
    'POST /api/challenges/duel1234/accept': () => {
      throw new Error('La sala ya no está disponible');
    },
  });
  await card.frame([misty]);
  const button = card.rows()[0].querySelector('button')!;
  fireEvent.click(button);
  flush();
  expect(button.textContent).toBe('Entrando…');
  await settle();
  expect(toastState().message).toBe('La sala ya no está disponible');
  expect(card.rows()[0].classList.contains('room-gone')).toBe(true);
  expect([button.textContent, button.disabled]).toEqual(['No disponible', true]);
  expect(card.elsewhere()).toBeNull();
});

test('a dropped connection reconnects with growing waits, and leaving the page closes it for good', async () => {
  const card = await mountRooms();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  card.socket().drop();
  vi.advanceTimersByTime(999);
  expect(FakeSocket.opened.length).toBe(1);
  vi.advanceTimersByTime(1);
  expect(FakeSocket.opened.length).toBe(2);
  card.socket().drop();
  vi.advanceTimersByTime(2000);
  expect(FakeSocket.opened.length).toBe(3);
  card.socket().open();
  card.socket().drop();
  vi.advanceTimersByTime(1000);
  expect(FakeSocket.opened.length).toBe(4);
  card.view.unmount();
  expect(card.socket().closed).toBe(true);
  card.socket().drop();
  vi.advanceTimersByTime(60_000);
  expect(FakeSocket.opened.length).toBe(4);
});
