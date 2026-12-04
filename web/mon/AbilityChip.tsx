import { Show } from 'solid-js';
import type { AbilityInfo } from '../api/mon.ts';

export function AbilityChip(props: { info: AbilityInfo | null | undefined }) {
  return (
    <Show when={props.info}>
      {(info) => (
        <span class={`ability${info().inert ? ' inert' : ''}`} tabindex="0" data-tip={info().desc} data-tip-note={info().inert || undefined}>
          {info().name}
        </span>
      )}
    </Show>
  );
}
