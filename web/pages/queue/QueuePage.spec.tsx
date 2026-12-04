import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@solidjs/testing-library';
import { flush, untrack } from 'solid-js';
import { createRouter, useLocation } from '@solidjs/router';
import { forgetSession, me, rememberSession, setMe } from '../../auth/session.ts';
import { toastState } from '../../state/toast.ts';
import { answering, FakeSocket, KEY, settle, trainer } from '../home/home.setup.tsx';
import { ROOM_ID } from '../room/tournament/tournament.ts';
import { QueuePage } from './QueuePage.tsx';

const PARTY = 'pty12345';
const partyFrame = (state: object) => ({ type: 'party', party: { id: PARTY, format: 'doubles', leaderId: 'u1', members: [{ id: 'u1', name: 'Ash' }], state } });

beforeEach(() => {
  forgetSession();
  FakeSocket.opened = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function mountQueue(user = trainer(), search = '') {
  rememberSession(KEY);
  setMe(user);
  answering({ 'GET /api/me': () => ({ me: untrack(me) }) });
  window.history.replaceState(null, '', `/cola/${PARTY}${search}`);
  const Router = createRouter({
    routes: [
      { path: '/cola/:id', matchFilters: { id: ROOM_ID }, component: QueuePage },
      { path: '*path', component: () => <p class="elsewhere">{useLocation().pathname}</p> },
    ],
    explicitLinks: true,
    scrollRestoration: false,
  });
  const view = render(() => <Router>{(route) => <main id="app">{route.children}</main>}</Router>);
  await settle();
  await settle();
  const main = view.container.querySelector<HTMLElement>('main#app')!;
  const socket = () => FakeSocket.opened.at(-1)!;
  const receive = async (message: unknown) => {
    socket().receive(message);
    await settle();
  };
  const levels = () => [...main.querySelectorAll('[role="group"][aria-label="Dificultad de la IA"] button')].map((button) => [button.textContent, button.getAttribute('aria-pressed')]);
  const button = (text: string) => [...main.querySelectorAll<HTMLButtonElement>('button')].find((shown) => shown.textContent?.includes(text))!;
  return { main, socket, receive, levels, button, elsewhere: () => main.querySelector('.elsewhere')?.textContent ?? null };
}

test('the queue page names its party on the socket and starts searching as soon as the party is gathering', async () => {
  const page = await mountQueue();
  expect(page.socket().url).toMatch(/\/ws$/);
  page.socket().open();
  expect(page.socket().sent).toEqual([{ type: 'party', id: PARTY, token: KEY }]);
  await page.receive(partyFrame({ kind: 'gathering' }));
  expect(page.socket().sent.at(-1)).toEqual({ type: 'party-search' });
  expect(page.main.querySelector('h1')?.textContent).toBe(' Solocola · Dobles');
});

test('while searching, the elapsed time counts up and the AI button with its levels is there from the first second, Skynet left out', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  const page = await mountQueue(trainer({ aiLevels: ['easy', 'mid', 'hard', 'veryhard', 'skynet'] }));
  page.socket().open();
  expect(page.levels()).toEqual([
    ['Fácil', 'false'],
    ['Media', 'true'],
    ['Difícil', 'false'],
    ['Muy difícil', 'false'],
  ]);
  expect(page.button('Jugar contra la IA').textContent).toBe(' Jugar contra la IA · Media');
  await page.receive(partyFrame({ kind: 'searching', waitedMs: 0 }));
  expect(page.main.querySelector('[role="status"]')?.textContent).toBe(' Buscando rival… 0:00');
  vi.advanceTimersByTime(65_000);
  await settle();
  expect(page.main.querySelector('[role="status"]')?.textContent).toBe(' Buscando rival… 1:05');
});

test('the AI is played at the chosen level, a refusal lets the trainer try again, and a match goes to the battle', async () => {
  const page = await mountQueue();
  page.socket().open();
  await page.receive(partyFrame({ kind: 'searching', waitedMs: 3_000 }));
  fireEvent.click(page.button('Difícil'));
  await settle();
  fireEvent.click(page.button('Jugar contra la IA'));
  await settle();
  expect(page.socket().sent.at(-1)).toEqual({ type: 'party-ai', level: 'hard' });
  expect(page.button('Jugar contra la IA').disabled).toBe(true);
  await page.receive({ type: 'party-refused', action: 'ai', error: 'Esa dificultad no está disponible.' });
  expect(toastState().message).toBe('Esa dificultad no está disponible.');
  expect(page.button('Jugar contra la IA').disabled).toBe(false);
  await page.receive(partyFrame({ kind: 'matched', room: 'battle12' }));
  expect(page.elsewhere()).toBe('/b/battle12');
  expect(page.socket().closed).toBe(true);
});

test('after a refused search the page waits for the trainer instead of searching again on its own', async () => {
  const page = await mountQueue();
  page.socket().open();
  await page.receive(partyFrame({ kind: 'searching', waitedMs: 0 }));
  await page.receive({ type: 'party-refused', action: 'search', error: 'Algo falló en el servidor. Intenta de nuevo.' });
  await page.receive(partyFrame({ kind: 'gathering' }));
  expect(page.socket().sent.filter((message) => (message as { type: string }).type === 'party-search')).toEqual([]);
  expect(page.main.querySelector('[role="status"]')?.textContent?.trim()).toBe('Búsqueda detenida.');
  fireEvent.click(page.button('Buscar de nuevo'));
  await settle();
  expect(page.socket().sent.at(-1)).toEqual({ type: 'party-search' });
  await page.receive(partyFrame({ kind: 'searching', waitedMs: 0 }));
  expect(page.main.querySelector('[role="status"]')?.textContent).toBe(' Buscando rival… 0:00');
});

test('a socket that drops after asking for the AI gives the button back once the party shows up again', async () => {
  const page = await mountQueue();
  page.socket().open();
  await page.receive(partyFrame({ kind: 'searching', waitedMs: 0 }));
  fireEvent.click(page.button('Jugar contra la IA'));
  await settle();
  expect(page.button('Jugar contra la IA').disabled).toBe(true);
  await page.receive(partyFrame({ kind: 'searching', waitedMs: 2_000 }));
  expect(page.button('Jugar contra la IA').disabled).toBe(false);
});

test('the battle replaces the queue in the history, so Back does not bounce into it again', async () => {
  const page = await mountQueue();
  page.socket().open();
  const entries = window.history.length;
  await page.receive(partyFrame({ kind: 'matched', room: 'battle12' }));
  expect(page.elsewhere()).toBe('/b/battle12');
  expect(window.history.length).toBe(entries);
});

test('an AI refused before the search echo came back never pauses the search on the next reconnect', async () => {
  const page = await mountQueue();
  page.socket().open();
  await page.receive(partyFrame({ kind: 'gathering' }));
  fireEvent.click(page.button('Jugar contra la IA'));
  await settle();
  await page.receive(partyFrame({ kind: 'searching', waitedMs: 0 }));
  await page.receive({ type: 'party-refused', action: 'ai', error: 'Esa dificultad no está disponible.' });
  expect(toastState().message).toBe('Esa dificultad no está disponible.');
  await page.receive(partyFrame({ kind: 'gathering' }));
  expect(page.socket().sent.at(-1)).toEqual({ type: 'party-search' });
  expect(page.main.textContent).not.toContain('Búsqueda detenida.');
});

test('searching again while offline says so instead of looking like it worked', async () => {
  const page = await mountQueue();
  page.socket().open();
  await page.receive({ type: 'party-refused', action: 'search', error: 'Algo falló en el servidor. Intenta de nuevo.' });
  await page.receive(partyFrame({ kind: 'gathering' }));
  page.socket().close();
  fireEvent.click(page.button('Buscar de nuevo'));
  await settle();
  expect(toastState().message).toBe('Sin conexión: espera un momento y vuelve a intentar.');
  expect(page.main.querySelector('[role="status"]')?.textContent?.trim()).toBe('Búsqueda detenida.');
});

test('cancel leaves the queue and goes home once the server confirms it, without searching again', async () => {
  const page = await mountQueue();
  page.socket().open();
  await page.receive(partyFrame({ kind: 'searching', waitedMs: 0 }));
  fireEvent.click(page.button('Cancelar'));
  await settle();
  expect(page.socket().sent.at(-1)).toEqual({ type: 'party-leave' });
  expect(page.elsewhere()).toBeNull();
  expect(page.main.querySelector('[role="status"]')?.textContent).toBe('Saliendo de la cola…');
  await page.receive(partyFrame({ kind: 'closed' }));
  expect(page.socket().sent.at(-1)).toEqual({ type: 'party-leave' });
  expect(page.elsewhere()).toBe('/');
});

test('a match that beats the cancel goes to the battle instead of home', async () => {
  const page = await mountQueue();
  page.socket().open();
  await page.receive(partyFrame({ kind: 'searching', waitedMs: 0 }));
  fireEvent.click(page.button('Cancelar'));
  await settle();
  await page.receive(partyFrame({ kind: 'matched', room: 'battle12' }));
  expect(page.elsewhere()).toBe('/b/battle12');
});

test('a second cancel click or an AI click while leaving does nothing, so a match that lands stays in the battle', async () => {
  const page = await mountQueue();
  page.socket().open();
  await page.receive(partyFrame({ kind: 'searching', waitedMs: 0 }));
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  fireEvent.click(page.button('Cancelar'));
  flush();
  fireEvent.click(page.button('Cancelar'));
  fireEvent.click(page.button('Jugar contra la IA'));
  flush();
  expect(page.socket().sent.filter((message) => (message as { type: string }).type === 'party-leave')).toHaveLength(1);
  expect(page.socket().sent.some((message) => (message as { type: string }).type === 'party-ai')).toBe(false);
  expect(page.button('Cancelar').disabled).toBe(true);
  expect(page.button('Jugar contra la IA').disabled).toBe(true);
  page.socket().receive(partyFrame({ kind: 'matched', room: 'battle12' }));
  flush();
  await vi.advanceTimersByTimeAsync(3_000);
  flush();
  expect(page.elsewhere()).toBe('/b/battle12');
});

test('a dismissal that lands while leaving stays on its banner instead of going home a moment later', async () => {
  const page = await mountQueue();
  page.socket().open();
  await page.receive(partyFrame({ kind: 'searching', waitedMs: 0 }));
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  fireEvent.click(page.button('Cancelar'));
  flush();
  page.socket().receive({ type: 'gone', reason: 'Tu compañero salió de la cola.' });
  flush();
  await vi.advanceTimersByTimeAsync(3_000);
  flush();
  expect(page.elsewhere()).toBeNull();
  expect(page.main.textContent).toContain('Tu compañero salió de la cola.');
});

test('a cancel nobody answers still goes home after a moment, and one sent offline goes at once', async () => {
  const page = await mountQueue();
  page.socket().open();
  await page.receive(partyFrame({ kind: 'searching', waitedMs: 0 }));
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  fireEvent.click(page.button('Cancelar'));
  flush();
  expect(page.elsewhere()).toBeNull();
  await vi.advanceTimersByTimeAsync(3_000);
  flush();
  expect(page.elsewhere()).toBe('/');
  vi.useRealTimers();
  cleanup();
  const offline = await mountQueue();
  fireEvent.click(offline.button('Cancelar'));
  await settle();
  expect(offline.elsewhere()).toBe('/');
});

test('another trainer\'s party says so and stops instead of showing a queue it cannot use', async () => {
  const page = await mountQueue();
  page.socket().open();
  await page.receive({ type: 'foreign' });
  expect(page.main.querySelector('.card.banner h2')?.textContent).toBe('Esta cola es de otro jugador');
  expect(page.main.querySelector('[role="group"][aria-label="Dificultad de la IA"]')).toBeNull();
  expect(page.socket().closed).toBe(true);
});

test('a party closed for a reason shows that reason', async () => {
  const page = await mountQueue();
  page.socket().open();
  await page.receive({ type: 'gone', reason: 'Para pelear dobles necesitas al menos 2 Pokémon.' });
  expect(page.main.querySelector('.card.banner h2')?.textContent).toBe('Saliste de la cola');
  expect(page.main.querySelector('.card.banner p.muted')?.textContent).toBe('Para pelear dobles necesitas al menos 2 Pokémon.');
  expect(page.socket().closed).toBe(true);
});

test('a closed or unknown party says so with a way back, and its socket stops', async () => {
  for (const frame of [partyFrame({ kind: 'closed' }), { type: 'gone' }]) {
    const page = await mountQueue();
    page.socket().open();
    await page.receive(frame);
    expect(page.main.querySelector('.card.banner h2')?.textContent).toBe('Esta cola ya no existe');
    expect(page.main.querySelector('.card.banner a.btn')?.textContent).toBe('Buscar de nuevo');
    expect(page.socket().closed).toBe(true);
    cleanup();
  }
});

const ASH = { id: 'u1', name: 'Ash', online: true };
const MISTY = { id: 'u2', name: 'Misty', online: true };
const duoFrame = (state: object, members: object[] = [ASH], leaderId = 'u1') => ({ type: 'party', party: { id: PARTY, format: 'duo', leaderId, members, state } });
const seatTexts = (main: HTMLElement) => [...main.querySelectorAll('.seats .seat')].map((seat) => [seat.className, seat.textContent]);

test('a duo leader alone sees a free seat and the invite link, and neither searches nor gets the AI until the friend is in', async () => {
  const page = await mountQueue(trainer(), '?formato=duo');
  page.socket().open();
  expect(page.main.querySelector('h1')?.textContent).toBe(' Duocola · En pareja');
  await page.receive(duoFrame({ kind: 'gathering' }));
  expect(page.socket().sent.filter((message) => (message as { type: string }).type === 'party-search')).toEqual([]);
  expect(seatTexts(page.main)).toEqual([
    ['seat is-you is-ready', 'AAshTú Conectado'],
    ['seat is-free', '?Asiento libreEsperando a tu compañero'],
  ]);
  expect(page.main.querySelector('.invite a')?.getAttribute('href')).toBe(`${location.origin}/cola/${PARTY}?formato=duo`);
  expect(page.main.querySelector('[role="status"]')?.textContent?.trim()).toBe('Esperando a tu compañero: mándale la invitación.');
  expect(page.main.querySelector('[role="group"][aria-label="Dificultad de la IA"]')).toBeNull();
  expect(document.title).toBe('Duocola · Token Clash');
});

test('once the friend is in, the leader searches by hand and can stop, and the AI is there for the pair', async () => {
  const page = await mountQueue(trainer(), '?formato=duo');
  page.socket().open();
  await page.receive(duoFrame({ kind: 'gathering' }, [ASH, MISTY]));
  expect(page.main.querySelector('.invite')).toBeNull();
  expect(page.main.querySelector('[role="status"]')?.textContent).toBe('Misty está listo.');
  expect(page.main.querySelector('[role="group"][aria-label="Dificultad de la IA"]')).not.toBeNull();
  fireEvent.click(page.button('Buscar rival'));
  await settle();
  expect(page.socket().sent.at(-1)).toEqual({ type: 'party-search' });
  await page.receive(duoFrame({ kind: 'searching', waitedMs: 0 }, [ASH, MISTY]));
  fireEvent.click(page.button('Dejar de buscar'));
  await settle();
  expect(page.socket().sent.at(-1)).toEqual({ type: 'party-stop' });
});

test('the leader sees a friend who dropped, and cannot search until they are back', async () => {
  const page = await mountQueue(trainer(), '?formato=duo');
  page.socket().open();
  await page.receive(duoFrame({ kind: 'gathering' }, [ASH, { ...MISTY, online: false }]));
  expect(seatTexts(page.main)[1]).toEqual(['seat is-away', 'MMisty Desconectado']);
  expect(page.main.querySelector('[role="status"]')?.textContent).toBe('Misty se desconectó: si no vuelve, se libera su asiento.');
  expect(page.button('Buscar rival').disabled).toBe(true);
});

test('the friend waits for the leader, never sees the invite or the AI, and leaving frees the seat', async () => {
  const page = await mountQueue(trainer({ id: 'u2', name: 'Misty' }), '?formato=duo');
  page.socket().open();
  await page.receive(duoFrame({ kind: 'gathering' }, [ASH, MISTY]));
  expect(page.main.querySelector('[role="status"]')?.textContent).toBe('Esperando a que Ash busque rival o elija jugar contra la IA…');
  expect(page.main.querySelector('.invite')).toBeNull();
  expect(page.main.querySelector('[role="group"][aria-label="Dificultad de la IA"]')).toBeNull();
  await page.receive(duoFrame({ kind: 'searching', waitedMs: 1_000 }, [ASH, MISTY]));
  expect(page.main.querySelector('[role="status"]')?.textContent).toContain('Buscando rival…');
  expect(page.main.textContent).not.toContain('Dejar de buscar');
  fireEvent.click(page.button('Salir de la pareja'));
  await settle();
  expect(page.socket().sent.at(-1)).toEqual({ type: 'party-leave' });
  await page.receive(duoFrame({ kind: 'gathering' }, [ASH]));
  expect(page.elsewhere()).toBe('/');
});

test('a friend turned away from a full pair is told why and the socket stops', async () => {
  const page = await mountQueue(trainer({ id: 'u3', name: 'Brock' }), '?formato=duo');
  page.socket().open();
  await page.receive({ type: 'refused', error: 'Esta pareja ya está completa.' });
  expect(page.main.querySelector('.card.banner h2')?.textContent).toBe('No puedes entrar a esta pareja');
  expect(page.main.querySelector('.card.banner p.muted')?.textContent).toBe('Esta pareja ya está completa.');
  expect(page.socket().closed).toBe(true);
});

test('a pair matched by the leader takes the friend to the battle too', async () => {
  const page = await mountQueue(trainer({ id: 'u2', name: 'Misty' }), '?formato=duo');
  page.socket().open();
  await page.receive(duoFrame({ kind: 'matched', room: 'battle12' }, [ASH, MISTY]));
  expect(page.elsewhere()).toBe('/b/battle12');
});

test('a duo leader who cancels breaks up the pair at once instead of leaving the friend in a dead party', async () => {
  const page = await mountQueue(trainer(), '?formato=duo');
  page.socket().open();
  await page.receive(duoFrame({ kind: 'gathering' }, [ASH, MISTY]));
  fireEvent.click(page.button('Cancelar'));
  await settle();
  expect(page.socket().sent.at(-1)).toEqual({ type: 'party-leave' });
  expect(page.main.querySelector('[role="status"]')?.textContent).toBe('Saliendo de la cola…');
  await page.receive(duoFrame({ kind: 'closed' }, [ASH, MISTY]));
  expect(page.elsewhere()).toBe('/');
});

test('a friend whose leader broke up the pair is told who did it', async () => {
  const page = await mountQueue(trainer({ id: 'u2', name: 'Misty' }), '?formato=duo');
  page.socket().open();
  await page.receive(duoFrame({ kind: 'gathering' }, [ASH, MISTY]));
  await page.receive(duoFrame({ kind: 'closed' }, [ASH, MISTY]));
  expect(page.main.querySelector('.card.banner h2')?.textContent).toBe('Se deshizo la pareja');
  expect(page.main.querySelector('.card.banner p.muted')?.textContent).toBe('Ash canceló la pareja. Pídele otra invitación o abre tu propia cola desde Nueva batalla.');
  expect(page.socket().closed).toBe(true);
});

test('a friend who leaves as the match lands goes to the battle, and one nobody answers goes home after a moment', async () => {
  const page = await mountQueue(trainer({ id: 'u2', name: 'Misty' }), '?formato=duo');
  page.socket().open();
  await page.receive(duoFrame({ kind: 'searching', waitedMs: 0 }, [ASH, MISTY]));
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  fireEvent.click(page.button('Salir de la pareja'));
  flush();
  expect([page.elsewhere(), page.main.querySelector('[role="status"]')?.textContent]).toEqual([null, 'Saliendo de la cola…']);
  page.socket().receive(duoFrame({ kind: 'matched', room: 'battle12' }, [ASH, MISTY]));
  flush();
  await vi.advanceTimersByTimeAsync(3_000);
  flush();
  expect(page.elsewhere()).toBe('/b/battle12');
  vi.useRealTimers();
  cleanup();
  const unanswered = await mountQueue(trainer({ id: 'u2', name: 'Misty' }), '?formato=duo');
  unanswered.socket().open();
  await unanswered.receive(duoFrame({ kind: 'gathering' }, [ASH, MISTY]));
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  fireEvent.click(unanswered.button('Salir de la pareja'));
  flush();
  await vi.advanceTimersByTimeAsync(3_000);
  flush();
  expect(unanswered.elsewhere()).toBe('/');
});

test('before the party shows up a duo page offers a plain way out, never the leader\'s cancel', async () => {
  const page = await mountQueue(trainer({ id: 'u2', name: 'Misty' }), '?formato=duo');
  const exit = page.main.querySelector('button.btn.danger');
  expect(exit?.textContent).toBe('Salir');
});

test('a duo friend sent off with a reason is told they are no longer in the pair, not that they left', async () => {
  const page = await mountQueue(trainer({ id: 'u2', name: 'Misty' }), '?formato=duo');
  page.socket().open();
  await page.receive(duoFrame({ kind: 'gathering' }, [ASH, MISTY]));
  await page.receive({ type: 'gone', reason: 'Ash se desconectó y se deshizo la pareja.' });
  expect(page.main.querySelector('.card.banner h2')?.textContent).toBe('Ya no estás en esta pareja');
  expect(page.main.querySelector('.card.banner p.muted')?.textContent).toBe('Ash se desconectó y se deshizo la pareja.');
});
