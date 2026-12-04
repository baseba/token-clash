import { createSignal, For, Match, onCleanup, onSettled, Show, Switch, untrack } from 'solid-js';
import { useLocation, useNavigate, useParams } from '@solidjs/router';
import { me, token } from '../../auth/session.ts';
import { AI_LABEL, AI_ORDER, FORMAT_PICKS, PARTY_SIZE, TURN_SECONDS, type AiLevel } from '../../lib/battle.ts';
import { toast } from '../../state/toast.ts';
import { Glyph } from '../../ui/Glyph.tsx';
import { loadingTextFor } from '../../ui/LoadingScreen.tsx';
import { SignedIn } from '../home/SignedIn.tsx';
import { connectLive, type LiveSocket } from '../room/live-socket.ts';
import { battlePath } from '../room/battle/battle.ts';
import { Banner } from '../room/battle/Banners.tsx';

type PartyState = { kind: 'gathering' } | { kind: 'searching'; waitedMs: number } | { kind: 'matched'; room: string } | { kind: 'closed' };

type QueueFrame = { type: 'party'; party: { id: string; state: PartyState } } | { type: 'gone'; reason?: string } | { type: 'foreign' } | { type: 'party-refused'; action: 'search' | 'stop' | 'ai'; error: string } | { type: 'error'; error: string };

type Queue = { stage: 'connecting' } | { stage: 'searching'; since: number } | { stage: 'paused' } | { stage: 'leaving' } | { stage: 'gone'; reason: string | null } | { stage: 'foreign' };

const TICK_MS = 1000;
const LEAVE_FALLBACK_MS = 2_000;
const OFFLINE = 'Sin conexión: espera un momento y vuelve a intentar.';

