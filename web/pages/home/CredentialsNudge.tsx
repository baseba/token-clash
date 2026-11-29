import { createSignal, Show } from 'solid-js';
import { Glyph } from '../../components/Glyph.tsx';
import { canSignInElsewhere, type Me } from '../../state/session.ts';
import { storage } from '../../state/storage.ts';

const LATER_KEY = 'tc_credentials_later';

export const credentialsNudgeWanted = (user: Me): boolean => !canSignInElsewhere(user) && storage.getItem(LATER_KEY) !== user.id;

export function CredentialsNudge(props: { me: Me }) {
  const [dismissed, setDismissed] = createSignal(false);
  const later = () => {
    storage.setItem(LATER_KEY, props.me.id);
    setDismissed(true);
  };
  return (
    <Show when={!dismissed()}>
      <section class="card credentials-nudge">
        <p>
          <b>
            <Glyph name="key" /> Tu cuenta solo vive en este navegador.{' '}
          </b>
          Agrega una contraseña para entrar con tu nombre de entrenador y el mismo save desde otro dispositivo, y no perder la cuenta si borras los datos del navegador.
        </p>
        <div class="row">
          <a class="btn sm primary" href="/perfil#cuenta" data-link="">
            Agregar contraseña
          </a>
          <button class="btn sm ghost" type="button" onClick={later}>
            Ahora no
          </button>
        </div>
      </section>
    </Show>
  );
}
