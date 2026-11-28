import { Show } from 'solid-js';
import { LoadingScreen } from '../../components/LoadingScreen.tsx';
import { loadMe, me, signedOut } from '../../state/session.ts';
import { Home } from './Home.tsx';
import { Landing } from './Landing.tsx';

export function HomePage() {
  document.title = 'Token Clash';
  loadMe();
  return (
    <Show
      when={me()}
      fallback={
        <Show when={signedOut()} fallback={<LoadingScreen text="Cargando…" />}>
          <Landing />
        </Show>
      }
    >
      {(user) => <Home me={user} />}
    </Show>
  );
}
