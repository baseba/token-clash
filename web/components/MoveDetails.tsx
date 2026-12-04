import { Show } from 'solid-js';
import { CATEGORY, CATEGORY_ICON, moveDesc, moveEffects } from '../details/format.ts';
import type { MoveView } from '../lib/mon.ts';
import { Glyph } from './Glyph.tsx';
import { TypeChip } from './TypeChips.tsx';

export function MoveDetails(props: { move: MoveView }) {
  const what = () => moveDesc(props.move) || moveEffects(props.move).join(' ') || 'Sin efectos adicionales.';
  return (
    <>
      <div class="mv-head">
        <b>{props.move.name}</b>
        <TypeChip type={props.move.type} />
      </div>
      <div class="mv-stats">
        <span>
          <Glyph name={CATEGORY_ICON[props.move.category] ?? 'diamond'} />
          {` ${CATEGORY[props.move.category] || ''}${props.move.power ? ` · Poder ${props.move.power}` : ''}`}
        </span>
        <Show when={props.move.accuracy !== undefined}>
          <span>
            <Glyph name="target" />
            {props.move.accuracy ? ` Precisión ${props.move.accuracy}%` : ' Siempre acierta'}
          </span>
        </Show>
        <Show when={props.move.pp}>
          <span>PP {props.move.pp}</span>
        </Show>
        <Show when={(props.move.priority ?? 0) > 0}>
          <span>
            <Glyph name="bolt" /> Va primero
          </span>
        </Show>
      </div>
      <p class="mv-desc">{what()}</p>
    </>
  );
}
