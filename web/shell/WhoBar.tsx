import { Show } from 'solid-js';
import { AvatarPic } from '../components/AvatarPic.tsx';
import { me } from '../state/session.ts';

export function WhoBar() {
  return (
    <div id="who">
      <Show when={me()}>
        {(user) => (
          <>
            <a class="chip who-chip" href="/perfil" data-link="" data-tip="Tu perfil">
              <AvatarPic avatar={user().avatar} frame={user().frame} />
              {user().name}
            </a>
            <span class="chip">
              <span class="w">{user().wins}V</span> · <span class="l">{user().losses}D</span>
            </span>
          </>
        )}
      </Show>
    </div>
  );
}
