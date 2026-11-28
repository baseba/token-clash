import { createMemo, createSignal, onCleanup, Show } from 'solid-js';
import { api } from '../../api/client.ts';
import { LoadingScreen, loadingTextFor } from '../../components/LoadingScreen.tsx';
import { SignedIn } from '../home/SignedIn.tsx';
import { Recycler } from './Recycler.tsx';
import { rescanSave, type Recycling } from './recycling.ts';

const RECYCLING_TITLE = 'Reciclaje · Token Clash';
const LOADING_TEXT = loadingTextFor('/reciclaje');

type RecyclingView = { phase: 'loading' } | { phase: 'failed'; message: string } | { phase: 'ready'; recycling: Recycling };

async function fetchRecycling(): Promise<Recycling> {
  await rescanSave();
  return (await api<{ recycling: Recycling }>('/api/me/recycling')).recycling;
}

function SignedInRecycling() {
  document.title = RECYCLING_TITLE;
  const [view, setView] = createSignal<RecyclingView>({ phase: 'loading' });
  let alive = true;
  onCleanup(() => (alive = false));
  fetchRecycling().then(
    (recycling) => alive && setView({ phase: 'ready', recycling }),
    (failure: Error) => alive && setView({ phase: 'failed', message: failure.message }),
  );
  const ready = createMemo(() => {
    const shown = view();
    return shown.phase === 'ready' ? shown.recycling : undefined;
  });
  const failure = createMemo(() => {
    const shown = view();
    return shown.phase === 'failed' ? shown.message : undefined;
  });
  return (
    <Show
      when={ready()}
      keyed
      fallback={
        <Show when={failure()} fallback={<LoadingScreen text={LOADING_TEXT} />}>
          {(message) => (
            <div class="card banner">
              <h2>No pude abrir el reciclaje</h2>
              <p class="muted">{message()}</p>
            </div>
          )}
        </Show>
      }
    >
      {(recycling) => <Recycler recycling={recycling} />}
    </Show>
  );
}

export function RecyclingPage() {
  document.title = RECYCLING_TITLE;
  return (
    <SignedIn loadingText={LOADING_TEXT}>
      <SignedInRecycling />
    </SignedIn>
  );
}
