import { For, Show } from 'solid-js';
import type { RosterMon } from '../../auth/session.ts';
import { GenderMark } from '../../mon/GenderMark.tsx';
import { Sprite } from '../../mon/Sprite.tsx';
import { Glyph } from '../../ui/Glyph.tsx';
import { lookLabel } from './collection.ts';

export interface LookChoice {
  unlocked: () => readonly RosterMon[];
  choose: (uid: string) => Promise<void>;
}

export function LookPicker(props: { uid: string; looks: LookChoice }) {
  return (
    <Show when={props.looks.unlocked().length > 1}>
      <div class="look-picker" role="group" aria-label="Variantes desbloqueadas">
        <h3>{`Variantes · ${props.looks.unlocked().length}`}</h3>
        <div class="look-options">
          <For each={props.looks.unlocked()} keyed={(mon: RosterMon) => mon.uid}>
            {(mon) => (
              <button
                type="button"
                class={`look-option${mon().uid === props.uid ? ' on' : ''}`}
                data-sfx="none"
                data-tip={lookLabel(mon())}
                aria-label={lookLabel(mon())}
                aria-pressed={mon().uid === props.uid ? 'true' : 'false'}
                onClick={() => void props.looks.choose(mon().uid)}
              >
                <Sprite mon={mon()} fit={false} />
                <Show when={mon().shiny}>
                  <Glyph name="sparkle" />
                </Show>
                <GenderMark gender={mon().gender} />
              </button>
            )}
          </For>
        </div>
      </div>
    </Show>
  );
}
