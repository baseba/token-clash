import { For, Show } from 'solid-js';
import { types } from '../served.ts';

const UNKNOWN_TYPE_COLOR = '#9099a1';

export const typeColor = (type: string): string => types.TYPES[type as keyof typeof types.TYPES]?.color ?? UNKNOWN_TYPE_COLOR;

export function TypeChip(props: { type: string | null | undefined }) {
  return (
    <Show when={props.type}>
      {(type) => (
        <span class="el" style={{ background: typeColor(type()) }}>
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
