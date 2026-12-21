import { Show } from 'solid-js';
import { ImportCard } from './ImportCard.tsx';
import { isPhone, PhoneSaveNote } from './PhoneSaveNote.tsx';
import { HELP_LINKS } from '../lib/help.ts';

export function UpdateSavePanel(props: { onDone?: () => void }) {
  return (
    <Show when={!isPhone()} fallback={<PhoneSaveNote />}>
      <div class="update-save">
        <ImportCard onDone={props.onDone} />
        <p class="muted small">
          {'¿Prefieres que se suba solo? '}
          <a href={HELP_LINKS.save} data-link="">
            Mira las otras formas de subir tu save
          </a>
        </p>
      </div>
    </Show>
  );
}
