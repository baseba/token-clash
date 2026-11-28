import { createSignal, onCleanup, Show } from 'solid-js';
import { api } from '../../api/client.ts';
import { LoadingScreen, loadingTextFor } from '../../components/LoadingScreen.tsx';
import { ImportCard } from '../../components/auth/ImportCard.tsx';
import { loadMe, me, signedOut } from '../../state/session.ts';
import { Pokedex } from './Pokedex.tsx';
import type { Pokedex as PokedexData } from './pokedex.ts';

const LOADING_TEXT = loadingTextFor('/pokedex');

function SignedOutPokedex() {
  return (
    <>
      <section class="card banner">
        <h2>Tu Pokédex</h2>
        <p class="muted">Importa tu save para ver qué Pokémon tienes registrados.</p>
      </section>
      <ImportCard />
    </>
  );
}

function LoadedPokedex() {
  const [dex, setDex] = createSignal<PokedexData>();
  const [failure, setFailure] = createSignal<string>();
  let current = true;
  onCleanup(() => (current = false));
  api<{ pokedex: PokedexData }>('/api/pokedex').then(
    ({ pokedex }) => current && setDex(pokedex),
    (error: Error) => current && setFailure(error.message),
  );
  return (
    <Show
      when={dex()}
      keyed
      fallback={
        <Show when={failure()} fallback={<LoadingScreen text={LOADING_TEXT} />}>
          {(message) => (
            <div class="card banner">
              <h2>No pude abrir la Pokédex</h2>
              <p class="muted">{message()}</p>
            </div>
          )}
        </Show>
      }
    >
      {(loaded) => <Pokedex dex={loaded} />}
    </Show>
  );
}

export function PokedexPage() {
  document.title = 'Pokédex · Token Clash';
  loadMe();
  return (
    <Show
      when={me()}
      fallback={
        <Show when={signedOut()} fallback={<LoadingScreen text={LOADING_TEXT} />}>
          <SignedOutPokedex />
        </Show>
      }
    >
      <LoadedPokedex />
    </Show>
  );
}
