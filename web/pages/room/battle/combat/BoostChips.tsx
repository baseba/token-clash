import { For } from 'solid-js';
import { multText, signed } from './engine/stages.ts';
import { STAT } from '../../../../details/format.ts';
import type { BoostKey, Boosts } from '../../../../api/mon.ts';

const raised = (boosts: Boosts | null | undefined): [BoostKey, number][] => (Object.keys(STAT) as BoostKey[]).flatMap((key) => {
  const stage = boosts?.[key];
  return stage ? [[key, stage]] : [];
});

export function BoostChips(props: { boosts: Boosts | null | undefined; long?: boolean }) {
  return (
    <For each={raised(props.boosts)}>
      {([key, stage]) => {
        const [label, word] = STAT[key];
        const up = stage > 0;
        return (
          <span class={`boost ${up ? 'up' : 'down'}`} tabindex="0" data-tip={`${word.charAt(0).toUpperCase()}${word.slice(1)} ${signed(stage)}: ${up ? 'sube' : 'baja'} a ${multText(key, stage)}`}>
            <i aria-hidden="true">{up ? '▲' : '▼'}</i>
            {props.long ? `${word} ${signed(stage)} (${multText(key, stage)})` : `${label} ${signed(stage)}`}
          </span>
        );
      }}
    </For>
  );
}
