import { createEffect, createMemo, createSignal, For, Show, untrack } from 'solid-js';
import { Glyph } from '../../ui/Glyph.tsx';
import { SearchField } from '../../ui/SearchField.tsx';
import { typeColor } from '../../mon/TypeChips.tsx';
import { plural } from '../../lib/format.ts';
import { types } from '../../served.ts';
import { storage } from '../../state/storage.ts';
import { DexDetail } from './DexDetail.tsx';
import { ALL_GENERATIONS, dexNumber, GEN_LABELS, generationIds, generationRange, matchesFilter, OWNERSHIP, startingGeneration, varietiesOf, varietiesTip, type Ownership, type Pokedex as PokedexData, type PokedexEntry } from './pokedex.ts';
import { createShinyView, DexPic, ShinySwitch, type ShinyView } from './ShinySwitch.tsx';

const GENERATION_KEY = 'tc_dex_gen';
const EVOLVED_NOTE = 'Registrado porque uno de tus Pokémon evolucionó de esta especie';

function Tile(props: { id: number; entry: PokedexEntry | undefined; shiny: ShinyView; onOpen: (id: number) => void }) {
  return (
    <Show
      when={props.entry}
      fallback={
        <div class="dex-tile is-unknown" aria-label={`${dexNumber(props.id)}: sin registrar`}>
          <span class="dex-num">{dexNumber(props.id)}</span>
          <div class="dex-ball" aria-hidden="true" />
          <b class="dex-name">???</b>
        </div>
      }
    >
      {(entry) => (
        <button
          type="button"
          class={`dex-tile is-known${entry().owned ? '' : ' by-evolution'}${props.shiny.shows(entry()) ? ' is-shiny' : ''}`}
          onClick={() => props.onOpen(props.id)}
          aria-label={`${dexNumber(props.id)} ${entry().name}`}
        >
          <span class="dex-num">{dexNumber(props.id)}</span>
          <Show when={entry().shiny}>
            <span class="dex-shiny-badge" data-tip="Lo tienes shiny">
              <Glyph name="sparkle" />
            </span>
          </Show>
          <Show when={varietiesOf(entry()).length > 1}>
            <span class="dex-forms-badge" data-tip={varietiesTip(entry())}>
              {`+${varietiesOf(entry()).length - 1}`}
            </span>
          </Show>
          <div class="dex-pic">
            <DexPic sprite={String(props.id)} shiny={props.shiny.shows(entry())} class="dex-sprite" />
          </div>
          <b class="dex-name">{entry().name}</b>
          <span class="dex-types">
            <For each={entry().types}>{(type) => <i class="dex-type" style={{ background: typeColor(type) }} data-tip={types.typeLabel(type)} />}</For>
          </span>
          <div class="dex-foot">
            <small class="muted dex-have" data-tip={entry().owned ? `Tienes ${entry().owned}` : EVOLVED_NOTE}>
              {entry().owned ? `×${entry().owned}` : 'Evolución'}
            </small>
            <ShinySwitch entry={entry()} shiny={props.shiny} />
          </div>
        </button>
      )}
    </Show>
  );
}

function GenerationTabs(props: { dex: PokedexData; selected: number; onSelect: (generation: number) => void }) {
  const tabs = [...props.dex.generations.map((_, generation) => generation), ALL_GENERATIONS];
  return (
    <div class="dex-gens" role="tablist" aria-label="Generación">
      <For each={tabs}>
        {(generation) => {
          const [first, last] = generationRange(props.dex, generation);
          const have = props.dex.entries.filter((entry) => entry.id >= first && entry.id <= last).length;
          const size = generationIds(props.dex, generation).length;
          return (
            <button type="button" role="tab" class="dex-gen" aria-selected={generation === props.selected ? 'true' : 'false'} onClick={() => props.onSelect(generation)}>
              <b>{generation === ALL_GENERATIONS ? 'Todas' : `Gen ${GEN_LABELS[generation]}`}</b>
              <small>{`${have}/${size}`}</small>
              <i class="dex-gen-bar" style={{ width: `${(have / size) * 100}%` }} />
            </button>
          );
        }}
      </For>
    </div>
  );
}

