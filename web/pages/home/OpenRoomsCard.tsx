import { createSignal, For, onCleanup, Show } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import { api, wsURL } from '../../api/client.ts';
import { AvatarPic } from '../../components/AvatarPic.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { ModeGlyph } from '../../components/ModeGlyph.tsx';
import { MODE_LABEL, trainerShort, type BattleMode } from '../../lib/battle.ts';
import { ago } from '../../lib/format.ts';
import { token } from '../../state/session.ts';
import { toast } from '../../state/toast.ts';

interface Player {
  name: string;
  avatar?: string | null;
  frame?: string | null;
  wins: number;
  losses: number;
}

export interface OpenRoom {
  kind: 'challenge' | 'tournament';
  id: string;
  mode: BattleMode;
  host: Player;
  mine: boolean;
  createdAt: number;
  size?: number;
  filled?: number;
}

export interface LiveBattle {
  id: string;
  mode: BattleMode;
  startedAt: number;
  sides: { name: string; avatar?: string | null; frame?: string | null; ai?: boolean }[];
  tournament?: { size: number } | null;
}

const AGES_REFRESH_MS = 20_000;
const RETRY_BASE_MS = 500;
const RETRY_MAX_MS = 8000;

const roomKey = (room: OpenRoom) => `${room.kind}:${room.id}:${room.filled ?? ''}:${room.mine}`;

function createRoomsFeed() {
  const [rooms, setRooms] = createSignal<OpenRoom[] | null>(null);
  const [battles, setBattles] = createSignal<LiveBattle[] | null>(null);
  const [connected, setConnected] = createSignal(false);
  const [now, setNow] = createSignal(Date.now());
  let frames = 0;
  let socket: WebSocket | null = null;
  let retry = 0;
  let reconnect: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  function connect() {
    closed = false;
    const opened = new WebSocket(wsURL());
    socket = opened;
    opened.onopen = () => {
      retry = 0;
      setConnected(true);
      opened.send(JSON.stringify({ t: 'lobby', token: token() }));
    };
    opened.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.t !== 'rooms') return;
      frames += 1;
      setRooms(message.rooms);
      setBattles(message.live ?? []);
    };
    opened.onclose = () => {
      setConnected(false);
      if (closed) return;
      retry += 1;
      reconnect = setTimeout(connect, Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** retry));
    };
  }

  function stop() {
    closed = true;
    clearTimeout(reconnect);
    if (!socket) return;
    socket.onopen = null;
    socket.onmessage = null;
    socket.onclose = null;
    socket.close();
    socket = null;
    setConnected(false);
  }

  const ages = setInterval(() => setNow(Date.now()), AGES_REFRESH_MS);
  const leftPage = () => stop();
  const cameBack = (event: PageTransitionEvent) => event.persisted && connect();
  addEventListener('pagehide', leftPage);
  addEventListener('pageshow', cameBack);
  onCleanup(() => {
    clearInterval(ages);
    removeEventListener('pagehide', leftPage);
    removeEventListener('pageshow', cameBack);
    stop();
  });
  connect();
  return { rooms, battles, connected, now, framesSeen: () => frames };
}

const Record = (props: { player: Player }) => (
  <span class="record">
    <span class="w">{props.player.wins}V</span> <span class="l">{props.player.losses}D</span>
  </span>
);

