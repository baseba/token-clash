import { createEffect, For, onCleanup, Show } from 'solid-js';
import { SearchField } from '../../ui/SearchField.tsx';
import { typeColor } from '../../mon/TypeChips.tsx';
import { CATEGORY, MOVE_ORIGIN, MOVE_ORIGIN_FILTER, moveDesc } from '../../details/format.ts';
import { types } from '../../served.ts';
import { HIDDEN_POWER, shownMoves, type MoveOption, type MoveOrigin } from './collection.ts';
import { playClass } from '../../lib/play-class.ts';
import type { MonEditor } from './editor.ts';

const TYPE_SHIFT_MS = 800;

function TypeBadge(props: { type: string }) {
  return (
    <span class="type-badge" style={{ '--type': typeColor(props.type) }}>
      {types.typeLabel(props.type)}
    </span>
  );
}

type ShiftTargets = Set<HTMLElement>;

function useTypeShift(editor: MonEditor): ShiftTargets {
  const targets: ShiftTargets = new Set();
  createEffect(editor.shift, (shift) => {
    if (!shift) return;
    for (const target of targets) {
      target.style.setProperty('--from', typeColor(shift.from));
      playClass(target, 'type-shift', TYPE_SHIFT_MS);
    }
  });
  return targets;
}

function shiftRef(targets: ShiftTargets, move: MoveOption): ((el: HTMLElement) => void) | undefined {
  if (move.key !== HIDDEN_POWER) return undefined;
  let shown: HTMLElement | undefined;
  onCleanup(() => shown && targets.delete(shown));
  return (el) => {
    shown = el;
    targets.add(el);
  };
}

function DoublesOnlyBadge(props: { move: MoveOption }) {
  return (
    <Show when={props.move.doublesOnly}>
      <span class="chip doubles-only" data-tip="Solo funciona cuando hay dos Pokémon por lado: en Dobles y en 2 vs 2. En Individual no se puede usar.">
        Solo en 2v2
      </span>
    </Show>
  );
}

function FilledSlot(props: { editor: MonEditor; move: MoveOption; targets: ShiftTargets; slots: () => HTMLElement | undefined }) {
  const picked = props.move;
  return (
    <button
      type="button"
      class="move-slot"
      ref={shiftRef(props.targets, picked)}
      style={{ '--type': typeColor(picked.type) }}
      data-tip={moveDesc(picked)}
      data-tip-note="Clic para quitarlo"
      aria-label={`Quitar ${picked.name}`}
      onClick={() => props.editor.toggleMove(picked.key, props.slots())}
    >
      <span class="ms-top">
        <b>
          {picked.name}
          <DoublesOnlyBadge move={picked} />
        </b>
        <span class="ms-x">✕</span>
      </span>
      <span class="ms-meta">
        <TypeBadge type={picked.type} />
        <span>{`${CATEGORY[picked.category]}${picked.power ? ` · ${picked.power}` : ''} · PP ${picked.pp}`}</span>
      </span>
    </button>
  );
}

function MoveSlots(props: { editor: MonEditor; targets: ShiftTargets; slots: () => HTMLElement | undefined; ref: (el: HTMLElement) => void }) {
  const slots = () => Array.from({ length: props.editor.mon().maxMoves }, (_, slot) => props.editor.moveByKey().get(props.editor.build().moves[slot]));
  return (
    <div class="move-slots" ref={props.ref}>
      <For each={slots()} keyed={false}>
        {(move) => (
          <Show
            when={move()}
            keyed
            fallback={
              <div class="move-slot empty">
                <span>Libre: agrega uno de la lista</span>
              </div>
            }
          >
            {(picked) => <FilledSlot editor={props.editor} move={picked} targets={props.targets} slots={props.slots} />}
          </Show>
        )}
      </For>
    </div>
  );
}

function MoveRow(props: { editor: MonEditor; move: MoveOption; targets: ShiftTargets; slots: () => HTMLElement | undefined }) {
  const on = () => props.editor.build().moves.includes(props.move.key);
  const toggle = () => props.move.supported && props.editor.toggleMove(props.move.key, props.slots());
  return (
    <tr
      class={`${on() ? 'on' : ''}${props.move.supported ? '' : ' unsupported'}`}
      ref={shiftRef(props.targets, props.move)}
      tabindex={props.move.supported ? '0' : '-1'}
      aria-disabled={props.move.supported ? undefined : 'true'}
      onClick={toggle}
      onKeyDown={(event) => event.key === 'Enter' && toggle()}
    >
      <td class="origin">{props.move.origin === 'level' ? `Nv ${props.move.level}` : MOVE_ORIGIN[props.move.origin]}</td>
      <td class="mv-cell">
        <span class="check">{on() ? '✓' : ''}</span>
        <b>
          {props.move.name}
          <DoublesOnlyBadge move={props.move} />
        </b>
        <small>{props.move.supported ? moveDesc(props.move) : 'Sin efecto en Token Clash todavía'}</small>
      </td>
      <td>
        <TypeBadge type={props.move.type} />
      </td>
      <td class="cat">
        <span class={`cat-badge ${props.move.category}`}>{CATEGORY[props.move.category]}</span>
      </td>
      <td class="num">{props.move.power || '—'}</td>
      <td class="num">{props.move.accuracy ? `${props.move.accuracy}%` : '∞'}</td>
      <td class="num">{props.move.pp}</td>
    </tr>
  );
}

const MOVE_COLUMNS = ['Origen', 'Movimiento', 'Tipo', 'Cat.', 'Poder', 'Prec.', 'PP'];

export function MovePicker(props: { editor: MonEditor }) {
  let slots: HTMLElement | undefined;
  const targets = useTypeShift(props.editor);
  const rows = () => shownMoves(props.editor.movepool(), props.editor.filter(), types.typeLabel);
  const origins = () => (Object.entries(MOVE_ORIGIN_FILTER) as [MoveOrigin, string][]).filter(([key]) => props.editor.mon().movepool.some((move) => move.origin === key));
  return (
    <>
      <MoveSlots editor={props.editor} targets={targets} slots={() => slots} ref={(el) => (slots = el)} />
      <div class="table-tools">
        <SearchField placeholder="Buscar movimiento o tipo…" aria-label="Buscar movimiento" onInput={(event) => props.editor.setFilter({ query: event.currentTarget.value.trim() })} />
        <select aria-label="Origen del movimiento" onChange={(event) => props.editor.setFilter({ origin: event.currentTarget.value as MoveOrigin | 'all' })}>
          <option value="all">Todos los orígenes</option>
          <For each={origins()}>{([key, label]) => <option value={key}>{label}</option>}</For>
        </select>
        <label class="toggle">
          <input type="checkbox" checked onChange={(event) => props.editor.setFilter({ onlyUsable: event.currentTarget.checked })} /> Solo los que funcionan en Token Clash
        </label>
      </div>
      <div class="move-table-wrap">
        <table class={`move-table${props.editor.build().moves.length >= props.editor.mon().maxMoves ? ' is-full' : ''}`}>
          <thead>
            <tr>
              <For each={MOVE_COLUMNS}>{(column) => <th>{column}</th>}</For>
            </tr>
          </thead>
          <tbody>
            <For
              each={rows()}
              fallback={
                <tr>
                  <td colspan="7" class="muted empty-row">
                    Ningún movimiento coincide.
                  </td>
                </tr>
              }
            >
              {(move) => <MoveRow editor={props.editor} move={move} targets={targets} slots={() => slots} />}
            </For>
          </tbody>
        </table>
      </div>
    </>
  );
}