const elapsed = (ms: number): string => {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

const doublesLevels = (offered: readonly string[]): AiLevel[] => AI_ORDER.filter((level) => level !== 'skynet' && offered.includes(level));

function AiPicker(props: { asking: boolean; play: (level: AiLevel) => void }) {
  const levels = () => doublesLevels(me()?.aiLevels ?? []);
  const [level, setLevel] = createSignal<AiLevel>('mid');
  return (
    <section class="card">
      <h2>
        <Glyph name="robot" /> ¿Nadie aparece?
      </h2>
      <p class="muted small">Juega dobles contra la IA ahora mismo. Sales de la cola y peleas con tu equipo.</p>
      <div class="segmented" role="group" aria-label="Dificultad de la IA">
        <For each={levels()}>
          {(shown) => (
            <button type="button" class="seg-item" aria-pressed={shown === level() ? 'true' : 'false'} onClick={() => setLevel(shown)}>
              {AI_LABEL[shown]}
            </button>
          )}
        </For>
      </div>
      <div class="row">
        <button type="button" class="btn primary" disabled={props.asking} onClick={() => props.play(level())}>
          <Glyph name="robot" /> {`Jugar contra la IA · ${AI_LABEL[level()]}`}
        </button>
      </div>
    </section>
  );
}

function QueueRoom(props: { id: string }) {
  const navigate = useNavigate();
  const id = untrack(() => props.id);
  document.title = 'Solocola · Token Clash';
  const [queue, setQueue] = createSignal<Queue>({ stage: 'connecting' });
  const [clock, setClock] = createSignal(Date.now());
  const [asking, setAsking] = createSignal(false);
  const [autoSearch, setAutoSearch] = createSignal(true);
  const ticking = setInterval(() => setClock(Date.now()), TICK_MS);
  let socket: LiveSocket | null = null;
  let leaveFallback: ReturnType<typeof setTimeout> | undefined;
  const send = (message: object): boolean => socket?.send(message) ?? false;
  const isLeaving = () => queue().stage === 'leaving';

  const goHome = () => {
    clearTimeout(leaveFallback);
    socket?.stop();
    navigate('/');
  };

  const show = (state: PartyState) => {
    const leaving = queue().stage === 'leaving';
    switch (state.kind) {
      case 'gathering':
        if (leaving) goHome();
        else if (autoSearch()) send({ type: 'party-search' });
        else setQueue({ stage: 'paused' });
        return;
      case 'searching':
        if (!leaving) setQueue({ stage: 'searching', since: Date.now() - state.waitedMs });
        return;
      case 'matched':
        clearTimeout(leaveFallback);
        socket?.stop();
        navigate(battlePath(state.room), { replace: true });
        return;
      case 'closed':
        if (leaving) return goHome();
        socket?.stop();
        setQueue({ stage: 'gone', reason: null });
        return;
    }
  };

  const refused = (action: 'search' | 'stop' | 'ai') => {
    switch (action) {
      case 'ai':
        setAsking(false);
        return;
      case 'search':
        setAutoSearch(false);
        return;
      case 'stop':
        return;
    }
  };

  const receive = (frame: QueueFrame) => {
    switch (frame.type) {
      case 'party':
        if (frame.party.state.kind !== 'matched') setAsking(false);
        show(frame.party.state);
        return;
      case 'gone':
        socket?.stop();
        setQueue({ stage: 'gone', reason: frame.reason ?? null });
        return;
      case 'foreign':
        socket?.stop();
        setQueue({ stage: 'foreign' });
        return;
      case 'party-refused':
        refused(frame.action);
        toast(frame.error);
        return;
      case 'error':
        toast(frame.error);
        return;
    }
  };

  const playAgainstAi = (level: AiLevel) => {
    if (isLeaving()) return;
    if (send({ type: 'party-ai', level })) setAsking(true);
    else toast(OFFLINE);
  };

  const searchAgain = () => {
    if (send({ type: 'party-search' })) setAutoSearch(true);
    else toast(OFFLINE);
  };

  const cancel = () => {
    if (isLeaving()) return;
    if (!send({ type: 'party-stop' })) return goHome();
    setQueue({ stage: 'leaving' });
    leaveFallback = setTimeout(goHome, LEAVE_FALLBACK_MS);
  };

  const gone = () => {
    const current = queue();
    return current.stage === 'gone' ? current : null;
  };

  const searching = () => {
    const current = queue();
    return current.stage === 'searching' ? current : null;
  };

  onSettled(() => {
    socket = connectLive(() => ({ type: 'party', id, token: token() }), (message) => receive(message as QueueFrame));
  });

  onCleanup(() => {
    clearInterval(ticking);
    clearTimeout(leaveFallback);
    socket?.stop();
  });

  return (
    <Switch>
      <Match when={gone()}>
        {(shown) => (
          <Show when={shown().reason} fallback={<Banner title="Esta cola ya no existe" text="Se cerró porque abriste otra o porque pasó un rato sin nadie esperando en ella." action="Buscar de nuevo" />}>
            {(reason) => <Banner title="Saliste de la cola" text={reason()} action="Ir al inicio" />}
          </Show>
        )}
      </Match>
      <Match when={queue().stage === 'foreign'}>
        <Banner title="Esta cola es de otro jugador" text="Cada uno busca rival desde su propia cola. Abre la tuya desde Nueva batalla." action="Ir al inicio" />
      </Match>
      <Match when={true}>
        <section class="card queue-card">
          <h1>
            <Glyph name="swords" /> Solocola · Dobles
          </h1>
          <p class="muted">{`Te emparejamos con el próximo jugador que busque dobles. Cada uno elige ${FORMAT_PICKS.doubles} de sus ${PARTY_SIZE}, los 2 primeros salen juntos y cada turno mandas a los dos (${TURN_SECONDS.doubles} s).`}</p>
          <div class="row">
            <Switch fallback={<span class="muted pulse">Conectando…</span>}>
              <Match when={searching()}>
                {(shown) => (
                  <span class="muted pulse" role="status">
                    <Glyph name="hourglass" /> {`Buscando rival… ${elapsed(clock() - shown().since)}`}
                  </span>
                )}
              </Match>
              <Match when={queue().stage === 'leaving'}>
                <span class="muted pulse" role="status">
                  Saliendo de la cola…
                </span>
              </Match>
              <Match when={queue().stage === 'paused'}>
                <span class="muted" role="status">
                  Búsqueda detenida.
                </span>
                <button type="button" class="btn" onClick={searchAgain}>
                  <Glyph name="swords" /> Buscar de nuevo
                </button>
              </Match>
            </Switch>
          </div>
        </section>
        <AiPicker asking={asking() || isLeaving()} play={playAgainstAi} />
        <section>
          <button type="button" class="btn danger" disabled={isLeaving()} onClick={cancel}>
            Cancelar
          </button>
        </section>
      </Match>
    </Switch>
  );
}

export function QueuePage() {
  const params = useParams<{ id: string }>();
  const location = useLocation();
  return (
    <SignedIn loadingText={loadingTextFor(location.pathname)}>
      <Show when={params.id} keyed>
        {(id) => <QueueRoom id={id} />}
      </Show>
    </SignedIn>
  );
}
