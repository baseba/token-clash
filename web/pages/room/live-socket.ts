import { wsURL } from '../../api/client.ts';

const RETRY_BASE_MS = 500;
const RETRY_MAX_MS = 8000;
const OPEN = 1;

export interface LiveSocket {
  send: (message: object) => boolean;
  reconnect: () => void;
  stop: () => void;
}

const isMessage = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export function connectLive(hello: () => object, onMessage: (message: Record<string, unknown>) => void): LiveSocket {
  let socket: WebSocket | null = null;
  let closed = false;
  let retry = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;

  function connect() {
    if (closed) return;
    const opened = new WebSocket(wsURL());
    socket = opened;
    opened.onopen = () => {
      if (closed) return;
      retry = 0;
      opened.send(JSON.stringify(hello()));
    };
    opened.onmessage = (event: MessageEvent<string>) => {
      if (closed) return;
      const message: unknown = JSON.parse(event.data);
      if (isMessage(message)) onMessage(message);
    };
    opened.onclose = () => {
      if (closed) return;
      retry += 1;
      retryTimer = setTimeout(connect, Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** retry));
    };
  }

  function disconnect() {
    clearTimeout(retryTimer);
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
    reconnect() {
      disconnect();
      connect();
    },
    stop() {
      closed = true;
      removeEventListener('pagehide', leftPage);
      removeEventListener('pageshow', cameBack);
      disconnect();
    },
  };
}
