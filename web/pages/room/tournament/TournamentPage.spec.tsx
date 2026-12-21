import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { notifier } from '../../../state/audio.ts';
import { forgetSession, token } from '../../../auth/session.ts';
import { toastState } from '../../../state/toast.ts';
import { setCameFromMatch } from '../tournament-handoff.ts';
import { FakeSocket, KEY, settle } from '../../home/home.setup.tsx';
import { DRAW_LAND_MS, DRAW_SPIN_TICK_MS } from './board.ts';
import { BRACKET_HOLD_MS, DRAW_SPIN_MS, DRAW_STEP_MS, drawDuration } from './tournament.ts';
import { aiSeat, ASH, finished, FOUR, lobby, match, mountTournament, running, seat, settleTimers, signIn, stopFollowingLinks, TOUR_ID } from './tournament.setup.tsx';

const TOUR_API = `/api/tournaments/${TOUR_ID}`;
const texts = (root: ParentNode, selector: string) => [...root.querySelectorAll(selector)].map((element) => element.textContent);
const button = (root: ParentNode, label: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((element) => element.textContent?.trim() === label)!;

beforeEach(() => {
  forgetSession();
  setCameFromMatch(null);
  FakeSocket.opened = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  localStorage.clear();
});
afterEach(() => {
  stopFollowingLinks();
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete document.body.dataset.watching;
});

test('a tournament that does not exist shows the loading screen, then says so with a way home and opens no socket', async () => {
  signIn();
  const page = await mountTournament(null, {}, '/t/nope1234');
  expect(page.main.querySelector('.card.banner h2')?.textContent).toBe('No encontré ese torneo');
  expect(page.main.querySelector('.card.banner p.muted')?.textContent).toBe('No encontrado');
  expect(page.main.querySelector('.card.banner a.btn')?.getAttribute('href')).toBe('/');
  expect(FakeSocket.opened).toEqual([]);
  expect(document.querySelector('.chat-dock')).toBeNull();
});

test('the host sees the lobby with the invite, the AI tools, every seat and the actions, under the tournament title', async () => {
  signIn();
  const page = await mountTournament(lobby());
  expect(document.title).toBe('Torneo de 4 · Token Clash');
  const head = page.main.querySelector(':scope > section.tour-head')!;
  expect(head.querySelector('h1')?.textContent).toBe(' Torneo de 4');
  expect(head.querySelector('.watch-control button.watch-btn')?.getAttribute('aria-label')).toBe('Habilitar espectadores');
  expect(texts(head, '.row:not(.between) > .chip')).toEqual([' Batalla con tu equipo', ' Público', 'Esperando jugadores']);
  const card = page.main.querySelector(':scope > section.card')!;
  expect(card.querySelector('.nb-head p')?.textContent).toBe('1/4 jugadores · Faltan 3 jugadores');
  expect(card.querySelector('.invite-msg')?.textContent).toContain('Ash armó un torneo de 4.');
  expect(card.querySelector('.invite-msg a')?.getAttribute('href')).toBe(`${location.origin}/t/${TOUR_ID}`);
  expect(texts(card, '.host-tools select option')).toEqual(['Fácil', 'Media', 'Difícil']);
  expect(card.querySelector<HTMLSelectElement>('.host-tools select')?.value).toBe('mid');
  expect(texts(card, '.host-tools button')).toEqual(['+ 1 IA', 'Llenar 3 asientos']);
  const seats = [...card.querySelectorAll<HTMLElement>('.seats.seats-4 > .seat')];
  expect(seats.map((element) => element.className)).toEqual(['seat is-you', 'seat is-free', 'seat is-free', 'seat is-free']);
  expect(seats[0].querySelector('.seat-name')?.textContent).toBe('AshRedTú');
  expect(seats[0].querySelector('[data-tip="Dueño de la sala"]')).not.toBeNull();
  expect(seats[0].querySelector('.seat-meta')?.textContent).toBe('3V 1D Esperando');
  expect(seats[0].querySelector('.seat-x')).toBeNull();
  expect(seats[1].textContent).toBe('?Asiento libreEsperando jugador+ IA');
  expect(texts(card, '.tour-actions > button')).toEqual([' ¡Estoy listo!', 'Cerrar torneo']);
  expect(page.main.querySelector('#tname')).toBeNull();
  expect(document.body.dataset.watching).toBe('false');
  expect(page.socket().url).toBe(`ws://${location.host}/ws`);
  page.socket().open();
  expect(page.socket().sent).toEqual([{ type: 'tour', id: TOUR_ID, token: KEY }]);
});

test('the host fills seats with AI at the chosen level, keeps that level across frames, and removes a seat', async () => {
  signIn();
  const page = await mountTournament(lobby(), { [`POST ${TOUR_API}/ai`]: () => ({}), [`DELETE ${TOUR_API}/seats/1`]: () => ({}) });
  const select = page.main.querySelector<HTMLSelectElement>('.host-tools select')!;
  fireEvent.change(select, { target: { value: 'hard' } });
  fireEvent.click(button(page.main, '+ 1 IA'));
  await settle();
  await page.frame(lobby({ seats: [lobby().seats[0], aiSeat('crubio ai - difícil', { ai: 'hard' })] }));
  expect(page.main.querySelector<HTMLSelectElement>('.host-tools select')?.value).toBe('hard');
  expect(page.main.querySelector('.nb-head p')?.textContent).toBe('2/4 jugadores · Faltan 2 jugadores');
  fireEvent.click(button(page.main, 'Llenar 2 asientos'));
  fireEvent.click(page.main.querySelector<HTMLButtonElement>('.seat.is-free button')!);
  const remove = page.main.querySelector<HTMLButtonElement>('.seat-x')!;
  expect([remove.getAttribute('aria-label'), remove.dataset.tip]).toEqual(['Quitar a crubio ai', 'Quitar']);
  fireEvent.click(remove);
  flush();
  expect(remove.disabled).toBe(true);
  await settle();
  expect(page.sent.filter((request) => request.method !== 'GET').map(({ path, method, body }) => [method, path, body])).toEqual([
    ['POST', `${TOUR_API}/ai`, { level: 'hard', count: 1 }],
    ['POST', `${TOUR_API}/ai`, { level: 'hard', count: 2 }],
    ['POST', `${TOUR_API}/ai`, { level: 'hard', count: 1 }],
    ['DELETE', `${TOUR_API}/seats/1`, undefined],
  ]);
});

test('removing a non-last seat re-enables the remove button for the seat that shifts into its slot', async () => {
  signIn();
  const host = lobby().seats[0];
  const firstAi = aiSeat('crubio ai - difícil', { ai: 'hard' });
  const secondAi = aiSeat('nora ai - media', { ai: 'mid' });
  const page = await mountTournament(lobby({ seats: [host, firstAi, secondAi] }), {
    [`DELETE ${TOUR_API}/seats/1`]: () => ({}),
  });
  const firstRemove = page.main.querySelectorAll<HTMLButtonElement>('.seat-x')[0];
  fireEvent.click(firstRemove);
  flush();
  expect(firstRemove.disabled).toBe(true);
  await settle();
  await page.frame(lobby({ seats: [host, secondAi] }));
  const shifted = page.main.querySelectorAll<HTMLButtonElement>('.seat-x');
  expect(shifted.length).toBe(1);
  expect([shifted[0].getAttribute('aria-label'), shifted[0].disabled]).toEqual(['Quitar a nora ai', false]);
});

test('the ready button waits for the server: it stays disabled until the frame flips it, and comes back with the reason when it fails', async () => {
  signIn();
  let accept = true;
  const page = await mountTournament(lobby(), {
    [`POST ${TOUR_API}/ready`]: () => {
      if (!accept) throw new Error('El torneo ya partió');
      return {};
    },
  });
  const ready = () => page.main.querySelector<HTMLButtonElement>('.ready-btn')!;
  fireEvent.click(ready());
  await settle();
  expect([ready().disabled, ready().getAttribute('aria-pressed')]).toEqual([true, 'false']);
  await page.frame(lobby({ seats: [seat('Ash', { avatar: 'red', ready: true })] }));
  expect([ready().disabled, ready().getAttribute('aria-pressed'), ready().textContent, ready().className]).toEqual([false, 'true', 'Ya no estoy listo', 'btn  ready-btn']);
  accept = false;
  fireEvent.click(ready());
  await settle();
  await settle();
  expect(ready().disabled).toBe(false);
  expect(toastState().message).toBe('El torneo ya partió');
  expect(page.sent.filter((request) => request.method === 'POST').map((request) => request.body)).toEqual([{ ready: true }, { ready: false }]);
});

test('a signed-in visitor joins a tournament with room, sees it full otherwise, and a seated guest leaves for home', async () => {
  signIn();
  const page = await mountTournament(lobby({ host: false, you: null }), { [`POST ${TOUR_API}/join`]: () => ({}), [`POST ${TOUR_API}/leave`]: () => ({}) });
  expect(page.main.querySelector('.host-tools')).toBeNull();
  expect(page.main.querySelector('.seat.is-free button')).toBeNull();
  expect(page.main.querySelector('.watch-control')).toBeNull();
  fireEvent.click(button(page.main, 'Entrar al torneo'));
  await settle();
  expect(page.sent.at(-1)).toMatchObject({ method: 'POST', path: `${TOUR_API}/join` });
  await page.frame(lobby({ host: false, you: null, seats: FOUR.map((taken) => ({ ...taken, ready: false })) }));
  const full = page.main.querySelector<HTMLButtonElement>('.tour-actions .btn.primary')!;
  expect([full.textContent, full.disabled]).toEqual(['Torneo lleno', true]);
  expect(page.main.querySelector('.nb-head p')?.textContent).toBe('4/4 jugadores · 0 de 4 listos');
  await page.frame(lobby({ host: false, you: 2, seats: FOUR }));
  expect(page.main.querySelector('.watch-control')).not.toBeNull();
  fireEvent.click(button(page.main, 'Salir del torneo'));
  await settle();
  await settle();
  expect(page.sent.at(-1)).toMatchObject({ method: 'POST', path: `${TOUR_API}/leave` });
  expect(page.elsewhere()).toBe('/');
});

test('the host closes the tournament with a DELETE and goes home', async () => {
  signIn();
  const page = await mountTournament(lobby(), { [`DELETE ${TOUR_API}`]: () => ({}) });
  fireEvent.click(button(page.main, 'Cerrar torneo'));
  await settle();
  await settle();
  expect(page.sent.at(-1)).toMatchObject({ method: 'DELETE', path: TOUR_API });
  expect(page.elsewhere()).toBe('/');
});

test('signed out, the lobby offers the import card and the chat asks for a save; importing reloads the tournament and reconnects with the new session', async () => {
  const page = await mountTournament(lobby({ host: false, you: null }), {
    'POST /api/import': () => ({ token: KEY, me: ASH }),
  });
  expect(page.main.querySelector('.tour-actions')?.children.length).toBe(0);
  expect(page.main.querySelector(':scope > section > .card #tname')).not.toBeNull();
  expect(document.querySelector('.chat-dock .chat-login')?.textContent).toBe('Importa tu save para escribir en el chat.');
  page.socket().open();
  expect(page.socket().sent).toEqual([{ type: 'tour', id: TOUR_ID, token: null }]);
  const first = page.socket();
  fireEvent.input(page.main.querySelector('#tname')!, { target: { value: 'Ash' } });
  fireEvent.input(page.main.querySelector('#tpass')!, { target: { value: 'pikachu123' } });
  fireEvent.change(page.main.querySelector('input[type="file"]')!, { target: { files: [new File(['{}'], 'save.json')] } });
  await settle();
  await settle();
  await settle();
  expect(token()).toBe(KEY);
  expect(page.main.querySelector('#tname')).toBeNull();
  expect(button(page.main, 'Entrar al torneo')).toBeDefined();
  expect(document.querySelector('.chat-dock .chat-form input')).not.toBeNull();
  expect(page.sent.filter((request) => request.path === TOUR_API).length).toBe(2);
  expect(first.closed).toBe(true);
  expect(FakeSocket.opened.length).toBe(2);
  page.socket().open();
  expect(page.socket().sent).toEqual([{ type: 'tour', id: TOUR_ID, token: KEY }]);
});

test('the spectators switch asks the server once, follows what it answers, and turns off the same way', async () => {
  signIn();
  const page = await mountTournament(lobby());
  page.socket().open();
  const button = () => page.main.querySelector<HTMLButtonElement>('.watch-control button.watch-btn')!;
  expect([button().getAttribute('aria-pressed'), button().textContent]).toEqual(['false', ' Habilitar espectadores']);
  fireEvent.click(button());
  flush();
  expect(button().disabled).toBe(true);
  expect(page.socket().sent.at(-1)).toEqual({ type: 'watch', open: true });
  await page.frame(lobby({ seats: [seat('Ash', { avatar: 'red', ready: true })] }));
  expect(button().disabled).toBe(true);
  page.socket().receive({ type: 'watch', open: true });
  await settle();
  expect([button().disabled, button().getAttribute('aria-pressed'), button().getAttribute('aria-label'), button().classList.contains('watch-on')]).toEqual([false, 'true', 'Espectadores habilitados', true]);
  fireEvent.click(button());
  flush();
  expect(page.socket().sent.at(-1)).toEqual({ type: 'watch', open: false });
  page.socket().receive({ type: 'watch', open: false });
  await settle();
  expect([button().disabled, button().getAttribute('aria-pressed')]).toEqual([false, 'false']);
});

test('the spectators switch stays usable and says so when the page has no connection', async () => {
  signIn();
  const page = await mountTournament(lobby());
  const button = page.main.querySelector<HTMLButtonElement>('.watch-control button.watch-btn')!;
  fireEvent.click(button);
  flush();
  expect(button.disabled).toBe(false);
  expect(toastState().message).toBe('Sin conexión con la sala: vuelve a intentarlo en un momento.');
});

test('a seated player is told once when the tournament fills and once when only they are missing', async () => {
  signIn();
  const notify = vi.spyOn(notifier, 'notify').mockImplementation(() => undefined);
  const page = await mountTournament(lobby({ host: false, you: 2, seats: FOUR.slice(0, 3) }));
  const notReady = FOUR.map((taken, i) => (i === 2 ? { ...taken, ready: false } : taken));
  await page.frame(lobby({ host: false, you: 2, seats: notReady }));
  await page.frame(lobby({ host: false, you: 2, seats: notReady.map((taken) => ({ ...taken, online: true })) }));
  expect(notify.mock.calls.map(([key, title]) => [key, title])).toEqual([
    [`tour-full:${TOUR_ID}:1`, '¡Tu torneo se llenó!'],
    [`tour-ready:${TOUR_ID}:2`, 'Solo faltas tú'],
  ]);
});

test('a running tournament shows the live match, the bracket with seeds, statuses and legend, and follows the next live match', async () => {
  signIn();
  const page = await mountTournament(running());
  const head = page.main.querySelector('.tour-head')!;
  expect(head.querySelector('.chip.pulse')?.textContent).toBe('En juego');
  const live = page.main.querySelector('section.card.tour-live')!;
  expect(live.className).toBe('card tour-live is-mine');
  expect(live.querySelector('div')?.textContent).toBe('● EN VIVO Ash vs crubio ai - difícil · Semifinales · Pelea 1 de 3');
  expect([live.querySelector('a.btn')?.getAttribute('href'), live.querySelector('a.btn')?.textContent]).toEqual(['/b/semi0001', ' ¡Ir a tu pelea!']);
  const box = page.main.querySelector('section.card > .bracket-box')!;
  expect(box.parentElement?.querySelector('h2')?.textContent).toBe('Llaves');
  expect(box.querySelector('.bk-progress')?.getAttribute('aria-valuemax')).toBe('3');
  expect(texts(box, '.bk-legend > span')).toEqual(['En vivo', '✓ Avanza', '★ Tu camino', ' IA']);
  expect(box.querySelector('.bracket')?.className).toBe('bracket rounds-2 size-4');
  expect([...box.querySelectorAll('.bk-col')].map((column) => column.className)).toEqual(['bk-col is-now', 'bk-col is-later', 'bk-col bk-champ']);
  const matches = [...box.querySelectorAll<HTMLElement>('.bk-match')];
  expect(matches.map((element) => element.className)).toEqual(['bk-match is-live is-mine', 'bk-match', 'bk-match']);
  expect(matches.map((element) => element.querySelector('.bk-head')?.textContent)).toEqual(['Pelea 1Entrar', 'Pelea 2En espera', 'Pelea 3—']);
  const slots = [...matches[0].querySelectorAll<HTMLElement>('.bk-slot')];
  expect(slots.map((slot) => [slot.className, slot.querySelector('.bk-seed')?.textContent, slot.querySelector('.bk-name')?.textContent, slot.querySelector('.bk-sub')?.textContent])).toEqual([
    ['bk-slot is-you', '1', 'Ash', 'Red'],
    ['bk-slot', '2', 'crubio ai', ' Difícil'],
  ]);
  expect(slots[1].querySelector<HTMLElement>('.bk-av.is-ai')?.style.background).toBe('rgb(239, 71, 111)');
  expect(texts(matches[2], '.bk-slot .bk-name')).toEqual(['Por definir', 'Por definir']);
  expect(box.querySelector('.bk-trophy')?.textContent).toBe('¿Quién será?4 jugadores · 3 peleas');
  expect(document.body.dataset.watching).toBe('false');
  expect(page.elsewhere()).toBeNull();
  const decided = running({ played: 1, current: { round: 0, index: 1, challengeId: 'semi0002' }, rounds: [{ name: 'Semifinales', matches: [match(0, 1, { winner: 0, challengeId: 'semi0001' }), match(2, 3, { challengeId: 'semi0002' })] }, { name: 'Final', matches: [match(0, null)] }] });
  await page.frame(decided);
  await settle();
  expect(page.elsewhere()).toBe('/b/semi0002');
});

test('between matches the banner counts down with the server clock, and says the draw is on while it lasts', async () => {
  signIn();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  const serverNow = Date.now() + 60_000;
  const page = await mountTournament(running({ current: null, nextAt: serverNow + 5000, serverNow, drawAt: serverNow - 10_000 }));
  await settleTimers();
  const next = () => page.main.querySelector('.tour-live .tour-next')?.textContent;
  expect(next()).toBe('Siguiente pelea en 5s');
  expect(page.main.querySelector('.tour-live .muted.small')?.textContent).toBe('0 de 3 peleas jugadas');
  await settleTimers(1250);
  expect(next()).toBe('Siguiente pelea en 4s');
  expect(page.main.querySelector('.bk-match.is-next .bk-status.is-next')?.textContent).toBe('Próxima');
  await page.frame(running({ current: null, nextAt: serverNow + 9000, serverNow, drawAt: serverNow - 1000 }));
  expect(next()).toBe(' Sorteando las llaves…');
});

test('a fresh draw spins the first-round names, lands them one by one, then settles into the bracket, deferring frames until it ends', async () => {
  signIn();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  const serverNow = Date.now();
  const drawn = running({ current: null, drawAt: serverNow, nextAt: serverNow + 8000, serverNow });
  const page = await mountTournament(drawn);
  await settleTimers();
  const firstRound = () => [...page.main.querySelectorAll<HTMLElement>('.bk-slot[data-round="0"]')];
  expect(firstRound().map((slot) => slot.className)).toEqual(['bk-slot is-drawing', 'bk-slot is-drawing', 'bk-slot is-drawing', 'bk-slot is-drawing']);
  expect(texts(page.main, '.bk-col:first-child .bk-status')).toEqual(['Próxima', 'Sorteando']);
  await settleTimers(DRAW_SPIN_TICK_MS);
  expect(['Ash', 'crubio ai', 'Misty', 'nora ai']).toContain(firstRound()[0].querySelector('.bk-name')?.textContent);
  await settleTimers(DRAW_SPIN_MS - DRAW_SPIN_TICK_MS);
  expect(firstRound().map((slot) => slot.className)).toEqual(['bk-slot is-you is-landed', 'bk-slot is-drawing', 'bk-slot is-drawing', 'bk-slot is-drawing']);
  await page.frame({ ...drawn, nextAt: serverNow + 7000 });
  await settleTimers(DRAW_STEP_MS);
  expect(firstRound()[1].className).toBe('bk-slot is-landed');
  await settleTimers(DRAW_LAND_MS);
  expect(firstRound()[0].className).toBe('bk-slot is-you');
  expect(page.main.querySelector('.tour-live .tour-next')?.textContent).toBe(' Sorteando las llaves…');
  await settleTimers(drawDuration(4));
  expect(firstRound().map((slot) => slot.className)).toEqual(['bk-slot is-you', 'bk-slot', 'bk-slot', 'bk-slot']);
  expect(texts(page.main, '.bk-col:first-child .bk-status')).toEqual(['Próxima', 'En espera']);
  expect(page.main.querySelector('.bk-col:first-child .bk-match')?.className).toBe('bk-match is-next is-mine');
});

test('back from a tournament match, the bracket marks the match just played and the seat it advanced to, and holds before following the next match', async () => {
  signIn();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  setCameFromMatch({ tournamentId: TOUR_ID, challengeId: 'semi0001' });
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(900);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
  const scrollTo = vi.fn();
  HTMLElement.prototype.scrollTo = scrollTo;
  const decided = running({ played: 1, current: { round: 0, index: 1, challengeId: 'semi0002' }, rounds: [{ name: 'Semifinales', matches: [match(0, 1, { winner: 0, challengeId: 'semi0001' }), match(2, 3, { challengeId: 'semi0002' })] }, { name: 'Final', matches: [match(0, null)] }] });
  const page = await mountTournament(decided);
  await settleTimers();
  expect(scrollTo.mock.contexts).toEqual([page.main.querySelector('.bracket-wrap')]);
  expect(scrollTo).toHaveBeenCalledWith({ left: 0, behavior: 'smooth' });
  expect(page.main.querySelector('.bk-match.just-played .bk-head')?.textContent).toBe('Pelea 1Ver pelea');
  expect(page.main.querySelector('.bk-col:nth-child(1) .bk-cell')?.className).toBe('bk-cell is-top is-decided is-your-path');
  expect(page.main.querySelector('.bk-slot.just-advanced')?.getAttribute('data-round')).toBe('1');
  expect(page.main.querySelector('.bk-slot.just-advanced')?.getAttribute('data-side')).toBe('seatA');
  expect(texts(page.main, '.bk-col:nth-child(1) .bk-slot .bk-mark')).toEqual(['✓', '✕', '', '']);
  await page.frame(decided);
  await settleTimers(BRACKET_HOLD_MS - 1);
  expect(page.elsewhere()).toBeNull();
  expect(page.main.querySelector('.bk-match.just-played')).not.toBeNull();
  await settleTimers(1);
  expect(page.elsewhere()).toBe('/b/semi0002');
  expect(scrollTo).toHaveBeenCalledTimes(1);
  delete (HTMLElement.prototype as Partial<HTMLElement>).scrollTo;
});

test('a handoff for another tournament is dropped on arrival and follows the live match without holding', async () => {
  signIn();
  setCameFromMatch({ tournamentId: 'other999', challengeId: 'semi0001' });
  const page = await mountTournament(running({ current: null }));
  expect(page.main.querySelector('.just-played, .just-advanced')).toBeNull();
  await page.frame(running());
  await settle();
  expect(page.elsewhere()).toBe('/b/semi0001');
});

test('a finished tournament crowns the champion once with confetti, and marks the trophy as advanced from the final', async () => {
  signIn();
  const animate = vi.fn();
  Element.prototype.animate = animate;
  setCameFromMatch({ tournamentId: TOUR_ID, challengeId: 'final001' });
  const won = finished({
    champion: 2,
    played: 3,
    rounds: [
      { name: 'Semifinales', matches: [match(0, 1, { winner: 0, challengeId: 'semi0001' }), match(2, 3, { winner: 2, coinFlip: true, challengeId: 'semi0002' })] },
      { name: 'Final', matches: [match(0, 2, { winner: 2, challengeId: 'final001' })] },
    ],
  });
  const page = await mountTournament(won);
  const card = page.main.querySelector<HTMLElement>('section.tour-live')!;
  expect(card.className).toBe('card tour-live is-champ has-confetti');
  expect(card.querySelector('h2')?.textContent).toBe(' ¡Misty gana el torneo!');
  expect(card.querySelector('p.muted')?.textContent).toBe('3 peleas jugadas.');
  expect(card.querySelectorAll('i.confetti').length).toBe(60);
  expect(animate).toHaveBeenCalledTimes(60);
  expect(page.main.querySelector('.tour-head .watch-control')).toBeNull();
  expect(page.main.querySelector('.bk-trophy')?.className).toBe('bk-trophy has-champ just-advanced');
  expect(page.main.querySelector('.bk-trophy')?.textContent).toBe('MMisty2 Ash');
  expect(page.main.querySelector('.bk-mark [data-tip="Empate: avanzó por sorteo"]')).not.toBeNull();
  await page.frame({ ...won, seats: won.seats.map((taken) => ({ ...taken, online: false })) });
  expect(animate).toHaveBeenCalledTimes(60);
  delete (Element.prototype as Partial<Element>).animate;
});

test('a visitor without a seat watches a running tournament: the page marks the body until it leaves', async () => {
  const page = await mountTournament(running({ host: false, you: null }));
  expect(document.body.dataset.watching).toBe('true');
  expect(page.main.querySelector('.tour-live a.btn')?.textContent).toBe(' Mirar la pelea');
  expect(page.main.querySelector('.bk-legend .lg-you')).toBeNull();
  page.view.unmount();
  expect(document.body.dataset.watching).toBeUndefined();
});

test('a closed or cut tournament shows only its banner', async () => {
  signIn();
  const page = await mountTournament(lobby({ status: 'cancelled' }));
  expect(page.main.querySelector('.card.banner h2')?.textContent).toBe('Torneo cerrado');
  expect(page.main.querySelector('.card.banner p')?.textContent).toBe('El dueño cerró el torneo antes de partir.');
  expect(page.main.querySelector('.tour-head')).toBeNull();
  await page.frame(running({ status: 'abandoned', current: null }));
  expect(page.main.querySelector('.card.banner h2')?.textContent).toBe('Este torneo se cortó');
  expect(page.main.querySelector('.card.banner p')?.textContent).toBe('El servidor se reinició a mitad del torneo.');
});

test('the chat dock fills from the tournament socket and posts through it', async () => {
  signIn();
  const page = await mountTournament(lobby());
  page.socket().open();
  page.socket().receive({ type: 'chatLog', messages: [{ id: 1, trainerId: 'u2', name: 'Misty', role: 'player', side: null, text: '¡Suerte!' }] });
  await settle();
  expect(texts(document, '.chat-dock .chat-list .chat-msg')).toEqual(['Misty: ¡Suerte!']);
  const input = document.querySelector<HTMLInputElement>('.chat-dock .chat-form input')!;
  input.value = 'Gracias';
  fireEvent.submit(input.form!);
  expect(page.socket().sent.at(-1)).toEqual({ type: 'chat', text: 'Gracias' });
});

test('leaving the page closes the socket, stops reconnecting and cancels the pending follow, and the chat dock goes with it', async () => {
  signIn();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  const serverNow = Date.now();
  const page = await mountTournament(running({ current: null, drawAt: serverNow, nextAt: serverNow + 8000, serverNow }));
  await settleTimers();
  await page.frame(running({ drawAt: serverNow, serverNow, current: { round: 0, index: 1, challengeId: 'semi0002' } }));
  page.socket().drop();
  expect(document.querySelector('.chat-dock')).not.toBeNull();
  page.view.unmount();
  expect(document.querySelector('.chat-dock')).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
  await settleTimers(60_000);
  expect(FakeSocket.opened.length).toBe(1);
});
