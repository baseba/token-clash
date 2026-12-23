import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import { MonCard } from '../../roster/MonCard.tsx';
import { Glyph } from '../../ui/Glyph.tsx';
import type { RosterMon } from '../../auth/session.ts';
import { CollectionBar, type RosterFilter, type RosterFilterUpdate } from './RosterFilters.tsx';
import { formLooks, type SpeciesCard } from './collection.ts';
import { LookPicker, LookSwitches, type ChangeLook } from './LookPicker.tsx';

export interface CollectionActions {
  selected: () => string | null;
  select: (uid: string) => void;
  toggle: (uid: string) => void;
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

function LooksDialog(props: { card: SpeciesCard | undefined; onChange: ChangeLook; onClose: () => void }) {
  let dialog!: HTMLDialogElement;
  const shown = createMemo<SpeciesCard | undefined>((previous) => props.card ?? previous);
  createEffect(
    () => props.card,
    (card) => {
      if (card && !dialog.open) dialog.showModal();
    },
  );
  return (
    <dialog ref={dialog} class="looks-dlg" aria-label="Elegir variante" onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()} onClose={() => props.onClose()}>
      <Show when={shown()}>
        {(card) => <LookPicker mon={card().shown} unlocked={card().unlocked} onChange={props.onChange} />}
      </Show>
      <button type="button" class="btn sm" onClick={() => dialog.close()}>
        Listo
      </button>
    </dialog>
  );
}

export function CollectionGrid(props: { shown: readonly SpeciesCard[]; total: number; team: readonly string[]; actions: CollectionActions; onLook: ChangeLook; allShiny: boolean | null; onAllShiny: (shiny: boolean) => void; filter: RosterFilter; onFilter: RosterFilterUpdate }) {
  const [choosing, setChoosing] = createSignal<number | null>(null);
  const choosingCard = createMemo(() => props.shown.find((card) => card.species === choosing()));
  const inParty = (mon: RosterMon) => props.team.includes(mon.uid);
  return (
    <section class="collection-board">
      <div class="coll-head">
        <h2>Tus Pokémon</h2>
        <Show when={props.allShiny !== null}>
          <label class="toggle-switch all-shiny" data-tip="Cambia todos los que tienes en ambos colores">
            <input type="checkbox" role="switch" checked={props.allShiny === true} onChange={(event) => props.onAllShiny(event.currentTarget.checked)} />
            <span class="toggle-track" aria-hidden="true">
              <i />
            </span>
            <span class="toggle-switch-label">
              <Glyph name="sparkle" /> Todos en shiny
            </span>
          </label>
        </Show>
      </div>
      <CollectionBar filter={props.filter} onChange={props.onFilter} shown={props.shown.length} total={props.total} />
      <div class="collection">
        <For each={props.shown} keyed={(card: SpeciesCard) => card.species} fallback={<p class="muted">Ningún Pokémon coincide con el filtro.</p>}>
          {(card) => (
            <MonCard
              mon={card().shown}
              badge={`#${card().shown.dex}`}
              ability={false}
              rarity={false}
              class={`coll-card${inParty(card().shown) ? ' in-party' : ''}${card().unlocked.some((mon) => mon.uid === props.actions.selected()) ? ' selected' : ''}`}
              label={`Editar a ${card().shown.name}`}
              sfx="none"
              onClick={() => props.actions.select(card().shown.uid)}
              extra={
                <>
                  <div class="look-row">
                    <Show when={formLooks(card().shown, card().unlocked).length > 1}>
                      <button
                        type="button"
                        class="look-count"
                        aria-label={`Elegir variante de ${card().shown.speciesName}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          setChoosing(card().species);
                        }}
                        onKeyDown={(event) => event.stopPropagation()}
                      >
                        {`${formLooks(card().shown, card().unlocked).length} variantes`}
                      </button>
                    </Show>
                    <LookSwitches mon={card().shown} unlocked={card().unlocked} onChange={props.onLook} />
                  </div>
                  <PartyToggleButton mon={card().shown} inParty={inParty(card().shown)} onToggle={() => props.actions.toggle(card().shown.uid)} />
                </>
              }
            />
          )}
        </For>
      </div>
      <LooksDialog card={choosingCard()} onChange={props.onLook} onClose={() => setChoosing(null)} />
    </section>
  );
}
