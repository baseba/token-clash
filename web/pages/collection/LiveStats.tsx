import { createEffect, For, onCleanup } from 'solid-js';
import { STAT_ROWS, statBreakdown } from '../../details/format.ts';
import type { StatKey } from '../../api/mon.ts';
import { tweenNumber } from './collection.ts';
import type { MonEditor } from './editor.ts';

function StatRow(props: { editor: MonEditor; label: string; stat: StatKey }) {
  let value!: HTMLElement;
  let stopTween: () => void = () => undefined;
  const now = () => props.editor.stats()[props.stat];
  const change = () => now() - props.editor.savedStats()[props.stat];
  createEffect(now, (target) => {
    stopTween();
    stopTween = tweenNumber(value, target);
  });
  onCleanup(() => stopTween());
  return (
    <div
      class={`stat-row${props.editor.nature().up === props.stat ? ' up' : ''}${props.editor.nature().down === props.stat ? ' down' : ''}`}
      data-tip={statBreakdown(props.stat, props.editor.mon().speciesBase[props.stat], props.editor.build().evs[props.stat], props.editor.nature())}
    >
      <span>{props.label}</span>
      <b ref={value} />
      <span class="stat-track">
        <i style={{ width: `${Math.min(100, (now() / (props.stat === 'hp' ? 400 : 300)) * 100)}%` }} />
      </span>
      <small class={`stat-delta${change() > 0 ? ' plus' : change() < 0 ? ' minus' : ''}`}>{change() ? `${change() > 0 ? '+' : '−'}${Math.abs(change())}` : ''}</small>
    </div>
  );
}

export function LiveStats(props: { editor: MonEditor }) {
  return (
    <div class="stat-bars live">
      <For each={STAT_ROWS}>{([label, stat]) => <StatRow editor={props.editor} label={label} stat={stat} />}</For>
    </div>
  );
}
