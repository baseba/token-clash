import { For, Show } from 'solid-js';
import { Glyph } from '../../components/Glyph.tsx';
import { AI_LABEL } from '../../lib/battle.ts';
import { overworld } from '../../served.ts';
import { pointsText } from '../stats/stats.ts';
import { FLOOR_ICON, floorLabel, floorPillText, twistOf, type TowerRun } from './tower.ts';
import type { DialogSpec, Tower } from './tower-store.ts';

export function TowerFloors(props: { run: TowerRun; ahead?: number }) {
  const steps = () => props.run.trail.filter((step) => step.number >= props.run.floor - 1 && step.number < props.run.floor + (props.ahead ?? Infinity));
  return (
    <div class="tw-floors">
      <For each={steps()}>
        {(step) => {
          const state = step.number < props.run.floor ? 'is-done' : step.number === props.run.floor && props.run.status !== 'resting' ? 'is-here' : '';
          return (
            <div class={`tw-floor ${state}${step.known ? '' : ' unknown'}`}>
              <Show when={step.known && step.foe} keyed fallback={<Glyph name={step.known || step.kind !== 'trainer' ? FLOOR_ICON[step.kind] : 'question'} />}>
                {(foe) => overworld.overworldSprite(foe.key, { facing: 'down', scale: 1 })}
              </Show>
              <span>{`Piso ${step.number} · ${floorLabel(step)}`}</span>
              <small>{state === 'is-done' ? '✓' : state === 'is-here' ? 'Ahora' : ''}</small>
            </div>
          );
        }}
      </For>
    </div>
  );
}

const floorsDialog = (run: TowerRun): DialogSpec => ({
  title: 'La torre',
  body: () => (
    <>
      <TowerFloors run={run} />
      <p class="nb-note">{`Tu tope de nivel en este piso: ${run.cap}. Superados: ${run.cleared}.`}</p>
    </>
  ),
});

export function FloorPill(props: { tower: Tower; run: TowerRun }) {
  return (
    <button type="button" class="tw-floor-pill" onClick={() => props.tower.openDialog(floorsDialog(props.run))}>
      <Glyph name="flag" />
      {floorPillText(props.run)}
    </button>
  );
}

export function TwistChip(props: { tower: Tower; run: TowerRun }) {
  return (
    <Show when={twistOf(props.run)}>
      {(twist) => (
        <button
          type="button"
          class="chip tw-twist"
          aria-label={`Rumor: ${twist().name}`}
          onClick={() =>
            props.tower.openDialog({
              title: twist().name,
              body: () => (
                <>
                  <p>{twist().text}</p>
                  <p class="nb-note">Cada subida trae un rumor distinto. Lo dijo el Profesor al empezar.</p>
                </>
              ),
            })
          }
        >
          <Glyph name={twist().icon} />
          <span class="tw-twist-name">{` ${twist().name}`}</span>
        </button>
      )}
    </Show>
  );
}

export const abandonDialog = (tower: Tower): DialogSpec => ({
  title: '¿Abandonar la subida?',
  body: (close) => (
    <>
      <p>Tu récord se queda con los pisos que ya superaste. No hay vuelta atrás.</p>
      <div class="tw-dlg-actions">
        <button class="btn" onClick={close}>
          Seguir subiendo
        </button>
        <button
          class="btn danger"
          onClick={async (event) => {
            if (await tower.call(event.currentTarget, '/api/tower', { method: 'DELETE' })) close();
          }}
        >
          <Glyph name="flag" /> Abandonar
        </button>
      </div>
    </>
  ),
});

export function TowerTop(props: { tower: Tower; run: TowerRun }) {
  return (
    <div class="tw-top">
      <FloorPill tower={props.tower} run={props.run} />
      <TwistChip tower={props.tower} run={props.run} />
      <span class="chip">{AI_LABEL[props.run.difficulty]}</span>
      <span class="chip" data-tip="Tus puntos en esta subida">
        <Glyph name="trophy" />
        {` ${pointsText(props.run.points ?? 0)}`}
      </span>
      <details class="tw-menu">
        <summary aria-label="Opciones">
          <Glyph name="menu" />
        </summary>
        <div class="tw-menu-list">
          <button class="btn ghost sm" onClick={() => props.tower.openDialog(abandonDialog(props.tower))}>
            <Glyph name="flag" /> Abandonar
          </button>
        </div>
      </details>
    </div>
  );
}
