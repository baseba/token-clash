import { createSignal } from 'solid-js';
import { Glyph } from '../../ui/Glyph.tsx';
import { fallBackToRaw } from '../../mon/sprites.ts';
import { creature } from '../../served.ts';
import { spritesReady } from '../../state/sprites.ts';
import { storage } from '../../state/storage.ts';
import type { Gender } from '../../api/mon.ts';
import type { PokedexEntry } from './pokedex.ts';

const SHINY_KEY = 'tc_dex_shiny';

const isDexIds = (value: unknown): value is number[] => Array.isArray(value) && value.every((id) => typeof id === 'number');

function savedShinies(): Set<number> {
  try {
    const saved: unknown = JSON.parse(storage.getItem(SHINY_KEY) || '[]');
    return new Set(isDexIds(saved) ? saved : []);
  } catch {
    return new Set();
  }
}

export interface ShinyView {
  shows(entry: PokedexEntry | undefined): boolean;
  toggle(id: number, on: boolean): void;
}

export function createShinyView(): ShinyView {
  const [chosen, setChosen] = createSignal(savedShinies());
  return {
    shows: (entry) => Boolean(entry?.shiny && chosen().has(entry.id)),
    toggle(id, on) {
      const next = new Set(chosen());
      if (on) next.add(id);
      else next.delete(id);
      setChosen(next);
      storage.setItem(SHINY_KEY, JSON.stringify([...next]));
    },
  };
}

export function DexPic(props: { sprite: string; shiny: boolean; gender?: Gender | null; class: string }) {
  return <img class={props.class} src={spritesReady() ? creature.spriteURL({ sprite: props.sprite, shiny: props.shiny, gender: props.gender }) : ''} alt="" crossorigin="anonymous" loading="lazy" draggable="false" onError={(event) => fallBackToRaw(event.currentTarget)} />;
}

const stop = (event: Event) => event.stopPropagation();

export function ShinySwitch(props: { entry: PokedexEntry; shiny: ShinyView }) {
  return (
    <label class={`toggle-switch${props.entry.shiny ? '' : ' is-off'}`} data-tip={props.entry.shiny ? 'Ver shiny' : 'Aún no tienes este shiny'} onClick={stop}>
      <input
        type="checkbox"
        role="switch"
        checked={props.shiny.shows(props.entry)}
        disabled={!props.entry.shiny}
        aria-label={`Ver a ${props.entry.name} shiny`}
        onClick={stop}
        onChange={(event) => props.shiny.toggle(props.entry.id, event.currentTarget.checked)}
      />
      <span class="toggle-track" aria-hidden="true">
        <i />
      </span>
      <span class="toggle-switch-label">
        <Glyph name="sparkle" />
      </span>
    </label>
  );
}
