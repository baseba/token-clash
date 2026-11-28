import { createSignal } from 'solid-js';
import { Glyph } from '../../components/Glyph.tsx';
import { creature, upstream } from '../../served.ts';
import { spritesReady } from '../../state/sprites.ts';
import { storage } from '../../state/storage.ts';
import type { PokedexEntry } from './pokedex.ts';

const SHINY_KEY = 'tc_dex_shiny';

function savedShinies(): Set<number> {
  try {
    return new Set(JSON.parse(storage.getItem(SHINY_KEY) || '[]'));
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

const fallBackToRaw = (img: HTMLImageElement) => {
  const fallback = upstream.rawFallback(img.src);
  if (fallback) img.src = fallback;
};

export function DexPic(props: { id: number; shiny: boolean; class: string }) {
  return <img class={props.class} src={spritesReady() ? creature.spriteURL({ sprite: String(props.id), shiny: props.shiny }) : ''} alt="" loading="lazy" draggable="false" onError={(event) => fallBackToRaw(event.currentTarget)} />;
}

const stop = (event: Event) => event.stopPropagation();

export function ShinySwitch(props: { entry: PokedexEntry; shiny: ShinyView }) {
  return (
    <label class={`dex-switch${props.entry.shiny ? '' : ' is-off'}`} data-tip={props.entry.shiny ? 'Ver shiny' : 'Aún no tienes este shiny'} onClick={stop}>
      <input
        type="checkbox"
        role="switch"
        checked={props.shiny.shows(props.entry)}
        disabled={!props.entry.shiny}
        aria-label={`Ver a ${props.entry.name} shiny`}
        onClick={stop}
        onChange={(event) => props.shiny.toggle(props.entry.id, event.currentTarget.checked)}
      />
      <span class="dex-track" aria-hidden="true">
        <i />
      </span>
      <span class="dex-switch-label">
        <Glyph name="sparkle" />
      </span>
    </label>
  );
}
