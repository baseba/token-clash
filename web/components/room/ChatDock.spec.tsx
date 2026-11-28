import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { trainer } from '../../pages/home/home.setup.tsx';
import { forgetSession, rememberSession, setMe } from '../../state/session.ts';
import { toastState } from '../../state/toast.ts';
import { CHAT_OPEN_KEY, ChatDock, PEEK_LIMIT } from './ChatDock.tsx';
import { COOLDOWN_MS, createChatStore, type ChatMessage } from './chat.ts';

const message = (id: number, extra: Partial<ChatMessage> = {}): ChatMessage => ({ id, trainerId: 'u2', name: 'Misty', role: 'player', side: 1, text: `Hola ${id}`, ...extra });

beforeEach(() => {
  forgetSession();
  localStorage.clear();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function mountDock(options: { online?: boolean; leftSide?: number | null } = {}) {
  const sent: unknown[] = [];
  const chat = createChatStore((outgoing) => {
    if (options.online === false) return false;
    sent.push(outgoing);
    return true;
  });
  const view = render(() => <ChatDock chat={chat} leftSide={options.leftSide} />);
  const dock = document.querySelector<HTMLElement>('body > .chat-dock')!;
  const toggle = dock.querySelector<HTMLButtonElement>('.chat-dock-toggle')!;
  const badge = dock.querySelector<HTMLElement>('.chat-badge')!;
  const lines = () => [...dock.querySelectorAll<HTMLElement>('.chat-list .chat-msg')];
  const peeks = () => [...dock.querySelectorAll<HTMLElement>('.chat-peeks .chat-peek')];
  const add = (incoming: ChatMessage) => {
    chat.add(incoming);
    flush();
  };
  return { view, chat, sent, dock, toggle, badge, lines, peeks, add };
}

function signIn() {
  rememberSession('abcdefghijklmnopqrstuvwxyz012345');
  setMe(trainer());
}

test('the dock lives in the body, starts collapsed, and shows the empty chat with its close button and the sign-in notice', () => {
  const { view, dock, toggle, badge } = mountDock();
  expect(view.container.querySelector('.chat-dock')).toBeNull();
  expect(dock.className).toBe('chat-dock collapsed');
  expect([...dock.children].map((child) => child.className)).toEqual(['card chat', 'chat-peeks', 'chat-dock-toggle']);
  const card = dock.querySelector('section.card.chat')!;
  expect([card.getAttribute('aria-label'), card.firstElementChild?.className, card.firstElementChild?.getAttribute('aria-label')]).toEqual(['Chat', 'chat-close', 'Cerrar chat']);
  expect(card.querySelector('.chat-title')?.textContent).toBe(' Chat');
  const list = card.querySelector('.chat-list')!;
  expect([list.getAttribute('role'), list.getAttribute('aria-live'), list.textContent]).toEqual(['log', 'polite', 'Nadie ha escrito todavía.']);
  expect(card.querySelector('.chat-login')?.textContent).toBe('Importa tu save para escribir en el chat.');
  expect(card.querySelector('form')).toBeNull();
  expect([toggle.getAttribute('aria-expanded'), toggle.textContent, badge.hidden]).toEqual(['false', ' Chat0', true]);
  view.unmount();
  expect(document.querySelector('.chat-dock')).toBeNull();
});

test('the open state is remembered between visits, but a phone always starts collapsed', () => {
  const first = mountDock();
  fireEvent.click(first.toggle);
  flush();
  expect([first.dock.className, first.toggle.getAttribute('aria-expanded'), localStorage.getItem(CHAT_OPEN_KEY)]).toEqual(['chat-dock', 'true', '1']);
  first.view.unmount();
  expect(mountDock().dock.className).toBe('chat-dock');
  cleanup();
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 640px)' }));
  const phone = mountDock();
  expect(phone.dock.className).toBe('chat-dock collapsed');
  fireEvent.click(phone.dock.querySelector('.chat-close')!);
  flush();
  expect(localStorage.getItem(CHAT_OPEN_KEY)).toBe('0');
});

test('a click on the backdrop closes the dock, a click inside the chat does not', () => {
  localStorage.setItem(CHAT_OPEN_KEY, '1');
  const { dock } = mountDock();
  fireEvent.click(dock.querySelector('.chat-title')!);
  flush();
  expect(dock.className).toBe('chat-dock');
  fireEvent.click(dock);
  flush();
  expect(dock.className).toBe('chat-dock collapsed');
});

test('messages arrive once each, with the watcher, side and own-message marks', () => {
  signIn();
  const { chat, lines } = mountDock({ leftSide: 0 });
  chat.load([message(1), message(2, { trainerId: 'u1', name: 'Ash', side: 0 }), message(3, { role: 'watcher', side: null, name: 'Brock' })]);
  chat.load([message(1), message(2)]);
  flush();
  expect(lines().map((line) => [line.className, line.textContent, line.querySelector('.chat-name')?.getAttribute('title')])).toEqual([
    ['chat-msg side-1', 'Misty: Hola 1', 'Jugador'],
    ['chat-msg side-0 mine', 'Ash: Hola 2', 'Jugador'],
    ['chat-msg watcher', ' Brock: Hola 3', 'Espectador'],
  ]);
  expect(lines()[2].querySelector('.chat-name svg.g-eye')).not.toBeNull();
  expect(document.querySelector('.chat-dock .card.chat')?.getAttribute('data-left')).toBe('0');
});

test('while collapsed, messages from others count as unread and float up as peeks, at most four, each gone when its life ends', () => {
  signIn();
  const { add, badge, peeks, toggle, dock } = mountDock({ leftSide: 1 });
  add(message(1, { trainerId: 'u1', name: 'Ash' }));
  expect(badge.hidden).toBe(true);
  for (let id = 2; id <= 7; id++) add(message(id));
  expect([badge.hidden, badge.textContent]).toEqual([false, '6']);
  expect(peeks().length).toBe(PEEK_LIMIT);
  expect(peeks().map((peek) => peek.textContent)).toEqual(['Misty: Hola 4', 'Misty: Hola 5', 'Misty: Hola 6', 'Misty: Hola 7']);
  expect([peeks()[0].getAttribute('data-left'), peeks()[0].getAttribute('tabindex')]).toEqual(['1', '-1']);
  const first = peeks()[0].querySelector('.chat-msg')!;
  fireEvent.animationEnd(first, { animationName: 'chat-peek-in' });
  flush();
  expect(peeks().length).toBe(4);
  fireEvent(first, Object.assign(new Event('animationend', { bubbles: true }), { animationName: 'chat-peek-life' }));
  flush();
  expect(peeks().map((peek) => peek.textContent)).toEqual(['Misty: Hola 5', 'Misty: Hola 6', 'Misty: Hola 7']);
  fireEvent.click(peeks()[0]);
  flush();
  expect([dock.className, badge.hidden, peeks().length, toggle.getAttribute('aria-expanded')]).toEqual(['chat-dock', true, 0, 'true']);
  add(message(8));
  expect([badge.hidden, peeks().length]).toEqual([true, 0]);
});

test('sending trims the text, clears the box, waits out the cooldown, and warns when the connection is down', () => {
  signIn();
  vi.useFakeTimers({ toFake: ['Date'] });
  const { sent, dock } = mountDock();
  const input = dock.querySelector<HTMLInputElement>('.chat-form input')!;
  expect([input.maxLength, input.placeholder, input.getAttribute('aria-label'), input.autocomplete]).toEqual([200, 'Escribe algo…', 'Mensaje para el chat', 'off']);
  expect(dock.querySelector('.chat-form button[type="submit"]')?.textContent).toBe('Enviar');
  const send = (text: string) => {
    input.value = text;
    fireEvent.submit(input.form!);
  };
  send('   ');
  send('  hola  ');
  expect([sent, input.value]).toEqual([[{ t: 'chat', text: 'hola' }], '']);
  send('otra');
  expect([sent.length, input.value]).toEqual([1, 'otra']);
  vi.advanceTimersByTime(COOLDOWN_MS);
  send('otra');
  expect(sent).toEqual([{ t: 'chat', text: 'hola' }, { t: 'chat', text: 'otra' }]);
  cleanup();
  const offline = mountDock({ online: false });
  const box = offline.dock.querySelector<HTMLInputElement>('.chat-form input')!;
  box.value = 'hola';
  fireEvent.submit(box.form!);
  flush();
  expect([toastState().message, box.value]).toEqual(['Sin conexión: espera un momento y vuelve a enviar.', 'hola']);
});

test('the list follows new messages when it was at the bottom or the message is yours, and stays put while reading older ones', () => {
  signIn();
  const { chat, dock } = mountDock();
  const list = dock.querySelector<HTMLElement>('.chat-list')!;
  let height = 500;
  Object.defineProperty(list, 'scrollHeight', { get: () => height });
  Object.defineProperty(list, 'clientHeight', { get: () => 200 });
  list.scrollTop = 290;
  chat.add(message(1));
  expect(list.scrollTop).toBe(500);
  height = 700;
  list.scrollTop = 100;
  chat.add(message(2));
  expect(list.scrollTop).toBe(100);
  chat.add(message(3, { trainerId: 'u1' }));
  expect(list.scrollTop).toBe(700);
});
