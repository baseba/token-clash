import { createEffect, For, Show } from 'solid-js';
import { Glyph } from '../../../../ui/Glyph.tsx';
import type { FieldView } from '../battle.ts';
import { ROOM, ROOM_DESC, TERRAIN, TERRAIN_DESC, WEATHER, WEATHER_DESC } from './engine/narration.ts';

const FIELD_ICONS = 4;
const FIELD_ICONS_NARROW = 2;
const narrowScreen = () => matchMedia('(max-width: 520px)').matches;

export interface FieldState {
  icon: string;
  name: string;
  detail: string | null;
}

export function fieldStates(field: FieldView | null | undefined): FieldState[] {
  const shown = field || {};
  const states: (FieldState | null)[] = [
    shown.weather
      ? {
          icon: WEATHER[shown.weather]?.icon ?? 'sun',
          name: `${WEATHER[shown.weather]?.name ?? shown.weather}${shown.weatherSuppressed ? ' (sin efecto)' : ''}`,
          detail: shown.weatherSuppressed ? 'Una habilidad anula los efectos del clima.' : (WEATHER_DESC[shown.weather] ?? null),
        }
      : null,
    shown.terrain ? { icon: TERRAIN[shown.terrain]?.icon ?? 'leaf', name: TERRAIN[shown.terrain]?.name ?? shown.terrain, detail: TERRAIN_DESC[shown.terrain] ?? null } : null,
    ...Object.keys(shown.rooms || {})
      .filter((key) => ROOM[key])
      .map((key) => ({ icon: ROOM[key].icon, name: ROOM[key].name, detail: ROOM_DESC[key] ?? ROOM[key].start })),
  ];
  return states.filter((state): state is FieldState => Boolean(state));
}

export function FieldPill(props: { field: FieldView | null | undefined; onOpen: () => void }) {
  const states = () => fieldStates(props.field);
  const names = () => states().map((state) => state.name);
  const icons = () => [...new Set(states().map((state) => state.icon))];
  const room = () => (narrowScreen() ? FIELD_ICONS_NARROW : FIELD_ICONS);
  return (
    <button
      type="button"
      class="field-pill"
      hidden={!states().length}
      aria-label={props.field ? `Estado del campo: ${names().join(', ')}. Toca para ver el detalle.` : undefined}
      data-tip={props.field ? names().join(' · ') : undefined}
      onClick={() => props.onOpen()}
    >
      <For each={icons().slice(0, room())}>{(icon) => <Glyph name={icon} />}</For>
      <Show when={icons().length > room()}>
        <span class="field-more">{`+${icons().length - room()}`}</span>
      </Show>
    </button>
  );
}

export function FieldDialog(props: { field: FieldView | null | undefined; onClose: () => void }) {
  let dialog!: HTMLDialogElement;
  createEffect(
    () => undefined,
    () => {
      if (!dialog.open) dialog.showModal();
    },
  );
  return (
    <dialog ref={dialog} class="info-dlg tw-dlg" aria-label="Estado del campo" onClick={(event) => event.target === event.currentTarget && dialog.close()} onClose={() => props.onClose()}>
      <div class="tw-dlg-body">
        <span class="tw-grab" aria-hidden="true" />
        <div class="tw-dlg-head">
          <h2>Estado del campo</h2>
          <button type="button" class="info-close" aria-label="Cerrar" onClick={() => dialog.close()}>
            ×
          </button>
        </div>
        <ul class="field-list">
          <For each={fieldStates(props.field)}>
            {(state) => (
              <li class="field-row">
                <span class="field-row-icon">
                  <Glyph name={state.icon} />
                </span>
                <div>
                  <b>{state.name}</b>
                  <Show when={state.detail}>
                    <p class="muted">{state.detail}</p>
                  </Show>
                </div>
              </li>
            )}
          </For>
        </ul>
        <p class="nb-note">Afecta a los dos equipos. Las trampas y pantallas de cada equipo se ven en la tarjeta de su Pokémon.</p>
      </div>
    </dialog>
  );
}
