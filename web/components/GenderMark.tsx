import { Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { Gender } from '../lib/mon.ts';

const GENDER = { male: { sym: '♂', name: 'Macho' }, female: { sym: '♀', name: 'Hembra' } } as const;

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
