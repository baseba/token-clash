import { For, Show } from 'solid-js';
import type { MonEditor } from './editor.ts';

export function AbilityCards(props: { editor: MonEditor }) {
  const picked = () => props.editor.build().ability;
  return (
    <div class="ability-cards">
      <Show when={!picked()}>
        <p class="muted small">Sin habilidad: ninguna de las de su especie tiene efecto en Token Clash.</p>
      </Show>
      <For each={props.editor.mon().abilityOptions}>
        {(ability) => (
          <button
            type="button"
            class={`ability-card${ability.key === picked() ? ' on' : ''}${ability.inert ? ' unusable' : ''}`}
            aria-pressed={ability.key === picked() ? 'true' : 'false'}
            disabled={Boolean(ability.inert)}
            data-tip={ability.inert ? 'Esta habilidad no tiene efecto en Token Clash: no se puede elegir.' : undefined}
            onClick={() => props.editor.setAbility(ability.key)}
          >
            <span class="ac-head">
              <span class="ac-radio" />
              <b>{ability.name}</b>
              <Show when={ability.hidden}>
                <span class="ac-tag">Oculta</span>
              </Show>
            </span>
            <span class="ac-desc">{ability.desc}</span>
            <Show when={ability.inert}>
              <span class="ac-inert">{ability.inert}</span>
            </Show>
          </button>
        )}
      </For>
    </div>
  );
}
