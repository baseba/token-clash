import { For, Show } from 'solid-js';
import { types } from '../../served.ts';
import type { RosterMon } from '../../auth/session.ts';
import { SearchField } from '../../ui/SearchField.tsx';

const TRAITS = { team: 'En tu equipo', variants: 'Con variantes', shiny: 'Shiny' };
const ORDERS = { number: 'Por número', name: 'Por nombre', stats: 'Por stats totales' };

export interface RosterFilter {
  query: string;
  type: string;
  team: boolean;
  variants: boolean;
  shiny: boolean;
  order: keyof typeof ORDERS;
}

export const NO_ROSTER_FILTER: RosterFilter = { query: '', type: '', team: false, variants: false, shiny: false, order: 'number' };

const isNumber = (query: string, dex: number): boolean => /^#?\d+$/.test(query) && Number(query.replace('#', '')) === dex;

const searched = (filter: RosterFilter): string => filter.query.trim().toLowerCase();

const narrows = (filter: RosterFilter): boolean => Boolean(searched(filter) || filter.type || filter.team || filter.variants || filter.shiny);

export function matchesRoster(filter: RosterFilter, mon: Pick<RosterMon, 'name' | 'speciesName' | 'types' | 'shiny' | 'dex'>): boolean {
  const query = searched(filter);
  const named = !query || mon.name.toLowerCase().includes(query) || mon.speciesName.toLowerCase().includes(query) || isNumber(query, mon.dex);
  return named && (!filter.type || mon.types.includes(filter.type)) && (!filter.shiny || mon.shiny);
}

const shownCount = (shown: number, total: number): string => (shown === total ? `${total} Pokémon` : `${shown} de ${total}`);

export type RosterFilterUpdate = (update: (filter: RosterFilter) => RosterFilter) => void;

export function CollectionBar(props: { filter: RosterFilter; onChange: RosterFilterUpdate; shown: number; total: number }) {
  const set = (change: Partial<RosterFilter>) => props.onChange((filter) => ({ ...filter, ...change }));
  return (
    <div class="coll-bar">
      <div class="coll-filters">
        <SearchField placeholder="Buscar por nombre o número…" aria-label="Buscar Pokémon" value={props.filter.query} onInput={(event) => set({ query: event.currentTarget.value })} />
        <select aria-label="Filtrar por tipo" value={props.filter.type} onChange={(event) => set({ type: event.currentTarget.value })}>
          <option value="">Todos los tipos</option>
          <For each={Object.keys(types.TYPES)}>{(type) => <option value={type}>{types.typeLabel(type)}</option>}</For>
        </select>
        <select aria-label="Ordenar" value={props.filter.order} onChange={(event) => set({ order: event.currentTarget.value as RosterFilter['order'] })}>
          <For each={Object.entries(ORDERS)}>{([value, label]) => <option value={value}>{label}</option>}</For>
        </select>
      </div>
      <div class="coll-traits" role="group" aria-label="Mostrar solo">
        <For each={Object.keys(TRAITS) as (keyof typeof TRAITS)[]}>
          {(trait) => (
            <button type="button" class="trait-chip" aria-pressed={props.filter[trait] ? 'true' : 'false'} onClick={() => props.onChange((filter) => ({ ...filter, [trait]: !filter[trait] }))}>
              {TRAITS[trait]}
            </button>
          )}
        </For>
        <Show when={narrows(props.filter)}>
          <button type="button" class="trait-clear" onClick={() => props.onChange((filter) => ({ ...NO_ROSTER_FILTER, order: filter.order }))}>
            Limpiar filtros
          </button>
        </Show>
        <span class="coll-count" aria-live="polite">
          {shownCount(props.shown, props.total)}
        </span>
      </div>
    </div>
  );
}
