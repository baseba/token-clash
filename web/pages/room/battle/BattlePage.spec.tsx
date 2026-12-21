import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { music, notifier } from '../../../state/audio.ts';
import { forgetSession } from '../../../auth/session.ts';
import { toastState } from '../../../state/toast.ts';
import { ASH, challengeOf, countdownOf, FakeSocket, KEY, lobbyOf, mountBattle, ROOM, settle, settleTimers, signIn, stopFollowingLinks } from './battle.setup.tsx';

const texts = (root: ParentNode, selector: string) => [...root.querySelectorAll(selector)].map((element) => element.textContent);
const button = (root: ParentNode, label: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((element) => element.textContent?.trim() === label)!;
const banner = (main: HTMLElement) => ({ title: main.querySelector('.card.banner h2')?.textContent, text: main.querySelector('.card.banner p.muted')?.textContent, link: main.querySelector('.card.banner a.btn')?.textContent });

beforeEach(() => {
  forgetSession();
  FakeSocket.opened = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.spyOn(music, 'play').mockImplementation(() => undefined);
  localStorage.clear();
});
afterEach(() => {
  stopFollowingLinks();
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('a battle that does not exist shows the loading screen, then says so with a way home and opens no socket', async () => {
  signIn();
  const page = await mountBattle(null);
  expect(banner(page.main)).toEqual({ title: 'No encontré esa batalla', text: 'No encontrado', link: 'Ir al inicio' });
  expect(page.main.querySelector('.card.banner a.btn')?.className).toBe('btn');
  expect(FakeSocket.opened).toEqual([]);
  expect(page.bar()).toBeNull();
});

test('a cancelled room tells its host and a visitor apart, and an expired or abandoned battle explains why, all without a socket', async () => {
  signIn();
  let page = await mountBattle(challengeOf({ status: 'cancelled' }));
  expect(banner(page.main)).toEqual({ title: 'Sala cerrada', text: 'Cerraste esta sala o entraste a otra pelea.', link: 'Ir al inicio' });
  cleanup();
  page = await mountBattle(challengeOf({ status: 'cancelled', host: { id: 'u9', name: 'Brock', avatar: null, frame: null } }));
  expect(banner(page.main)).toEqual({ title: 'Sala cerrada', text: 'Brock cerró la sala antes de que alguien entrara.', link: 'Buscar otra sala' });
  cleanup();
  page = await mountBattle(challengeOf({ status: 'expired' }));
  expect(banner(page.main)).toEqual({ title: 'Sala vencida', text: 'Pasaron 20 minutos sin que empezara la pelea, así que se cerró sola.', link: 'Buscar otra sala' });
  cleanup();
  page = await mountBattle(challengeOf({ status: 'abandoned' }));
  expect(banner(page.main)).toEqual({ title: 'Esta batalla se cortó', text: 'El servidor se reinició a mitad de la pelea. Busca rival de nuevo desde el inicio.', link: 'Ir al inicio' });
  expect(FakeSocket.opened).toEqual([]);
  expect(document.title).toBe('Ash desafía · Token Clash');
});

test('the host of a public room sees the invite, the mode, the waiting pulse and the team, and closing it deletes the room and goes home', async () => {
  signIn();
  const team = [{ ...ASH.roster[0], stats: { hp: 35, atk: 55, def: 40, satk: 50, sdef: 50, spd: 90 } }];
  const page = await mountBattle(challengeOf({ status: 'open', guest: null, hostTeam: team, hostTeamSize: 1 }), { [`DELETE /api/challenges/${ROOM}`]: () => ({}) });
  const card = page.main.querySelector(':scope > section.card')!;
  expect(card.querySelector('h1')?.textContent).toBe(' Tu sala está abierta');
  expect(card.querySelector('h1 .avatar-lg')).not.toBeNull();
  expect(card.querySelector('p.muted')?.textContent).toContain('Aparece en Salas abiertas del inicio');
  expect(card.querySelector('.invite-msg')?.textContent).toContain('Ash tiró el guante.');
  expect(card.querySelector('.invite-msg a')?.getAttribute('href')).toBe(`${location.origin}/b/${ROOM}`);
  expect(texts(card, '.row > *')).toEqual([' Batalla con tu equipo', ' Esperando rival…']);
  expect(texts(page.main, ':scope > section.card h2')).toEqual(['Tu equipo para esta pelea']);
  expect(page.main.querySelector('.mini-team .mon .badge')?.textContent).toBe('1');
  expect(page.main.querySelector('.mini-team .mon .stats')?.textContent).toContain('90VEL');
  page.room().open();
  expect(page.room().sent).toEqual([{ type: 'hello', room: ROOM, token: KEY }]);
  fireEvent.click(button(page.main, 'Cerrar sala'));
  await settle();
  expect(page.sent.at(-1)).toMatchObject({ path: `/api/challenges/${ROOM}`, method: 'DELETE' });
  expect(page.elsewhere()).toBe('/');
  expect(page.room().closed).toBe(true);
});

test('the host of a private random room sees the private copy and a dice team', async () => {
  signIn();
  const page = await mountBattle(challengeOf({ status: 'open', guest: null, visibility: 'private', mode: 'random', hostTeamSize: 6 }));
  expect(page.main.querySelector(':scope > section.card h1')?.textContent).toBe(' Tu sala privada está lista');
  expect(page.main.querySelector(':scope > section.card p.muted')?.textContent).toContain('No aparece en Salas abiertas');
  expect(texts(page.main, ':scope > section.card h2')).toEqual(['Tu equipo saldrá de los dados']);
  expect(texts(page.main, '.mini-team .mon-hidden .die.idle')).toEqual(['⚀', '⚁', '⚂', '⚃', '⚄', '⚅']);
  expect(page.main.querySelector('.mini-team .mon-hidden')?.getAttribute('aria-label')).toBe('Pokémon por sortear');
});

test('a guest sees the hidden host team and their own team, and accepting joins the room over a fresh socket', async () => {
  signIn({ ...ASH, id: 'u2', name: 'Misty' });
  const page = await mountBattle(challengeOf({ status: 'open', guest: null, hostTeamSize: 3 }), { [`POST /api/challenges/${ROOM}/accept`]: () => ({}) });
  expect(page.main.querySelector(':scope > section h1')?.textContent).toBe('Sala de Ash');
  expect(texts(page.main, '.vs > .card h2')).toEqual(['Equipo de Ash', 'Tu equipo']);
  expect(page.main.querySelectorAll('.vs .mon-hidden .ball')).toHaveLength(3);
  expect(page.main.querySelector('.vs > .card p.muted.small')?.textContent).toBe('No sabrás qué Pokémon trae hasta que los saque al combate.');
  expect(texts(page.main, '.vs > .card:last-child .mon .nm')).toEqual(['Charizard', 'Pikachu♂']);
  const first = page.room();
  first.open();
  fireEvent.click(button(page.main, 'Entrar a la sala'));
  await settle();
  expect(button(page.main, 'Entrar a la sala').disabled).toBe(true);
  expect(page.sent.at(-1)).toMatchObject({ path: `/api/challenges/${ROOM}/accept`, method: 'POST' });
  expect(first.closed).toBe(true);
  expect(FakeSocket.opened).toHaveLength(2);
});

test('a signed-out visitor to a private random room sees the dice and the import card instead of a team', async () => {
  const page = await mountBattle(challengeOf({ status: 'open', guest: null, visibility: 'private', mode: 'random', hostTeamSize: 6 }));
  expect(page.main.querySelector(':scope > section h1')?.textContent).toBe('Ash te desafía');
  expect(page.main.querySelector('.vs > .card p.muted.small')?.textContent).toBe('Nadie sabe qué le tocará hasta que rueden los dados.');
  expect(page.main.querySelector('.vs > .vs-mark')?.textContent).toBe('VS');
  expect(page.main.querySelector('.vs #tname')).not.toBeNull();
});

test('a full room shows both seats, toggles ready, and the guest leaves through the socket', async () => {
  signIn({ ...ASH, id: 'u2', name: 'Misty' });
  const page = await mountBattle(challengeOf());
  page.room().open();
  await page.receive(lobbyOf({ you: 1, players: lobbyOf().players.map((player, i) => ({ ...player, ready: i === 0 })) }));
  const lobby = page.main.querySelector('section.card.match.duel-lobby')!;
  expect(lobby.querySelector('h1')?.textContent).toBe('¡Sala completa!');
  expect(lobby.querySelector('p.muted')?.textContent).toBe('Cuando los dos aprieten «¡Estoy listo!» parte la cuenta regresiva.');
  expect([...lobby.querySelectorAll('.seats.seats-2 > .seat')].map((seat) => seat.className)).toEqual(['seat is-ready', 'seat is-you']);
  expect(lobby.querySelector('.match-caption')?.textContent).toBe('Falta que tú aprietes «¡Estoy listo!».');
  fireEvent.click(lobby.querySelector('.ready-btn')!);
  expect(page.room().sent.at(-1)).toEqual({ type: 'set-ready', ready: true });
  fireEvent.click(button(lobby, 'Salir de la sala'));
  await settle();
  expect(page.room().sent.at(-1)).toEqual({ type: 'leave' });
  expect(page.elsewhere()).toBe('/');
});

test('a room frame this client does not know yet is ignored and the room keeps going', async () => {
  signIn();
  const page = await mountBattle(challengeOf());
  page.room().open();
  await page.receive(lobbyOf());
  await page.receive({ type: 'somethingNew', you: 0 });
  await page.receive({ type: 'rematch', you: 0, players: lobbyOf().players });
  await page.receive({ type: 'lobby', you: 0 });
  expect(page.main.querySelector('section.card.match.duel-lobby h1')?.textContent).toBe('¡Sala completa!');
  await page.receive(countdownOf());
  expect(page.main.querySelector('section.card.match.duel-lobby')).toBeNull();
});

test('the host of a full room can close it and hears when the rival drops, and a watcher sees who is preparing', async () => {
  signIn();
  const page = await mountBattle(challengeOf(), { [`DELETE /api/challenges/${ROOM}`]: () => ({}) });
  page.room().open();
  await page.receive(lobbyOf({ players: lobbyOf().players.map((player, i) => ({ ...player, ready: false, online: i === 0 })) }));
  expect(page.main.querySelector('.duel-lobby .match-caption')?.textContent).toBe('Faltan los dos.');
  expect(page.main.querySelector('.duel-lobby p.muted.small')?.textContent).toBe('Tu rival se desconectó. Si no vuelve en 30 s, la sala se libera.');
  expect(button(page.main, 'Cerrar sala').className).toBe('btn danger');
  await page.receive(lobbyOf({ you: null }));
  expect(page.main.querySelector('.duel-lobby h1')?.textContent).toBe('Sala llena');
  expect(page.main.querySelector('.duel-lobby p.muted')?.textContent).toBe('Ash y Misty se están preparando. Puedes quedarte mirando.');
  expect(page.main.querySelector('.duel-lobby .match-caption')?.textContent).toBe('Esperando a Ash…');
  expect(page.main.querySelector('.duel-lobby .ready-btn')).toBeNull();
});

test('the duel lobby ready button re-enables when the socket is offline or a fresh lobby frame arrives unchanged', async () => {
  signIn();
  const page = await mountBattle(challengeOf());
  const ready = () => page.main.querySelector<HTMLButtonElement>('.duel-lobby .ready-btn')!;
  page.room().open();
  await page.receive(lobbyOf());
  page.room().readyState = 3;
  fireEvent.click(ready());
  await settle();
  expect(ready().disabled).toBe(false);
  page.room().readyState = 1;
  fireEvent.click(ready());
  await settle();
  expect(ready().disabled).toBe(true);
  await page.receive(lobbyOf());
  expect(ready().disabled).toBe(false);
});

test('the room bar sits before main, tags the player, toggles the menu with the button, outside clicks and Escape, and leaves no trace', async () => {
  signIn();
  const page = await mountBattle(challengeOf());
  expect(page.bar()?.hidden).toBe(true);
  page.room().open();
  await page.receive(lobbyOf());
  const bar = page.bar()!;
  expect(page.view.container.querySelector('header.top + .room-bar-slot > .room-bar')).toBe(bar);
  expect(bar.parentElement?.nextElementSibling).toBe(page.main);
  expect(bar.hidden).toBe(false);
  expect(bar.className).toBe('room-bar is-playing');
  expect(bar.querySelector('.room-bar-tag')?.textContent).toBe(' Tu pelea');
  expect(texts(bar, '.room-bar-text .who-pill')).toEqual(['AshRedTú', 'MistyMisty']);
  expect(bar.querySelector('.watch-control .watch-btn')).not.toBeNull();
  expect(document.body.classList.contains('in-room')).toBe(true);
  expect(document.body.dataset.watching).toBe('false');
  const menu = bar.querySelector<HTMLButtonElement>('.menu-btn')!;
  fireEvent.click(menu);
  await settle();
  expect(document.body.classList.contains('menu-open')).toBe(true);
  expect(menu.getAttribute('aria-expanded')).toBe('true');
  fireEvent.keyDown(document, { key: 'Escape' });
  await settle();
  expect(document.body.classList.contains('menu-open')).toBe(false);
  fireEvent.click(menu);
  await settle();
  fireEvent.click(page.main);
  await settle();
  expect(document.body.classList.contains('menu-open')).toBe(false);
  fireEvent.click(bar.querySelector('.watch-btn')!);
  expect(page.room().sent.at(-1)).toEqual({ type: 'watch', open: true });
  await page.receive({ type: 'watch', open: true });
  expect(bar.querySelector('.watch-btn.watch-on')?.textContent).toBe(' Espectadores habilitados');
  fireEvent.click(bar.querySelector('.watch-btn')!);
  expect(page.room().sent.at(-1)).toEqual({ type: 'watch', open: false });
  fireEvent.click(menu);
  await settle();
  page.navigate('/');
  await settle();
  expect(page.view.container.querySelector('.room-bar')).toBeNull();
  expect(document.body.classList.contains('in-room')).toBe(false);
  expect(document.body.classList.contains('menu-open')).toBe(false);
  expect(document.body.dataset.watching).toBeUndefined();
  expect(page.room().closed).toBe(true);
});

test('a watcher of a tournament match sees the round, the watching tag and the bracket link in the room bar', async () => {
  const page = await mountBattle(challengeOf({ tournament: { id: 'tour1234', size: 4, round: 'Semifinales', next: 'Final', final: false, number: 1, total: 3 } }), { 'GET /api/tournaments/tour1234': () => ({}) });
  page.room().open();
  await page.receive(lobbyOf({ you: null }));
  const bar = page.bar()!;
  expect(bar.className).toBe('room-bar is-watching');
  expect(bar.querySelector('.room-bar-tag')?.textContent).toBe(' Estás mirando');
  expect(bar.querySelector('.room-bar-text')?.textContent).toBe(' Semifinales · Pelea 1 de 3 · AshRedvsMistyMisty');
  expect(bar.querySelector('a.btn.sm')?.getAttribute('href')).toBe('/t/tour1234');
  expect(bar.querySelector('.watch-control')).toBeNull();
  expect(document.body.dataset.watching).toBe('true');
});

test('the chat dock appears with the first room frame, not before, and carries the chat both ways', async () => {
  signIn();
  const page = await mountBattle(challengeOf());
  page.room().open();
  await page.receive({ type: 'chatLog', messages: [{ id: 1, trainerId: 'u2', name: 'Misty', side: 1, text: 'hola' }] });
  expect(document.querySelector('body > .chat-dock')).toBeNull();
  await page.receive(lobbyOf());
  const dock = document.querySelector('body > .chat-dock')!;
  expect(texts(dock, '.chat-list .chat-msg .chat-text')).toEqual(['hola']);
  const input = dock.querySelector<HTMLInputElement>('.chat-form input')!;
  input.value = 'vamos';
  fireEvent.submit(dock.querySelector('.chat-form')!);
  expect(page.room().sent.at(-1)).toEqual({ type: 'chat', text: 'vamos' });
  await page.receive({ type: 'chat', message: { id: 2, trainerId: 'u2', name: 'Misty', side: 1, text: '¡suerte!' } });
  expect(texts(dock, '.chat-list .chat-msg .chat-text')).toEqual(['hola', '¡suerte!']);
  page.navigate('/');
  await settle();
  expect(document.querySelector('body > .chat-dock')).toBeNull();
});

test('room alerts ask the host when the room fills, when only they are missing, to pick and to play', async () => {
  signIn();
  const notify = vi.spyOn(notifier, 'notify').mockImplementation(() => undefined);
  const page = await mountBattle(challengeOf({ status: 'open', guest: null }));
  page.room().open();
  await page.receive(lobbyOf());
  expect(notify.mock.calls).toEqual([
    [`full:${ROOM}:1`, '¡Tu sala se llenó!', 'Misty entró a tu sala. Aprieta «¡Estoy listo!» para empezar.'],
    [`ready:${ROOM}:2`, 'Solo faltas tú', 'Misty está listo. Aprieta «¡Estoy listo!» para que parta la pelea.'],
  ]);
  await page.receive(lobbyOf());
  expect(notify).toHaveBeenCalledTimes(2);
});

test('a closed room tears down the room and says who closed it, and an expired one says it expired', async () => {
  signIn({ ...ASH, id: 'u2', name: 'Misty' });
  let page = await mountBattle(challengeOf());
  page.room().open();
  await page.receive(lobbyOf({ you: 1 }));
  await page.receive({ type: 'closed' });
  expect(banner(page.main)).toEqual({ title: 'Sala cerrada', text: 'Ash cerró la sala antes de que alguien entrara.', link: 'Buscar otra sala' });
  expect(page.view.container.querySelector('.room-bar')).toBeNull();
  expect(document.querySelector('body > .chat-dock')).toBeNull();
  expect(document.body.classList.contains('in-room')).toBe(false);
  expect(page.room().closed).toBe(true);
  cleanup();
  page = await mountBattle(challengeOf());
  page.room().open();
  await page.receive({ type: 'closed', reason: 'expired' });
  expect(banner(page.main).title).toBe('Sala vencida');
});

test('when the rival leaves, the host is told and the room reloads open, and a guest goes home', async () => {
  signIn();
  let calls = 0;
  const page = await mountBattle(null, { [`GET /api/challenges/${ROOM}`]: () => ({ challenge: challengeOf({ status: ++calls === 1 ? 'active' : 'open', guest: null }) }) });
  page.room().open();
  await page.receive(lobbyOf());
  const first = page.room();
  await page.receive({ type: 'reopened', host: true });
  await settle();
  expect(toastState().message).toBe('Tu rival salió de la sala. Sigue abierta para que entre otro.');
  expect(page.main.querySelector(':scope > section.card h1')?.textContent).toBe(' Tu sala está abierta');
  expect(first.closed).toBe(true);
  expect(FakeSocket.opened).toHaveLength(2);
  cleanup();
  signIn({ ...ASH, id: 'u2', name: 'Misty' });
  const guest = await mountBattle(challengeOf());
  guest.room().open();
  await guest.receive({ type: 'reopened', host: false });
  expect(guest.elsewhere()).toBe('/');
});

test('the countdown shows both players, ticks the seconds into the title, says go and restores the title when the prep starts', async () => {
  signIn();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  const page = await mountBattle(challengeOf());
  page.room().open();
  await page.receive(countdownOf());
  const card = page.main.querySelector('section.card.match')!;
  expect(card.querySelector('h1')?.textContent).toBe('¡Rival encontrado!');
  expect(card.querySelector<HTMLElement>('.match-late')?.hidden).toBe(true);
  expect(texts(card, '.match-player .match-name b')).toEqual(['Ash', 'Misty']);
  expect([...card.querySelectorAll('.match-player')].map((player) => player.className)).toEqual(['match-player side-0 is-you', 'match-player side-1']);
  expect(card.querySelector('.match-player .muted.small')?.textContent).toBe(' 120 Pokémon ·  3 shiny');
  expect(card.querySelector('.match-count')?.textContent).toBe('3');
  expect(card.querySelector('.match-caption')?.textContent).toBe('La preparación parte en…');
  expect(document.title).toBe('3… ¡Rival encontrado!');
  await settleTimers(2000);
  expect(card.querySelector('.match-count')?.textContent).toBe('1');
  await settleTimers(1000);
  expect(card.querySelector('.match-count')?.textContent).toBe('¡Ya!');
  expect(card.querySelector('.match-caption')?.textContent).toBe('¡A pelear!');
  expect(document.title).toBe('¡A pelear!');
  await page.receive(countdownOf({ waiting: ['crubio ai - difícil', 'Misty', 'Brock'] }));
  expect(card.querySelector('.match-count svg')).not.toBeNull();
  expect(card.querySelector('.match-caption')?.textContent).toBe('Esperando a crubio ai, Misty y 1 más…');
  await page.receive({ type: 'preview', you: 0, deadline: Date.now() + 60_000, preview: { mode: 'team', revealed: false, sides: [{ name: 'Ash', party: [], needed: 3, ready: false }, { name: 'Misty', party: [], needed: 3, ready: false }] } });
  expect(page.main.querySelector('section.card.match')).toBeNull();
  expect(document.title).toBe('Ash desafía · Token Clash');
});

test('a watcher arriving at a tournament countdown sees the next match header and no late notice', async () => {
  signIn({ ...ASH, id: 'u9', name: 'Brock' });
  const page = await mountBattle(challengeOf({ tournament: { id: 'tour1234', size: 4, round: 'Final', next: null, final: true, number: 3, total: 3 } }), { 'GET /api/tournaments/tour1234': () => ({}) });
  page.room().open();
  await page.receive(countdownOf({ you: null, tournament: { id: 'tour1234', size: 4, round: 'Final', next: null, final: true, number: 3, total: 3 } }));
  expect(page.main.querySelector('section.card.match h1')?.textContent).toBe(' Próxima pelea · Final');
  expect(page.main.querySelector('section.card.match .match-caption')?.textContent).toBe('Pelea 3 de 3 · parte en…');
  expect(page.main.querySelector<HTMLElement>('.match-late')?.hidden).toBe(true);
});