function RoomRow(props: { room: OpenRoom; fresh: boolean; now: number }) {
  const navigate = useNavigate();
  const [joining, setJoining] = createSignal(false);
  const [gone, setGone] = createSignal(false);
  const tournament = () => props.room.kind === 'tournament';
  const href = () => (tournament() ? `/t/${props.room.id}` : `/b/${props.room.id}`);
  const title = () => {
    if (tournament()) return props.room.mine ? 'Tu torneo' : `Torneo de ${props.room.host.name}`;
    return props.room.mine ? 'Tu sala' : props.room.host.name;
  };
  const join = async () => {
    setJoining(true);
    try {
      if (tournament()) {
        await api(`/api/tournaments/${props.room.id}/join`, { method: 'POST' });
        return navigate(`/t/${props.room.id}`);
      }
      await api(`/api/challenges/${props.room.id}/accept`, { method: 'POST' });
      navigate(`/b/${props.room.id}`);
    } catch (failure) {
      toast((failure as Error).message);
      setGone(true);
    }
  };
  return (
    <div class={`item room${tournament() ? ' is-tour' : ''}${props.room.mine ? ' is-me' : ''}${props.fresh ? ' room-new' : ''}${gone() ? ' room-gone' : ''}`}>
      <span class="room-who">
        <b>
          <AvatarPic avatar={props.room.host.avatar} size="md" frame={props.room.host.frame} /> {title()}
        </b>
        <Show when={!props.room.mine}>
          {' '}
          <Record player={props.room.host} />
        </Show>
        <span class="muted small room-meta">
          <Show when={tournament()}>
            <Glyph name="trophy" />
            {` Torneo de ${props.room.size} · ${props.room.filled}/${props.room.size} · `}
          </Show>
          <ModeGlyph mode={props.room.mode} />
          {` ${MODE_LABEL[props.room.mode] ?? MODE_LABEL.team} · ${ago(props.room.createdAt, props.now)}`}
        </span>
      </span>
      <Show
        when={props.room.mine}
        fallback={
          <button class="btn sm primary" disabled={joining()} onClick={join}>
            {gone() ? 'No disponible' : joining() ? 'Entrando…' : 'Entrar'}
          </button>
        }
      >
        <a class="btn sm" href={href()} data-link="">
          Ver
        </a>
      </Show>
    </div>
  );
}

function LiveRow(props: { battle: LiveBattle; now: number }) {
  const first = () => props.battle.sides[0];
  const second = () => props.battle.sides[1];
  return (
    <div class="item room">
      <span class="room-who">
        <b>
          <AvatarPic avatar={first().avatar} size="md" frame={first().frame} />
          {` ${trainerShort(first().name)} vs ${trainerShort(second().name)} `}
          <AvatarPic avatar={second().avatar} size="md" frame={second().frame} />
        </b>
        <span class="muted small room-meta">
          <Show when={props.battle.tournament}>
            {(tournament) => (
              <>
                <Glyph name="trophy" />
                {` Torneo de ${tournament().size} · `}
              </>
            )}
          </Show>
          <ModeGlyph mode={props.battle.mode} />
          {` ${MODE_LABEL[props.battle.mode] ?? MODE_LABEL.team} · `}
          <Show when={props.battle.sides.some((side) => side.ai)}>
            <Glyph name="robot" /> Contra la IA ·{' '}
          </Show>
          {`empezó ${ago(props.battle.startedAt, props.now)}`}
        </span>
      </span>
      <a class="btn sm" href={`/b/${props.battle.id}`} data-link="">
        <Glyph name="eye" /> Mirar
      </a>
    </div>
  );
}

function CountChip(props: { count: number | undefined }) {
  return (
    <span class="chip" hidden={!props.count}>
      {props.count ? String(props.count) : ''}
    </span>
  );
}

export function OpenRoomsCard() {
  const feed = createRoomsFeed();
  return (
    <>
      <section>
        <div class="card rooms-card">
          <div class="nb-head">
            <h2>
              Salas abiertas <CountChip count={feed.rooms()?.length} />
            </h2>
            <p class="muted small">
              <span class={`live-dot${feed.connected() ? ' on' : ''}`} data-tip="Se actualiza solo" />
              Jugadores esperando rival ahora mismo
            </p>
          </div>
          <div class="list">
            <Show when={feed.rooms()} fallback={<p class="muted">Buscando salas…</p>}>
              {(rooms) => (
                <For each={rooms()} keyed={roomKey} fallback={<p class="muted">No hay salas abiertas. Busca rival y la tuya aparecerá aquí para los demás.</p>}>
                  {(room) => {
                    const fresh = feed.framesSeen() > 1;
                    return <RoomRow room={room()} fresh={fresh} now={feed.now()} />;
                  }}
                </For>
              )}
            </Show>
          </div>
        </div>
      </section>
      <section>
        <div class="card rooms-card">
          <div class="nb-head">
            <h2>
              Juegos en vivo <CountChip count={feed.battles()?.length} />
            </h2>
            <p class="muted small">Peleas que se están jugando ahora: entra a mirar</p>
          </div>
          <div class="list">
            <Show when={feed.battles()} fallback={<p class="muted">Buscando peleas…</p>}>
              {(battles) => (
                <For each={battles()} keyed={(battle) => battle.id} fallback={<p class="muted">No hay peleas en vivo ahora mismo.</p>}>
                  {(battle) => <LiveRow battle={battle()} now={feed.now()} />}
                </For>
              )}
            </Show>
          </div>
        </div>
      </section>
    </>
  );
}
