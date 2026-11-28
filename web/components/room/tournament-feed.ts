import { wsURL } from '../../api/client.ts';
import { token } from '../../state/session.ts';
import { toast } from '../../state/toast.ts';
import type { ChatMessage } from './chat.ts';

const RETRY_BASE_MS = 500;
const RETRY_MAX_MS = 8000;
const OPEN = 1;

export interface TournamentFeedHandlers<Tournament> {
  onTournament: (tournament: Tournament) => void;
  onWatch?: (open: boolean) => void;
  onChatLog?: (messages: ChatMessage[]) => void;
  onChat?: (message: ChatMessage) => void;
}

export interface TournamentFeed {
  send: (message: object) => boolean;
  stop: () => void;
}

export function connectTournamentFeed<Tournament>(id: string, handlers: TournamentFeedHandlers<Tournament>): TournamentFeed {
  let socket: WebSocket | null = null;
  let closed = false;
  let retry = 0;
  let reconnect: ReturnType<typeof setTimeout> | undefined;

  const receive = (event: MessageEvent<string>) => {
    if (closed) return;
    const message = JSON.parse(event.data);
    if (message.t === 'tour') handlers.onTournament(message.tournament);
    else if (message.t === 'watch') handlers.onWatch?.(message.open);
    else if (message.t === 'chatLog') handlers.onChatLog?.(message.messages);
    else if (message.t === 'chat') handlers.onChat?.(message.message);
    else if (message.t === 'error') toast(message.error);
  };

  function connect() {
    if (closed) return;
    const opened = new WebSocket(wsURL());
    socket = opened;
    opened.onopen = () => {
      if (closed) return;
      retry = 0;
      opened.send(JSON.stringify({ t: 'tour', id, token: token() }));
    };
    opened.onmessage = receive;
    opened.onclose = () => {
      if (closed) return;
      retry += 1;
      reconnect = setTimeout(connect, Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** retry));
    };
  }

  function disconnect() {
    clearTimeout(reconnect);
    if (!socket) return;
    socket.onopen = null;
    socket.onmessage = null;
    socket.onclose = null;
    socket.close();
    socket = null;
  }

  const leftPage = () => disconnect();
  const cameBack = (event: PageTransitionEvent) => {
    if (!event.persisted || closed) return;
    retry = 0;
    connect();
  };
  addEventListener('pagehide', leftPage);
  addEventListener('pageshow', cameBack);
  connect();

  return {
    send(message) {
      if (socket?.readyState !== OPEN) return false;
      socket.send(JSON.stringify(message));
      return true;
    },
    stop() {
      closed = true;
      removeEventListener('pagehide', leftPage);
      removeEventListener('pageshow', cameBack);
      disconnect();
    },
  };
}
