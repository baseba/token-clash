import { For, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { RARITY } from '../details/format.ts';
import type { MonView, StatKey } from '../api/mon.ts';
import { AbilityChip } from '../mon/AbilityChip.tsx';
import { GenderMark } from '../mon/GenderMark.tsx';
import { Glyph } from '../ui/Glyph.tsx';
import { Sprite } from '../mon/Sprite.tsx';
import { TypeChips } from '../mon/TypeChips.tsx';

const CARD_STATS: [label: string, key: StatKey][] = [['PV', 'hp'], ['ATQ', 'atk'], ['DEF', 'def'], ['AT.E', 'satk'], ['DF.E', 'sdef'], ['VEL', 'spd']];

export interface MonCardOptions {
  picked?: boolean;
  class?: string;
  label?: string;
  sfx?: string;
  badge?: JSX.Element;
  rarity?: boolean;
  stats?: boolean;
  extra?: JSX.Element;
  onClick?: () => void;
  onEdit?: () => void;
}

export function MonCard(props: MonCardOptions & { mon: MonView }) {
  const press = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    props.onClick?.();
  };
  const clickable = () => Boolean(props.onClick);
  return (
    <div
      class={`mon${props.mon.shiny ? ' shiny-card' : ''}${props.picked ? ' picked' : ''}${props.class ? ` ${props.class}` : ''}`}
      aria-label={props.label}
      tabindex={clickable() ? '0' : undefined}
      role={clickable() ? 'button' : undefined}
      aria-pressed={clickable() ? (props.picked ? 'true' : 'false') : undefined}
      data-sfx={props.sfx}
      onClick={() => props.onClick?.()}
      onKeyDown={(event) => clickable() && press(event)}
    >
      <Show when={props.badge}>
        <span class="badge">{props.badge}</span>
      </Show>
      <Show when={props.mon.shiny}>
        <span class="shiny" data-tip="Shiny">
          <Glyph name="sparkle" />
        </span>
      </Show>
      <div>
        <Sprite mon={props.mon} />
      </div>
      <div class="nm" title={props.mon.name !== props.mon.speciesName ? `${props.mon.name} (${props.mon.speciesName})` : props.mon.name}>
        {props.mon.name}
        <GenderMark gender={props.mon.gender} />
      </div>
      <div class="meta">
        <TypeChips types={props.mon.types} />
        <span>Nv {props.mon.level}</span>
        <Show when={props.rarity !== false}>
          <span>{RARITY[props.mon.rarity] || ''}</span>
        </Show>
      </div>
      <Show when={props.mon.abilityInfo}>
        <div class="ab-line">
          <AbilityChip info={props.mon.abilityInfo} />
        </div>
      </Show>
      <Show when={props.stats}>
        <div class="stats">
          <For each={CARD_STATS}>
            {([label, key]) => (
              <span>
                <b>{props.mon.stats[key]}</b>
                {label}
              </span>
            )}
          </For>
        </div>
      </Show>
      {props.extra}
      <Show when={props.onEdit}>
        <button
          class="edit"
          data-tip="Ponerle apodo"
          aria-label={`Apodo para ${props.mon.name}`}
          onClick={(event) => {
            event.stopPropagation();
            props.onEdit?.();
          }}
        >
          <Glyph name="pencil" />
        </button>
      </Show>
    </div>
  );
}
