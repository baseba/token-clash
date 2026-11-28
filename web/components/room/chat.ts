import { createSignal, flush, untrack } from 'solid-js';
import { me } from '../../state/session.ts';

export const COOLDOWN_MS = 800;
const BOTTOM_SLACK_PX = 24;

export interface ChatMessage {
  id: number;
  trainerId: string;
  name: string;
  role?: 'player' | 'watcher';
  side: number | null;
  text: string;
  at?: number;
}

export type ChatSend = (message: { t: 'chat'; text: string }) => boolean;
export type ChatSubmit = 'sent' | 'skipped' | 'offline';

export const isMine = (message: ChatMessage): boolean => {
  const user = me();
  return Boolean(user) && message.trainerId === user!.id;
};

export const isWatcher = (message: ChatMessage): boolean => (message.role ?? (message.side == null ? 'watcher' : 'player')) === 'watcher';

export type ChatStore = ReturnType<typeof createChatStore>;

export function createChatStore(send: ChatSend) {
  const [messages, setMessages] = createSignal<ChatMessage[]>([]);
  const seen = new Set<number>();
  const listeners = new Set<(message: ChatMessage) => void>();
  let lastSent = 0;
  let list: HTMLElement | null = null;

  const scrollToEnd = () => {
    if (list) list.scrollTop = list.scrollHeight;
  };

  function show(incoming: ChatMessage[]): ChatMessage[] {
    const fresh = incoming.filter((message) => !seen.has(message.id));
    if (!fresh.length) return [];
    fresh.forEach((message) => seen.add(message.id));
    const atBottom = !list || list.scrollHeight - list.scrollTop - list.clientHeight < BOTTOM_SLACK_PX;
    setMessages((shown) => [...shown, ...fresh]);
    flush();
    if (atBottom || untrack(() => fresh.some(isMine))) scrollToEnd();
    return fresh;
  }

  return {
    messages,
    load(incoming: ChatMessage[]) {
      show(incoming);
    },
    add(message: ChatMessage) {
      const fresh = show([message]);
      if (fresh.length && !untrack(() => isMine(message))) listeners.forEach((listener) => listener(message));
    },
    submit(text: string): ChatSubmit {
      const trimmed = text.trim();
      if (!trimmed || Date.now() - lastSent < COOLDOWN_MS) return 'skipped';
      if (!send({ t: 'chat', text: trimmed })) return 'offline';
      lastSent = Date.now();
      return 'sent';
    },
    onNew(listener: (message: ChatMessage) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    attachList(element: HTMLElement | null) {
      list = element;
    },
    scrollToEnd,
  };
}
