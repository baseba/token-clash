import { createSignal, onCleanup, Show, untrack } from 'solid-js';
import { overworld } from '../../served.ts';

const TYPE_STEP_MS = 26;
const LETTERS_PER_STEP = 2;

export function SayBox(props: { speaker: string; text: string; mini?: string | null }) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [shown, setShown] = createSignal(reduced ? Infinity : 0);
  const done = () => shown() >= props.text.length;
  let typed = 0;
  const timer = reduced
    ? undefined
    : setInterval(() => {
        typed += LETTERS_PER_STEP;
        setShown(typed);
        if (typed >= untrack(() => props.text).length) clearInterval(timer);
      }, TYPE_STEP_MS);
  const finish = () => {
    clearInterval(timer);
    setShown(Infinity);
  };
  onCleanup(() => clearInterval(timer));
  return (
    <div class={`tw-say${done() ? ' done' : ''}`} role="status" onClick={finish}>
      <Show when={props.mini}>{(mini) => overworld.overworldSprite(mini(), { facing: 'down', scale: 1, cls: 'tw-say-mini' })}</Show>
      <div>
        <Show when={props.speaker}>
          <span class="tw-speaker">{props.speaker}</span>
        </Show>
        <span class="tw-say-text">{props.text.slice(0, shown())}</span>
      </div>
    </div>
  );
}