export function Pokedex(props: { dex: PokedexData }) {
  const dex = untrack(() => props.dex);
  const byId = new Map(dex.entries.map((entry) => [entry.id, entry]));
  const shiny = createShinyView();
  const [generation, setGeneration] = createSignal(startingGeneration(dex, storage.getItem(GENERATION_KEY)));
  const [ownership, setOwnership] = createSignal<Ownership>('all');
  const [query, setQuery] = createSignal('');
  const [openId, setOpenId] = createSignal<number | null>(null);
  const searching = () => query().trim() !== '';
  const ids = createMemo(() => generationIds(dex, searching() ? ALL_GENERATIONS : generation()));
  const shown = createMemo(() => ids().filter((id) => matchesFilter(id, byId.get(id), ownership(), query())));
  const count = () => (searching() ? `${shown().length} en toda la Pokédex` : registeredCount());
  const registeredCount = () => `${ids().filter((id) => byId.has(id)).length} de ${ids().length} registrados en ${generation() === ALL_GENERATIONS ? 'total' : `la generación ${GEN_LABELS[generation()]}`}`;
  const opened = () => {
    const id = openId();
    return id == null ? undefined : byId.get(id);
  };
  const percent = Math.round((dex.registered / dex.total) * 1000) / 10;
  let dialog!: HTMLDialogElement;

  const selectGeneration = (next: number) => {
    setGeneration(next);
    storage.setItem(GENERATION_KEY, String(next));
  };
  createEffect(opened, (entry) => {
    if (entry && !dialog.open) dialog.showModal();
  });

  return (
    <>
      <section class="dex-shell">
        <div class="dex-lights" aria-hidden="true">
          <i class="big" />
          <i class="r" />
          <i class="y" />
          <i class="g" />
        </div>
        <div class="dex-head">
          <h1>Pokédex</h1>
          <p>
            <b>{dex.registered}</b>
            {` de ${dex.total} registrados · ${percent}%`}
            <span class="dex-sep">·</span>
            <span class="nowrap">
              <Glyph name="sparkle" />
              {` ${plural(dex.shinies, 'shiny', 'shinies')}`}
            </span>
          </p>
        </div>
        <div class="dex-progress" role="progressbar" aria-valuemin="0" aria-valuemax={dex.total} aria-valuenow={dex.registered}>
          <i style={{ width: `${Math.max(percent, 0.5)}%` }} />
        </div>
      </section>
      <section>
        <GenerationTabs dex={dex} selected={searching() ? ALL_GENERATIONS : generation()} onSelect={selectGeneration} />
      </section>
      <div class="coll-bar dex-bar">
        <SearchField placeholder="Buscar por nombre o número…" aria-label="Buscar en la Pokédex" onInput={(event) => setQuery(event.currentTarget.value)} />
        <select aria-label="Mostrar" onChange={(event) => setOwnership(event.currentTarget.value as Ownership)}>
          <For each={Object.entries(OWNERSHIP)}>{([value, label]) => <option value={value}>{label}</option>}</For>
        </select>
        <span class="muted small">{count()}</span>
      </div>
      <div class="dex-grid">
        <For each={shown()} fallback={<p class="muted">Nada coincide con el filtro.</p>}>
          {(id) => <Tile id={id} entry={byId.get(id)} shiny={shiny} onOpen={setOpenId} />}
        </For>
      </div>
      <dialog
        ref={dialog}
        class="dex-dlg"
        onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
        onClose={() => setOpenId(null)}
      >
        <Show when={opened()} keyed>
          {(entry) => <DexDetail entry={entry} byId={byId} shiny={shiny} onOpen={setOpenId} onClose={() => dialog.close()} />}
        </Show>
      </dialog>
    </>
  );
}
