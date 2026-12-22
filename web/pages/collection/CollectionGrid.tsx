import { createMemo, createSignal, For, Show } from 'solid-js';
import { MonCard } from '../../roster/MonCard.tsx';
import { CollectionBar, matchesRoster, NO_ROSTER_FILTER, type RosterFilter } from './RosterFilters.tsx';
import type { RosterMon } from '../../auth/session.ts';
import { filteredCards, type SpeciesCard } from './collection.ts';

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

export function CollectionGrid(props: { cards: readonly SpeciesCard[]; team: readonly string[]; actions: CollectionActions }) {
  const [filter, setFilter] = createSignal<RosterFilter>(NO_ROSTER_FILTER);
  const shown = createMemo(() => filteredCards(props.cards, (mon) => matchesRoster(filter(), mon)));
  const inParty = (mon: RosterMon) => props.team.includes(mon.uid);
  return (
    <section class="collection-board">
      <div class="coll-head">
        <h2>Tus Pokémon</h2>
      </div>
      <CollectionBar onChange={setFilter} shown={shown().length} total={props.cards.length} />
      <div class="collection">
        <For each={shown()} keyed={(card: SpeciesCard) => card.shown.uid} fallback={<p class="muted">Ningún Pokémon coincide con el filtro.</p>}>
          {(card) => (
            <MonCard
              mon={card().shown}
              stats
              badge={`#${card().dex}`}
              class={`coll-card${inParty(card().shown) ? ' in-party' : ''}${card().unlocked.some((mon) => mon.uid === props.actions.selected()) ? ' selected' : ''}`}
              label={`Editar a ${card().shown.name}`}
              sfx="none"
              onClick={() => props.actions.select(card().shown.uid)}
              onEdit={() => props.actions.rename(card().shown)}
              extra={
                <>
                  <Show when={card().unlocked.length > 1}>
                    <span class="look-count">{`${card().unlocked.length} variantes`}</span>
                  </Show>
                  <PartyToggleButton mon={card().shown} inParty={inParty(card().shown)} onToggle={() => props.actions.toggle(card().shown.uid)} />
                </>
              }
            />
          )}
        </For>
      </div>
    </section>
  );
}
