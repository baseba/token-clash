import { createEffect, For, onCleanup, Show } from 'solid-js';
import { useLocation, useNavigate } from '@solidjs/router';
import { token } from '../../../api/client.ts';
import { createMyRooms, type KeptRoom, type MyRoom } from './my-rooms.ts';
import { Glyph } from '../../../ui/Glyph.tsx';

function titleOf(room: MyRoom): string {
  switch (room.kind) {
    case 'battle':
      return room.open ? 'Tu sala' : 'Tu pelea';
    case 'tournament':
      return 'Tu torneo';
    case 'queue':
      return room.format === 'duo' ? 'Tu sala 2 vs 2' : 'Tu solocola';
  }
}

export function MyRooms() {
  const location = useLocation();
  const navigate = useNavigate();
  const mine = createMyRooms((path) => navigate(path));
  const elsewhere = () => mine.rooms().filter((shown) => shown.path.split('?')[0] !== location.pathname);
  createEffect(
    () => ({ pathname: location.pathname, session: token() }),
    ({ pathname }) => void mine.visit(pathname),
  );
  onCleanup(mine.stop);
  return (
    <Show when={elsewhere().length > 0}>
      <div class="my-rooms" role="region" aria-label="Tus salas en curso">
        <For each={elsewhere()} keyed={(shown: KeptRoom) => shown.path}>
          {(shown) => (
            <a class={`my-room${shown().note?.urgent ? ' is-urgent' : ''}`} href={shown().path} data-link="">
              <Glyph name={shown().room.kind === 'tournament' ? 'trophy' : 'swords'} />
              <b>{titleOf(shown().room)}</b>
              <span class="my-room-note" role="status">
                {shown().note?.text ?? 'Conectando…'}
              </span>
              <span class="btn sm primary">{shown().note?.over ? 'Ver resultado' : 'Volver'}</span>
            </a>
          )}
        </For>
      </div>
    </Show>
  );
}
