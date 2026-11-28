import { Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { GENDER } from '../lib/format.ts';
import type { Gender } from '../lib/mon.ts';

export function GenderMark(props: { gender: Gender | null | undefined; fallback?: JSX.Element }) {
  return (
    <Show when={props.gender && GENDER[props.gender]} fallback={props.fallback}>
      {(gender) => (
        <span class={`gender ${props.gender}`} data-tip={gender().name} aria-label={gender().name}>
          {gender().sym}
        </span>
      )}
    </Show>
  );
}
