import { For, Show } from 'solid-js';
import { types } from '../served.ts';

const UNKNOWN_TYPE_COLOR = '#9099a1';

export function TypeChip(props: { type: string | null | undefined }) {
  return (
    <Show when={props.type}>
      {(type) => (
        <span class="el" style={{ background: types.TYPES[type() as keyof typeof types.TYPES]?.color ?? UNKNOWN_TYPE_COLOR }}>
          {types.typeLabel(type())}
        </span>
      )}
    </Show>
  );
}

export function TypeChips(props: { types: readonly string[] | null | undefined }) {
  return (
    <span class="els">
      <For each={props.types ?? []}>{(type) => <TypeChip type={type} />}</For>
    </span>
  );
}
