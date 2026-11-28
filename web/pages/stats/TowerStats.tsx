import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import { Portal } from '@solidjs/web';
import { api } from '../../api/client.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { AI_LABEL, type AiLevel } from '../../lib/battle.ts';
import { overworld, towerCast } from '../../served.ts';
import { Fold } from './Fold.tsx';
import { climbSummary, DIFFICULTY_MULTIPLIER, firstTowerLevel, FLOOR_LABEL, lengthLabel, pointsText, towerLevels, type FloorScore, type TowerRecord } from './stats.ts';
import { isMe } from './Trainers.tsx';

const TOWER_NOTE = 'La mejor subida de cada jugador en cada dificultad. Toca a alguien para ver sus puntos piso por piso.';
const TOWER_RANKING_SIZE = 15;
const ROOMS: Record<string, { label: string }> = towerCast.ROOMS;

export const fetchTowerRecords = (): Promise<TowerRecord[]> =>
  api<{ records: TowerRecord[] }>('/api/tower/records').then(
    (response) => response.records,
    () => [],
  );

const roomLabel = (entry: FloorScore): string => (entry.room && entry.room !== 'trainer' ? ROOMS[entry.room]?.label : FLOOR_LABEL[entry.kind]) ?? '';

function TowerScoreSheet(props: { record: TowerRecord; onClose: () => void }) {
  let dialog!: HTMLDialogElement;
  const title = () => `${props.record.name} · ${pointsText(props.record.points)}`;
  createEffect(
    () => undefined,
    () => dialog.showModal(),
  );
  return (
    <dialog ref={dialog} class="info-dlg tw-dlg" aria-label={title()} onClick={(event) => event.target === event.currentTarget && dialog.close()} onClose={() => props.onClose()}>
      <div class="tw-dlg-body">
        <span class="tw-grab" aria-hidden="true" />
        <div class="tw-dlg-head">
          <h2>{title()}</h2>
          <button type="button" class="info-close" aria-label="Cerrar" onClick={() => dialog.close()}>
            ×
          </button>
        </div>
        <p class="nb-note">
          {`${AI_LABEL[props.record.difficulty]} (×${DIFFICULTY_MULTIPLIER[props.record.difficulty]}) · ${climbSummary(props.record)}. Cada piso suma sus puntos (ruta 100, gimnasio 300, Alto Mando 450, campeón 800) más el equipo rival (nivel × stats base), por el camino y la dificultad.`}
        </p>
        <div class="list rank-list tw-score-list">
          <For each={props.record.log}>
            {(entry) => (
              <div class="item">
                <span class="row">
                  <span class="rank">{entry.floor}</span>
                  <span class="rank-who">
                    <strong>{entry.rival ?? roomLabel(entry)}</strong>
                    <small class="muted">{`${roomLabel(entry)} · ${entry.base} + ${entry.team} equipo × ${entry.multiplier.toLocaleString('es')}`}</small>
                  </span>
                </span>
                <span class="chip">{pointsText(entry.points)}</span>
              </div>
            )}
          </For>
        </div>
      </div>
    </dialog>
  );
}

export function TowerStatsCard(props: { records: TowerRecord[] }) {
  const levels = createMemo(() => towerLevels(props.records));
  const [picked, setPicked] = createSignal<AiLevel>();
  const shown = () => picked() ?? firstTowerLevel(levels());
  const [sheet, setSheet] = createSignal<TowerRecord | null>(null);
  return (
    <Fold
      title="La Torre"
      icon="flag"
      note={
        <span class="muted small" tabindex="0" data-tip={TOWER_NOTE}>
          Por puntos, separado por dificultad
        </span>
      }
    >
      <Show when={props.records.length} fallback={<p class="muted">Nadie ha superado un piso todavía. Sube desde el inicio.</p>}>
        <div class="segmented" role="group" aria-label="Dificultad">
          <For each={levels()}>
            {(level) => (
              <button type="button" class="seg-item" aria-pressed={level === shown() ? 'true' : 'false'} onClick={() => setPicked(level)}>
                {AI_LABEL[level]}
                <small>{` ×${DIFFICULTY_MULTIPLIER[level]}`}</small>
              </button>
            )}
          </For>
        </div>
        <div class="list rank-list">
          <For each={props.records.filter((record) => record.difficulty === shown()).slice(0, TOWER_RANKING_SIZE)}>
            {(record, i) => (
              <button type="button" class={`item tw-rank-item${isMe({ id: record.trainerId }) ? ' is-me' : ''}`} onClick={() => setSheet(record)}>
                <span class="row">
                  <span class="rank">{`#${i() + 1}`}</span>
                  {overworld.overworldSprite(record.avatar || 'player_m', { facing: 'down', scale: 1 })}
                  <span class="rank-who">
                    <strong>{record.name}</strong>
                    <small class="muted">{record.finished ? `Completó ${lengthLabel(record.length)}` : `Piso ${record.cleared} · ${lengthLabel(record.length)}`}</small>
                  </span>
                </span>
                <span class="chip">
                  <Glyph name="trophy" />
                  {` ${pointsText(record.points)}`}
                </span>
              </button>
            )}
          </For>
        </div>
      </Show>
      <Portal>
        <Show when={sheet()} keyed>
          {(record) => <TowerScoreSheet record={record} onClose={() => setSheet(null)} />}
        </Show>
      </Portal>
    </Fold>
  );
}

export function BestClimbsCard(props: { climbs: TowerRecord[] }) {
  return (
    <Fold title="La Torre" icon="flag">
      <div class="list">
        <For each={props.climbs}>
          {(climb) => (
            <div class="item">
              <span class="num-label">
                {AI_LABEL[climb.difficulty]}
                <small class="muted">{climbSummary(climb)}</small>
              </span>
              <strong class="num-value">{pointsText(climb.points)}</strong>
            </div>
          )}
        </For>
      </div>
    </Fold>
  );
}
