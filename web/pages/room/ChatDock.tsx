import { createSignal, For, flush, onCleanup, Show, untrack } from 'solid-js';
import { Portal } from '@solidjs/web';
import { me } from '../../auth/session.ts';
import { storage } from '../../state/storage.ts';
import { toast } from '../../state/toast.ts';
import { isPhone } from '../../auth/PhoneSaveNote.tsx';
import { Glyph } from '../../ui/Glyph.tsx';
import { isMine, isWatcher, type ChatMessage, type ChatStore } from './chat.ts';

export const CHAT_OPEN_KEY = 'tc_chat_open';
export const PEEK_LIMIT = 4;
const PEEK_LIFE = 'chat-peek-life';

interface Peek {
  key: number;
  message: ChatMessage;
  leftSide: number | null | undefined;
}

function ChatLine(props: { message: ChatMessage; onAnimationEnd?: (event: AnimationEvent) => void }) {
  const watcher = () => isWatcher(props.message);
  return (
    <p
      class={`chat-msg${watcher() ? ' watcher' : ''}${props.message.side != null ? ` side-${props.message.side}` : ''}${isMine(props.message) ? ' mine' : ''}`}
      onAnimationEnd={(event) => props.onAnimationEnd?.(event)}
    >
      <b class="chat-name" title={watcher() ? 'Espectador' : 'Jugador'}>
        <Show when={watcher()} fallback={`${props.message.name}:`}>
          <Glyph name="eye" />
          {` ${props.message.name}:`}
        </Show>
      </b>{' '}
      <span class="chat-text">{props.message.text}</span>
    </p>
  );
}

function ChatForm(props: { chat: ChatStore }) {
  let input!: HTMLInputElement;
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    const result = props.chat.submit(input.value);
    if (result === 'offline') return toast('Sin conexión: espera un momento y vuelve a enviar.');
    if (result === 'sent') input.value = '';
  };
  return (
    <form class="chat-form" onSubmit={submit}>
      <input ref={input} type="text" maxlength={200} placeholder="Escribe algo…" aria-label="Mensaje para el chat" autocomplete="off" />
      <button class="btn sm" type="submit">
        Enviar
      </button>
    </form>
  );
}

function ChatPanel(props: { chat: ChatStore; leftSide?: number | null; onClose: () => void }) {
  onCleanup(() => props.chat.attachList(null));
  return (
    <section class="card chat" aria-label="Chat" data-left={props.leftSide ?? undefined}>
      <button class="chat-close" type="button" aria-label="Cerrar chat" onClick={() => props.onClose()}>
        ✕
      </button>
      <h3 class="chat-title">
        <Glyph name="chat" /> Chat
      </h3>
      <div ref={(element) => props.chat.attachList(element)} class="chat-list" role="log" aria-live="polite" aria-label="Mensajes del chat">
        <For each={props.chat.messages()} fallback={<p class="chat-empty muted small">Nadie ha escrito todavía.</p>}>
          {(message) => <ChatLine message={message} />}
        </For>
      </div>
      <Show when={me()} fallback={<p class="chat-login muted small">Importa tu save para escribir en el chat.</p>}>
        <ChatForm chat={props.chat} />
      </Show>
    </section>
  );
}

export function ChatDock(props: { chat: ChatStore; leftSide?: number | null }) {
  const [open, setOpenState] = createSignal(storage.getItem(CHAT_OPEN_KEY) === '1' && !isPhone());
  const [unread, setUnread] = createSignal(0);
  const [peeks, setPeeks] = createSignal<Peek[]>([]);
  let peekKey = 0;

  const setOpen = (value: boolean) => {
    setOpenState(value);
    storage.setItem(CHAT_OPEN_KEY, value ? '1' : '0');
    if (!value) return;
    setPeeks([]);
    setUnread(0);
    flush();
    props.chat.scrollToEnd();
  };

  const dropPeek = (key: number) => setPeeks((shown) => shown.filter((peek) => peek.key !== key));

  onCleanup(
    props.chat.onNew((message) => {
      if (untrack(open)) return;
      setUnread((count) => count + 1);
      const leftSide = untrack(() => props.leftSide);
      setPeeks((shown) => [...shown, { key: ++peekKey, message, leftSide }].slice(-PEEK_LIMIT));
    }),
  );

  return (
    <Portal>
      <div class={`chat-dock${open() ? '' : ' collapsed'}`} onClick={(event) => event.target === event.currentTarget && setOpen(false)}>
        <ChatPanel chat={props.chat} leftSide={props.leftSide} onClose={() => setOpen(false)} />
        <div class="chat-peeks" aria-hidden="true">
          <For each={peeks()}>
            {(peek) => (
              <button class="chat-peek" type="button" tabindex="-1" data-left={peek.leftSide ?? undefined} onClick={() => setOpen(true)}>
                <ChatLine message={peek.message} onAnimationEnd={(event) => event.animationName === PEEK_LIFE && dropPeek(peek.key)} />
              </button>
            )}
          </For>
        </div>
        <button class="chat-dock-toggle" type="button" aria-expanded={open() ? 'true' : 'false'} aria-label="Chat" onClick={() => setOpen(!open())}>
          <Glyph name="chat" />
          <span class="chat-dock-label"> Chat</span>
          <span class="chat-badge" hidden={open() || !unread()}>
            {String(unread())}
          </span>
        </button>
      </div>
    </Portal>
  );
}
