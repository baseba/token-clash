import { createSignal, Show } from 'solid-js';
import { me } from '../../state/session.ts';
import { toast } from '../../state/toast.ts';
import { Glyph } from '../Glyph.tsx';
import { HackerGuide } from './HackerGuide.tsx';
import { ImportCard } from './ImportCard.tsx';
import { isPhone, PhoneSaveNote } from './PhoneSaveNote.tsx';

const NEEDS_PASSWORD = 'Primero agrega una contraseña en tu perfil';

export function UpdateSavePanel(props: { onDone?: () => void }) {
  const [mode, setMode] = createSignal<'file' | 'hacker'>('file');
  return (
    <Show when={!isPhone()} fallback={<PhoneSaveNote />}>
      <div class="update-save">
        <div class="segmented update-save-tabs" role="group" aria-label="Cómo actualizar tu save">
          <button type="button" class="seg-item" aria-pressed={mode() === 'file' ? 'true' : 'false'} onClick={() => setMode('file')}>
            <Glyph name="box" /> Subir archivo
          </button>
          <Show
            when={me()?.hasPassword}
            fallback={
              <button type="button" class="seg-item hacker-tab is-locked" aria-pressed="false" aria-disabled="true" data-tip={NEEDS_PASSWORD} data-tip-note="El save automático entra con tu nombre de entrenador y tu contraseña." onClick={() => toast(NEEDS_PASSWORD)}>
                <Glyph name="lock" /> Modo hacker
              </button>
            }
          >
            <button type="button" class="seg-item hacker-tab" aria-pressed={mode() === 'hacker' ? 'true' : 'false'} onClick={() => setMode('hacker')}>
              {'>_ Modo hacker'}
            </button>
          </Show>
        </div>
        <div>
          <Show when={mode() === 'file'} fallback={<HackerGuide />}>
            <ImportCard onDone={props.onDone} />
          </Show>
        </div>
      </div>
    </Show>
  );
}
