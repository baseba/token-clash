import { Show } from 'solid-js';
import { Glyph } from '../../ui/Glyph.tsx';
import { Sprite } from '../../mon/Sprite.tsx';
import { ago, tokensM } from '../../lib/format.ts';
import { duplicateLabel, RECYCLE_RARITY, type DuplicateMon, type RecycledMon } from './recycling.ts';

type CardEvent<Event> = Event & { currentTarget: HTMLDivElement };

export function DuplicateCard(props: { mon: DuplicateMon; onGrab: (event: CardEvent<PointerEvent>) => void; onShred: (card: HTMLDivElement) => void }) {
  return (
    <div
      class={`duplicate-card rarity-${props.mon.rarity}${props.mon.shiny ? ' is-shiny' : ''}`}
      tabindex="0"
      role="button"
      aria-label={duplicateLabel(props.mon)}
      data-tip={`${props.mon.name}${props.mon.shiny ? ' (shiny)' : ''} · Nv ${props.mon.level}`}
      data-tip-note="Arrástralo a la trituradora"
      onPointerDown={(event) => props.onGrab(event)}
      onKeyDown={(event) => event.key === 'Enter' && props.onShred(event.currentTarget)}
    >
      <div>
        <Sprite mon={{ sprite: props.mon.sprite, shiny: props.mon.shiny, gender: props.mon.gender }} />
      </div>
      <b>{props.mon.name}</b>
      <span class={`rarity-tag recycle-${props.mon.rarity}`}>{RECYCLE_RARITY[props.mon.rarity]}</span>
      <span class="duplicate-reward">{`+${tokensM(props.mon.tokens)}`}</span>
    </div>
  );
}

export function NoDuplicates() {
  return (
    <p class="muted recycle-empty">
      No tienes repetidos por triturar. Los repetidos son copias de la misma especie y variante que ya tienes en tu colección; aparecen al subir tu save.{' '}
      <a href="/coleccion" data-link="">
        Subir save en Colección →
      </a>
    </p>
  );
}

export function HistoryRow(props: { row: RecycledMon }) {
  return (
    <div class="recycle-row">
      <div class="recycle-row-sprite">
        <Sprite mon={{ sprite: props.row.sprite, shiny: props.row.shiny, gender: props.row.gender }} />
      </div>
      <span>
        <b>{props.row.name}</b>
        <Show when={props.row.shiny}>
          {' '}
          <Glyph name="sparkle" label="Shiny" />
        </Show>
        <small class="muted">{` · ${RECYCLE_RARITY[props.row.rarity]} · ${ago(props.row.at)}`}</small>
      </span>
      <b class="recycle-row-tokens">{`+${tokensM(props.row.tokens)}`}</b>
    </div>
  );
}

export function ShredConfirm(props: { mon: DuplicateMon; onCancel: () => void; onConfirm: () => void }) {
  return (
    <div class="confirm-body">
      <h2>
        ¿Triturar{' '}
        <Show when={props.mon.shiny}>
          <Glyph name="sparkle" label="Shiny" />{' '}
        </Show>
        {props.mon.name}?
      </h2>
      <p>Es una copia repetida: sale de tu colección y ganas sus tokens. No se puede deshacer.</p>
      <div class="row confirm-actions">
        <button class="btn" type="button" onClick={() => props.onCancel()}>
          Cancelar
        </button>
        <button class="btn primary" type="button" onClick={() => props.onConfirm()}>
          <Glyph name="recycle" />
          {` Triturar · +${tokensM(props.mon.tokens)}`}
        </button>
      </div>
    </div>
  );
}
