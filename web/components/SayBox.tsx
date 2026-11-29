import { createEffect, createSignal, onCleanup, Show, untrack } from 'solid-js';
import { reducedMotion } from '../lib/motion.ts';
import { overworld } from '../served.ts';

export const TYPE_STEP_MS = 26;
const LETTERS_PER_STEP = 2;

export function SayBox(props: { speaker: string; text: string; mini?: string | null; class?: string; onDone?: () => void; onClick?: () => void }) {
  const reduced = reducedMotion();
  const [shown, setShown] = createSignal(reduced ? Infinity : 0);
  const done = () => shown() >= props.text.length;
  let typed = 0;
  let finished = false;
  const finish = () => {
    clearInterval(timer);
    setShown(Infinity);
    if (finished) return;
    finished = true;
    untrack(() => props.onDone)?.();
  };
  const timer = reduced
    ? undefined
    : setInterval(() => {
        typed += LETTERS_PER_STEP;
        setShown(typed);
        if (typed >= untrack(() => props.text).length) finish();
      }, TYPE_STEP_MS);
  createEffect(
    () => undefined,
    () => {
      if (reduced) finish();
    },
  );
  onCleanup(() => clearInterval(timer));
  return (
    <div
      class={`tw-say${done() ? ' done' : ''}${props.class ? ` ${props.class}` : ''}`}
      role="status"
      onClick={() => {
        finish();
        props.onClick?.();
      }}
    >
      <Show when={props.mini} keyed>
        {(mini) => overworld.overworldSprite(mini, { facing: 'down', scale: 1, cls: 'tw-say-mini' })}
      </Show>
      <div>
        <Show when={props.speaker}>
          <span class="tw-speaker">{props.speaker}</span>
        </Show>
        <span class="tw-say-text">{props.text.slice(0, shown())}</span>
      </div>
    </div>
  );
}
