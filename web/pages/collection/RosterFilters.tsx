import { For } from 'solid-js';
import { types } from '../../served.ts';
import type { MonView } from '../../api/mon.ts';
import { SearchField } from '../../ui/SearchField.tsx';

export interface RosterFilter {
  query: string;
  type: string;
  shiny: '' | 'shiny' | 'plain';
}

export const NO_ROSTER_FILTER: RosterFilter = { query: '', type: '', shiny: '' };

export const matchesRoster = (filter: RosterFilter, mon: Pick<MonView, 'name' | 'speciesName' | 'types' | 'shiny'>): boolean =>
  (!filter.query || mon.name.toLowerCase().includes(filter.query) || mon.speciesName.toLowerCase().includes(filter.query)) &&
  (!filter.type || mon.types.includes(filter.type)) &&
  (!filter.shiny || (filter.shiny === 'shiny') === Boolean(mon.shiny));

export const shownCount = (shown: number, total: number): string => (shown === total ? `${total} Pokémon` : `${shown} de ${total}`);

export type RosterFilterUpdate = (update: (filter: RosterFilter) => RosterFilter) => void;

export function RosterFilters(props: { onChange: RosterFilterUpdate }) {
  const set = (change: Partial<RosterFilter>) => props.onChange((filter) => ({ ...filter, ...change }));
  return (
    <div class="coll-filters">
      <SearchField placeholder="Buscar por nombre…" aria-label="Buscar Pokémon" onInput={(event) => set({ query: event.currentTarget.value.trim().toLowerCase() })} />
      <select aria-label="Filtrar por tipo" onChange={(event) => set({ type: event.currentTarget.value })}>
        <option value="">Todos los tipos</option>
        <For each={Object.keys(types.TYPES)}>{(type) => <option value={type}>{types.typeLabel(type)}</option>}</For>
      </select>
      <select aria-label="Filtrar shiny" onChange={(event) => set({ shiny: event.currentTarget.value as RosterFilter['shiny'] })}>
        <option value="">Shiny y normales</option>
        <option value="shiny">Solo shiny</option>
        <option value="plain">Solo normales</option>
      </select>
    </div>
  );
}

export function CollectionBar(props: { onChange: RosterFilterUpdate; shown: number; total: number }) {
  return (
    <div class="coll-bar">
      <RosterFilters onChange={props.onChange} />
      <span class="coll-count">{shownCount(props.shown, props.total)}</span>
    </div>
  );
}
