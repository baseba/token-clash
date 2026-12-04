import { For, Show } from 'solid-js';
import { PARTY_SIZE } from '../lib/battle.ts';
import type { SpriteView } from '../api/mon.ts';
import type { RosterMon } from '../auth/session.ts';
import { GenderMark } from '../mon/GenderMark.tsx';
import { Glyph } from '../ui/Glyph.tsx';
import { Sprite } from '../mon/Sprite.tsx';
import { TypeChips } from '../mon/TypeChips.tsx';

export function BallFrame(props: { mon: SpriteView | null; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <div class={`ball-frame ${props.size ?? 'md'}${props.mon ? '' : ' empty'}`}>
      <span class="ball-band" />
      <Show when={props.mon} fallback={<span class="ball-plus">+</span>}>
        {(mon) => (
          <div class="ball-mon">
            <Sprite mon={mon()} />
          </div>
        )}
      </Show>
    </div>
  );
}

export function NamePlate(props: { mon: RosterMon }) {
  return (
    <div class="name-plate">
      <b>
        <Show when={props.mon.shiny}>
          <Glyph name="sparkle" label="Shiny" />{' '}
        </Show>
        {props.mon.name}
        <GenderMark gender={props.mon.gender} />
      </b>
      <small>Nv {props.mon.level}</small>
      <TypeChips types={props.mon.types} />
    </div>
  );
}

export function PartyRow(props: { team: readonly RosterMon[]; onEdit: (mon: RosterMon) => void }) {
  const slots = Array.from({ length: PARTY_SIZE }, (_, slot) => slot);
  return (
    <div class="party-row">
      <For each={slots}>
        {(slot) => (
          <Show
            when={props.team[slot]}
            fallback={
              <a class="party-cell empty" href="/coleccion" data-link="" aria-label="Agregar un Pokémon">
                <BallFrame mon={null} />
                <div class="name-plate">
                  <b>???</b>
                </div>
              </a>
            }
          >
            {(mon) => (
              <a
                class="party-cell"
                href={`/coleccion?p=${mon().uid}`}
                data-sfx="none"
                aria-label={`Editar a ${mon().name}`}
                onClick={(event) => {
                  event.preventDefault();
                  props.onEdit(mon());
                }}
              >
                <span class="slot-num">{slot + 1}</span>
                <Show when={slot === 0}>
                  <span class="lead-tag">Líder</span>
                </Show>
                <BallFrame mon={mon()} />
                <NamePlate mon={mon()} />
              </a>
            )}
          </Show>
        )}
      </For>
    </div>
  );
}
