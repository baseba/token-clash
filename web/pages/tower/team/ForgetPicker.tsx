import { createSignal, For, Show, untrack } from 'solid-js';
import { TypeChip } from '../../../mon/TypeChips.tsx';
import { CATEGORY } from '../../../details/format.ts';
import type { MoveView } from '../../../api/mon.ts';
import type { TowerMon, TowerMove } from '../tower.ts';
import { compareTag, equippedMoves, moveWhy, suggestedSwap } from './tower-moves.ts';
import { MoveBlock } from './TowerMonCard.tsx';

export interface ForgetActions {
  skipLabel: string;
  onSkip: (button: HTMLButtonElement) => void;
  onForget: (button: HTMLButtonElement, forgotten: TowerMove) => void;
}

export function ForgetPicker(props: { mon: TowerMon; move: MoveView; actions: ForgetActions }) {
  const suggestion = untrack(() => suggestedSwap(props.mon));
  const [choice, setChoice] = createSignal(suggestion);
  const forgetLabel = () => {
    const forgotten = choice();
    return forgotten ? `Olvidar ${forgotten.name}` : 'Elige cuál';
  };
  return (
    <div class="tw-learn">
      <MoveBlock move={props.move} fresh />
      <div class="tw-why">
        <For each={moveWhy(props.mon, props.move)}>{([tone, text]) => <span class={`tw-tag ${tone}`}>{text}</span>}</For>
      </div>
      <span class="nb-label">¿Cuál olvida?</span>
      <div class="tw-cmps">
        <For each={equippedMoves(props.mon)}>
          {(known) => {
            const tag = () => compareTag(props.mon, known, props.move);
            return (
              <button type="button" class={`tw-cmp${known.key === choice()?.key ? ' picked' : ''}`} onClick={() => setChoice(known)}>
                <span class="tw-cmp-head">
                  <b>{known.name}</b>
                  <TypeChip type={known.type} />
                  <Show when={known.key === suggestion?.key}>
                    <span class="tw-sug">Sugerido</span>
                  </Show>
                </span>
                <small>{`${CATEGORY[known.category] ?? ''}${known.power ? ` · Poder ${known.power}` : ''} · ${known.accuracy ? `${known.accuracy} %` : 'siempre acierta'}`}</small>
                <span class={`tw-tag ${tag()[0]}`}>{tag()[1]}</span>
              </button>
            );
          }}
        </For>
      </div>
      <div class="tw-learn-actions">
        <button class="btn ghost" onClick={(event) => props.actions.onSkip(event.currentTarget)}>
          {props.actions.skipLabel}
        </button>
        <button
          class="btn primary"
          disabled={!choice()}
          onClick={(event) => {
            const forgotten = choice();
            if (forgotten) props.actions.onForget(event.currentTarget, forgotten);
          }}
        >
          {forgetLabel()}
        </button>
      </div>
    </div>
  );
}
