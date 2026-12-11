import { createEffect, createSignal, For, Match, onCleanup, onSettled, Show, Switch, untrack } from 'solid-js';
import { useLocation, useNavigate, useParams } from '@solidjs/router';
import { me, token } from '../../auth/session.ts';
import { AI_LABEL, AI_ORDER, FORMAT_PICKS, QUEUE_SEARCH, PARTY_SIZE, TURN_SECONDS, type AiLevel, type BattleMode } from '../../lib/battle.ts';
import { toast } from '../../state/toast.ts';
import { Glyph } from '../../ui/Glyph.tsx';
import { loadingTextFor } from '../../ui/LoadingScreen.tsx';
import { SignedIn } from '../home/SignedIn.tsx';
import { connectLive, type LiveSocket } from '../room/live-socket.ts';
import { battlePath } from '../room/battle/battle.ts';
import { Banner } from '../room/battle/Banners.tsx';
import { trainerShort } from '../room/names.ts';
import { AiLevelPicker, freeSeatCount, leaderName, missingMembers, PartyInvite, TableSeats, type QueueParty } from './PartyCard.tsx';

type PartyState = { kind: 'gathering' } | { kind: 'searching'; waitedMs: number } | { kind: 'matched'; room: string } | { kind: 'closed' };

type QueueFrame =
  | { type: 'party'; party: QueueParty & { state: PartyState } }
  | { type: 'gone'; reason?: string }
  | { type: 'foreign' }
  | { type: 'refused'; error: string }
  | { type: 'moved'; party: string }
  | { type: 'party-refused'; action: 'search' | 'stop' | 'ai' | 'seat'; error: string }
  | { type: 'error'; error: string };

type Queue =
  | { stage: 'connecting' }
  | { stage: 'gathering'; party: QueueParty }
  | { stage: 'searching'; party: QueueParty; since: number }
  | { stage: 'paused'; party: QueueParty }
  | { stage: 'leaving'; party: QueueParty | null }
  | { stage: 'gone'; reason: string | null; wasPartner: boolean }
  | { stage: 'disbanded'; leader: string }
  | { stage: 'foreign' }
  | { stage: 'refused'; error: string };

const TICK_MS = 1000;
const LEAVE_FALLBACK_MS = 2_000;
const OFFLINE = 'Sin conexión: espera un momento y vuelve a intentar.';

