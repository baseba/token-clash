import { createMemo, createSignal, For } from 'solid-js';
import { MonCard } from '../../components/MonCard.tsx';
import { CollectionBar, matchesRoster, NO_ROSTER_FILTER, type RosterFilter } from '../../components/RosterFilters.tsx';
import type { RosterMon } from '../../state/session.ts';

export interface CollectionActions {
  selected: () => string | null;
  select: (uid: string) => void;
  toggle: (uid: string) => void;
  rename: (mon: RosterMon) => void;
}

function PartyToggleButton(props: { mon: RosterMon; inParty: boolean; onToggle: () => void }) {
  return (
    <button
      class={`col-add${props.inParty ? ' on' : ''}`}
      type="button"
      data-sfx={props.inParty ? 'remove' : 'add'}
      data-tip={props.inParty ? 'Quitar del equipo' : 'Agregar al equipo'}
      aria-label={props.inParty ? `Quitar a ${props.mon.name} del equipo` : `Agregar a ${props.mon.name} al equipo`}
      onClick={(event) => {
        event.stopPropagation();
        props.onToggle();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {props.inParty ? '✓' : '+'}
    </button>
  );
}

export function CollectionGrid(props: { roster: readonly RosterMon[]; team: readonly string[]; actions: CollectionActions }) {
  const [filter, setFilter] = createSignal<RosterFilter>(NO_ROSTER_FILTER);
  const shown = createMemo(() => props.roster.filter((mon) => matchesRoster(filter(), mon)));
  const inParty = (mon: RosterMon) => props.team.includes(mon.uid);
  return (
    <section class="collection-board">
      <div class="coll-head">
        <h2>Tus Pokémon</h2>
      </div>
      <CollectionBar onChange={setFilter} shown={shown().length} total={props.roster.length} />
      <div class="collection">
        <For each={shown()} keyed={(mon: RosterMon) => mon.uid} fallback={<p class="muted">Ningún Pokémon coincide con el filtro.</p>}>
          {(mon) => (
            <MonCard
              mon={mon()}
              stats
              badge={`#${mon().speciesId}`}
              class={`coll-card${inParty(mon()) ? ' in-party' : ''}${mon().uid === props.actions.selected() ? ' selected' : ''}`}
              label={`Editar a ${mon().name}`}
              sfx="none"
              onClick={() => props.actions.select(mon().uid)}
              onEdit={() => props.actions.rename(mon())}
              extra={<PartyToggleButton mon={mon()} inParty={inParty(mon())} onToggle={() => props.actions.toggle(mon().uid)} />}
            />
          )}
        </For>
      </div>
    </section>
  );
}
