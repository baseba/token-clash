import { createSignal, For, Show } from 'solid-js';
import { ImportCard } from './ImportCard.tsx';
import { LoginCard } from './LoginCard.tsx';
import { isPhone, PhoneSaveNote } from './PhoneSaveNote.tsx';

type AccessMode = 'create' | 'login';
const ACCESS_TABS: [mode: AccessMode, text: string][] = [
  ['create', 'Crear cuenta'],
  ['login', 'Iniciar sesión'],
];

export function AccessCard(props: { onDone?: () => void }) {
  const [mode, setMode] = createSignal<AccessMode>(isPhone() ? 'login' : 'create');
  return (
    <div class="access">
      <div class="segmented access-tabs" role="group" aria-label="Cómo entrar">
        <For each={ACCESS_TABS}>
          {([value, text]) => (
            <button type="button" class="seg-item" aria-pressed={mode() === value ? 'true' : 'false'} onClick={() => setMode(value)}>
              {text}
            </button>
          )}
        </For>
      </div>
      <div>
        <Show when={mode() === 'create'} fallback={<LoginCard onDone={props.onDone} />}>
          <Show when={isPhone()}>
            <PhoneSaveNote />
          </Show>
          <ImportCard onDone={props.onDone} />
        </Show>
      </div>
    </div>
  );
}
