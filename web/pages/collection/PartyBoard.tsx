import { createMemo, createSignal, For, Show, type Accessor } from 'solid-js';
import { BallFrame, NamePlate } from '../../components/PartyRow.tsx';
import { BATTLE_SIZE, PARTY_SIZE } from '../../lib/battle.ts';
import type { RosterMon } from '../../state/session.ts';

export interface PartyActions {
  selected: () => string | null;
  pop: () => string | null;
  select: (uid: string) => void;
  move: (from: number, to: number) => void;
  remove: (uid: string) => void;
}

const sameIds = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

function PartyCell(props: { mon: RosterMon; slot: number; size: number; actions: PartyActions; drag: { from: number | null } }) {
  const [dragging, setDragging] = createSignal(false);
  const [dropTarget, setDropTarget] = createSignal(false);
  const uid = () => props.mon.uid;
  return (
    <div
      class={`party-cell${uid() === props.actions.selected() ? ' selected' : ''}${uid() === props.actions.pop() ? ' pop' : ''}${dragging() ? ' dragging' : ''}${dropTarget() ? ' drop-target' : ''}`}
      draggable="true"
      tabindex="0"
      role="button"
      data-sfx="none"
      aria-label={`${props.mon.name}, puesto ${props.slot + 1}. Enter para editar.`}
      onClick={() => props.actions.select(uid())}
      onKeyDown={(event) => {
        if (event.key === 'Enter') props.actions.select(uid());
        if (event.key === 'ArrowLeft' && props.slot > 0) props.actions.move(props.slot, props.slot - 1);
        if (event.key === 'ArrowRight' && props.slot < props.size - 1) props.actions.move(props.slot, props.slot + 1);
      }}
      onDragStart={(event) => {
        props.drag.from = props.slot;
        if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
        setDragging(true);
      }}
      onDragEnd={() => {
        props.drag.from = null;
        setDragging(false);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        setDropTarget(true);
      }}
      onDragLeave={() => setDropTarget(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDropTarget(false);
        if (props.drag.from !== null && props.drag.from !== props.slot) props.actions.move(props.drag.from, props.slot);
        props.drag.from = null;
      }}
    >
      <span class="slot-num">{props.slot + 1}</span>
      <Show when={props.slot === 0}>
        <span class="lead-tag">Líder</span>
      </Show>
      <BallFrame mon={props.mon} />
      <NamePlate mon={props.mon} />
      <button
        class="cell-remove"
        type="button"
        data-sfx="remove"
        data-tip="Quitar del equipo"
        aria-label={`Quitar a ${props.mon.name}`}
        onClick={(event) => {
          event.stopPropagation();
          props.actions.remove(uid());
        }}
        onKeyDown={(event) => event.stopPropagation()}
      >
        ✕
      </button>
    </div>
  );
}

export function PartyBoard(props: { party: readonly RosterMon[]; actions: PartyActions; ref: (el: HTMLElement) => void }) {
  const drag = { from: null as number | null };
  const ids = createMemo(() => props.party.map((mon) => mon.uid), { equals: sameIds });
  const byId = createMemo(() => new Map(props.party.map((mon) => [mon.uid, mon])));
  const empty = () => Array.from({ length: Math.max(0, PARTY_SIZE - props.party.length) }, (_, i) => i);
  return (
    <>
      <div class="team-head">
        <h2>
          Tu equipo <span class="party-count">{`${props.party.length}/${PARTY_SIZE}`}</span>
        </h2>
      </div>
      <section class="party-board">
        <div class="party-row" ref={props.ref}>
          <For each={ids()}>
            {(uid: string, slot: Accessor<number>) => (
              <Show when={byId().get(uid)}>{(mon) => <PartyCell mon={mon()} slot={slot()} size={ids().length} actions={props.actions} drag={drag} />}</Show>
            )}
          </For>
          <For each={empty()}>
            {() => (
              <div class="party-cell empty" aria-label="Elige un Pokémon de tu colección">
                <BallFrame mon={null} />
                <div class="name-plate">
                  <b>???</b>
                </div>
              </div>
            )}
          </For>
        </div>
        <p class="hint">{`Arrastra para ordenar · el líder abre la pelea · antes de cada combate eliges ${BATTLE_SIZE} de estos ${PARTY_SIZE}`}</p>
      </section>
    </>
  );
}
