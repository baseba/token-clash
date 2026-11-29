import { createEffect, createSignal, onCleanup, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Glyph } from '../../components/Glyph.tsx';
import { PlayerPill } from '../../components/room/PlayerPill.tsx';
import { createWatchState, WatchControl } from '../../components/room/WatchControl.tsx';
import { me } from '../../state/session.ts';
import type { Challenge, PlayerTag } from './battle.ts';

export interface CombatStatus {
  turn: JSX.Element;
  vs: JSX.Element;
  field: JSX.Element;
  timer: JSX.Element;
  forfeit: JSX.Element;
}

interface RoomSeats {
  you: number | null;
  names: PlayerTag[] | null;
}

export type RoomBarState = ReturnType<typeof createRoomBar>;

export function createRoomBar(requestWatchers: () => void) {
  const [seats, setSeats] = createSignal<RoomSeats | null>(null);
  const [status, setStatus] = createSignal<CombatStatus | null>(null);
  const watch = createWatchState(requestWatchers);
  return {
    seats,
    status,
    watch,
    update(you: number | null, names: PlayerTag[] | null = null) {
      setSeats({ you, names });
    },
    setStatus(parts: CombatStatus | null) {
      setStatus(() => parts);
    },
  };
}

function VsLine(props: { names: PlayerTag[]; you: number | null }) {
  const by = (i: number) => ((props.you === null ? i === 0 : i === props.you) ? 'me' : 'foe');
  return (
    <span class="vs-line">
      <PlayerPill side={props.names[0]} by={by(0)} you={props.you === 0} />
      <span class="muted">vs</span>
      <PlayerPill side={props.names[1]} by={by(1)} you={props.you === 1} />
    </span>
  );
}

function RoomBarText(props: { challenge: Challenge; seats: RoomSeats; inBattle: boolean }) {
  const tour = () => props.challenge.tournament;
  const label = () => props.challenge.staging?.label;
  const vs = () => !props.inBattle && props.seats.names?.length === 2;
  return (
    <span class="room-bar-text">
      <Show when={tour()} fallback={<Show when={label()}>{(text) => <><Glyph name="flag" />{` ${text()}`}</>}</Show>}>
        {(shown) => <><Glyph name="trophy" />{` ${shown().round} · Pelea ${shown().number} de ${shown().total}`}</>}
      </Show>
      <Show when={(tour() || label()) && vs()}>{' · '}</Show>
      <Show when={vs()}>
        <VsLine names={props.seats.names!} you={props.seats.you} />
      </Show>
    </span>
  );
}

export function RoomBar(props: { challenge: Challenge; bar: RoomBarState }) {
  const [menuOpen, setMenuOpen] = createSignal(false);
  let menuButton: HTMLButtonElement | undefined;
  const watching = () => props.bar.seats()?.you === null;
  const windowSkin = () => !watching() && me()?.shop?.equipped?.window;
  const className = () => {
    if (!props.bar.seats()) return 'room-bar';
    const skin = windowSkin();
    return `room-bar ${watching() ? 'is-watching' : 'is-playing'}${props.bar.status() ? ' is-battle' : ''}${skin ? ` win-bar win-${skin}` : ''}`;
  };
  const onClick = (event: MouseEvent) => {
    const target = event.target as Element;
    if (!document.body.classList.contains('menu-open') || menuButton?.contains(target)) return;
    const header = document.querySelector('header.top');
    if (!header?.contains(target) || target.closest('a[href]')) setMenuOpen(false);
  };
  const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setMenuOpen(false);
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  createEffect(menuOpen, (open) => {
    document.body.classList.toggle('menu-open', open);
  });
  createEffect(
    () => props.bar.seats(),
    (seats) => {
      if (!seats) return;
      document.body.dataset.watching = String(seats.you === null);
      document.body.classList.add('in-room');
    },
  );
  onCleanup(() => {
    document.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey);
    document.body.classList.remove('menu-open', 'in-room');
    delete document.body.dataset.watching;
  });
  return (
    <div class={className()} hidden={!props.bar.seats()}>
      <Show when={props.bar.seats()}>
        {(seats) => (
          <>
            <button ref={menuButton} class="menu-btn" type="button" aria-label="Menú" aria-expanded={menuOpen() ? 'true' : 'false'} onClick={() => setMenuOpen(!document.body.classList.contains('menu-open'))}>
              <Glyph name="menu" />
            </button>
            <span class="room-bar-tag">
              <Glyph name={watching() ? 'eye' : 'swords'} />
              {watching() ? ' Estás mirando' : ' Tu pelea'}
            </span>
            {props.bar.status()?.turn}
            {props.bar.status()?.vs}
            <RoomBarText challenge={props.challenge} seats={seats()} inBattle={Boolean(props.bar.status())} />
            {props.bar.status()?.field}
            {props.bar.status()?.timer}
            {props.bar.status()?.forfeit}
            <Show when={props.challenge.tournament}>
              {(tour) => (
                <a class="btn sm" href={`/t/${tour().id}`} data-link="">
                  Ver llaves
                </a>
              )}
            </Show>
            <Show when={!watching()}>
              <WatchControl watch={props.bar.watch} />
            </Show>
          </>
        )}
      </Show>
    </div>
  );
}