const elapsed = (ms: number): string => {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

const doublesLevels = (offered: readonly string[]): AiLevel[] => AI_ORDER.filter((level) => level !== 'skynet' && offered.includes(level));

const AI_NOTE = 'Juega dobles contra la IA ahora mismo. Sales de la cola y peleas con tu equipo.';

const heading = (format: QueueParty['format'], mode: BattleMode): string => {
  if (format === 'duo') return mode === 'random' ? ' Sala 2 vs 2 · Aleatoria' : ' Sala 2 vs 2 · Con tu equipo';
  return mode === 'random' ? ' Solocola · Dobles aleatorios' : ' Solocola · Dobles';
};

const INTROS: Record<QueueParty['format'], string> = {
  doubles: `Te emparejamos con el próximo jugador que busque dobles. Cada uno elige ${FORMAT_PICKS.doubles} de sus ${PARTY_SIZE}, los 2 primeros salen juntos y cada turno mandas a los dos (${TURN_SECONDS.doubles} s).`,
  duo: `Dos parejas, cuatro jugadores. Cada uno elige ${FORMAT_PICKS.duo} de sus ${PARTY_SIZE} y manda a uno de los dos Pokémon de su lado (${TURN_SECONDS.duo} s). La batalla parte sola cuando los cuatro asientos están ocupados.`,
};

const searchingNote = (party: QueueParty | null): string => {
  if (!party?.searching) return '';
  return party.searching === 1 ? ' · 1 jugador más buscando' : ` · ${party.searching} jugadores más buscando`;
};

function AiPicker(props: { asking: boolean; play: (level: AiLevel) => void }) {
  const levels = () => doublesLevels(me()?.aiLevels ?? []);
  const [level, setLevel] = createSignal<AiLevel>('mid');
  return (
    <section class="card">
      <h2>
        <Glyph name="robot" /> ¿Nadie aparece?
      </h2>
      <p class="muted small">{AI_NOTE}</p>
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

function QueueRoom(props: { id: string; format: QueueParty['format'] }) {
  const navigate = useNavigate();
  const id = untrack(() => props.id);
  const [queue, setQueue] = createSignal<Queue>({ stage: 'connecting' });
  const party = (): QueueParty | null => {
    const current = queue();
    return 'party' in current ? current.party : null;
  };
  const format = () => party()?.format ?? props.format;
  const you = () => me()?.id ?? null;
  const leads = () => party()?.leaderId === you();
  const mode = (): BattleMode => party()?.mode ?? 'team';
  createEffect(format, (shown) => {
    document.title = `${shown === 'duo' ? 'Sala 2 vs 2' : 'Solocola'} · Token Clash`;
  });
  const [clock, setClock] = createSignal(Date.now());
  const [asking, setAsking] = createSignal(false);
  const [autoSearch, setAutoSearch] = createSignal(true);
  const [seatLevel, setSeatLevel] = createSignal<AiLevel>('mid');
  const ticking = setInterval(() => setClock(Date.now()), TICK_MS);
  let socket: LiveSocket | null = null;
  let leaveFallback: ReturnType<typeof setTimeout> | undefined;
  const send = (message: object): boolean => socket?.send(message) ?? false;
  const isLeaving = () => queue().stage === 'leaving';

  const stopListening = () => {
    clearTimeout(leaveFallback);
    socket?.stop();
  };

  const goHome = () => {
    stopListening();
    navigate('/');
  };

  const show = (shown: QueueParty, state: PartyState) => {
    const leaving = isLeaving();
    switch (state.kind) {
      case 'gathering':
        if (leaving) goHome();
        else if (shown.format === 'duo') {
          setQueue({ stage: 'gathering', party: shown });
          if (shown.matchmaking && shown.leaderId === you() && freeSeatCount(shown) > 0 && autoSearch()) {
            setAutoSearch(false);
            send({ type: 'party-search' });
          }
        } else if (autoSearch()) send({ type: 'party-search' });
        else setQueue({ stage: 'paused', party: shown });
        return;
      case 'searching':
        if (!leaving) setQueue({ stage: 'searching', party: shown, since: Date.now() - state.waitedMs });
        return;
      case 'matched':
        stopListening();
        navigate(battlePath(state.room), { replace: true });
        return;
      case 'closed':
        if (leaving) return goHome();
        stopListening();
        setQueue(shown.format === 'duo' && shown.leaderId !== you() ? { stage: 'disbanded', leader: leaderName(shown) } : { stage: 'gone', reason: null, wasPartner: false });
        return;
    }
  };

  const refused = (action: 'search' | 'stop' | 'ai' | 'seat') => {
    switch (action) {
      case 'ai':
        setAsking(false);
        return;
      case 'search':
        setAutoSearch(false);
        return;
      case 'stop':
      case 'seat':
        return;
    }
  };

  const receive = (frame: QueueFrame) => {
    switch (frame.type) {
      case 'party':
        if (frame.party.state.kind !== 'matched') setAsking(false);
        show(
          {
            id: frame.party.id,
            format: frame.party.format,
            mode: frame.party.mode ?? 'team',
            matchmaking: frame.party.matchmaking ?? false,
            leaderId: frame.party.leaderId,
            members: frame.party.members,
            seats: frame.party.seats ?? [],
            searching: frame.party.searching ?? 0,
          },
          frame.party.state,
        );
        return;
      case 'moved':
        stopListening();
        navigate(`/cola/${frame.party}${QUEUE_SEARCH.duo}`, { replace: true });
        return;
      case 'refused':
        stopListening();
        setQueue({ stage: 'refused', error: frame.error });
        return;
      case 'gone':
        stopListening();
        setQueue({ stage: 'gone', reason: frame.reason ?? null, wasPartner: !!duo() && !leads() });
        return;
      case 'foreign':
        stopListening();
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

  const stopSearch = () => {
    if (!send({ type: 'party-stop' })) toast(OFFLINE);
  };

  const seatAi = (seat: number) => {
    if (!send({ type: 'party-seat-ai', seat, level: seatLevel() })) toast(OFFLINE);
  };

  const freeSeat = (seat: number) => {
    if (!send({ type: 'party-seat-free', seat })) toast(OFFLINE);
  };

  const cancel = () => {
    if (isLeaving()) return;
    if (!send({ type: 'party-leave' })) return goHome();
    setQueue({ stage: 'leaving', party: party() });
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

  const disbanded = () => {
    const current = queue();
    return current.stage === 'disbanded' ? current : null;
  };

  const exitLabel = () => {
    if (format() !== 'duo') return 'Cancelar';
    if (leads()) return 'Cerrar la sala';
    return party() ? 'Salir de la sala' : 'Salir';
  };

  const refusedWith = () => {
    const current = queue();
    return current.stage === 'refused' ? current : null;
  };

  const duo = () => {
    const shown = party();
    return shown?.format === 'duo' ? shown : null;
  };

  const aiOffered = () => format() === 'doubles';
  const seatLevels = () => doublesLevels(me()?.aiLevels ?? []);
  const inviting = () => {
    const shown = duo();
    return shown && (queue().stage === 'gathering' || queue().stage === 'searching') && freeSeatCount(shown) > 0 ? shown : null;
  };

  onSettled(() => {
    socket = connectLive(() => ({ type: 'party', id, token: token() }), (message) => receive(message as QueueFrame));
  });

  onCleanup(() => {
    clearInterval(ticking);
    stopListening();
  });

  return (
    <Switch>
      <Match when={gone()}>
        {(shown) => (
          <Show when={shown().reason} fallback={<Banner title="Esta cola ya no existe" text="Se cerró porque abriste otra o porque pasó un rato sin nadie esperando en ella." action="Buscar de nuevo" />}>
            {(reason) => <Banner title={shown().wasPartner ? 'Ya no estás en esta sala' : 'Saliste de la cola'} text={reason()} action="Ir al inicio" />}
          </Show>
        )}
      </Match>
      <Match when={disbanded()}>
        {(shown) => <Banner title="Se cerró la sala" text={`${shown().leader} cerró la sala 2 vs 2. Pídele otra invitación o arma tu propia sala desde Nueva batalla.`} action="Ir al inicio" />}
      </Match>
      <Match when={queue().stage === 'foreign'}>
        <Banner title="Esta cola es de otro jugador" text="Cada uno busca rival desde su propia cola. Abre la tuya desde Nueva batalla." action="Ir al inicio" />
      </Match>
      <Match when={refusedWith()}>{(shown) => <Banner title="No puedes entrar a esta sala" text={shown().error} action="Ir al inicio" />}</Match>
      <Match when={true}>
        <section class="card queue-card">
          <h1>
            <Glyph name={format() === 'duo' ? 'users' : 'swords'} />
            {heading(format(), mode())}
          </h1>
          <p class="muted">{INTROS[format()]}</p>
          <Show when={duo()}>
            {(shown) => (
              <>
                <Show when={leads() && freeSeatCount(shown()) > 0 && (queue().stage === 'gathering' || queue().stage === 'searching')}>
                  <AiLevelPicker levels={seatLevels()} level={seatLevel()} onLevel={setSeatLevel} />
                </Show>
                <TableSeats party={shown()} you={you()} onAddAi={seatAi} onFree={freeSeat} />
              </>
            )}
          </Show>
          <div class="row">
            <Switch fallback={<span class="muted pulse">Conectando…</span>}>
              <Match when={searching()}>
                {(shown) => (
                  <>
                    <span class="muted pulse" role="status">
                      <Glyph name="hourglass" /> {`${duo() ? 'Buscando jugadores' : 'Buscando rival'}… ${elapsed(clock() - shown().since)}${searchingNote(party())}`}
                    </span>
                    <Show when={duo() && leads()}>
                      <button type="button" class="btn" onClick={stopSearch}>
                        Dejar de buscar
                      </button>
                    </Show>
                  </>
                )}
              </Match>
              <Match when={queue().stage === 'gathering' ? duo() : null}>
                {(shown) => <DuoGathering party={shown()} leads={leads()} search={searchAgain} />}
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
        <Show when={inviting()}>
          {(shown) => (
            <section class="card">
              <PartyInvite party={shown()} />
            </section>
          )}
        </Show>
        <Show when={aiOffered()}>
          <AiPicker asking={asking() || isLeaving()} play={playAgainstAi} />
        </Show>
        <section>
          <button type="button" class="btn danger" disabled={isLeaving()} onClick={cancel}>
            {exitLabel()}
          </button>
        </section>
      </Match>
    </Switch>
  );
}

function DuoGathering(props: { party: QueueParty; leads: boolean; search: () => void }) {
  const free = () => freeSeatCount(props.party);
  const missing = () => missingMembers(props.party);
  const waitingFor = () => missing().map((member) => trainerShort(member.name)).join(' y ');
  return (
    <Show
      when={free() > 0}
      fallback={
        <span class="muted pulse" role="status">
          {missing().length ? `Sala completa: esperando a que ${waitingFor()} vuelva…` : 'Sala completa: empieza la batalla…'}
        </span>
      }
    >
      <Show
        when={props.leads}
        fallback={
          <span class="muted pulse" role="status">
            {`Esperando a que ${leaderName(props.party)} complete la sala con amigos, jugadores al azar o IAs…`}
          </span>
        }
      >
        <span class="muted" role="status">
          {free() === 1 ? 'Falta 1 jugador: invita a un amigo, busca jugadores o siéntale una IA.' : `Faltan ${free()} jugadores: invita a tus amigos, busca jugadores o siéntales IAs.`}
        </span>
        <button type="button" class="btn primary" disabled={missing().length > 0} onClick={() => props.search()}>
          <Glyph name="search" /> Buscar jugadores
        </button>
      </Show>
    </Show>
  );
}

export function QueuePage() {
  const params = useParams<{ id: string }>();
  const location = useLocation();
  const format = (): QueueParty['format'] => (location.search === QUEUE_SEARCH.duo ? 'duo' : 'doubles');
  return (
    <SignedIn loadingText={loadingTextFor(location.pathname)}>
      <Show when={params.id} keyed>
        {(id) => <QueueRoom id={id} format={untrack(format)} />}
      </Show>
    </SignedIn>
  );
}
