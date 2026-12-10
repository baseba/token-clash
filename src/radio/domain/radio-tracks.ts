import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as radio from '../../../shared/radio.js';
import { notFound, unavailable } from '../../shared/domain/errors.js';
import { PROJECT_ROOT } from '../../shared/paths.js';

export type RadioTrackId = string;

export const STATION_NAME_MAX: number = radio.STATION_NAME_MAX;
export const STATION_QUEUE_MAX: number = radio.STATION_QUEUE_MAX;

export const RADIO_TRACK_IDS = (radio.RADIO_TRACKS as readonly { id: RadioTrackId }[]).map((track) => track.id) as [RadioTrackId, ...RadioTrackId[]];

const DURATIONS_FILE = 'src/radio/data/radio-durations.json';

const isDurationTable = (value: unknown): value is Record<RadioTrackId, number> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && Object.values(value).every((duration) => typeof duration === 'number' && Number.isFinite(duration));

export function durationsIn(json: unknown): Record<RadioTrackId, number> {
  if (!isDurationTable(json)) throw unavailable(`${DURATIONS_FILE} no es una tabla de duraciones: corre npm run radio.`);
  return json;
}

const MEASURED = durationsIn(JSON.parse(readFileSync(join(PROJECT_ROOT, DURATIONS_FILE), 'utf8')));

export function trackDurations(ids: readonly RadioTrackId[], measured: Record<RadioTrackId, number>): Map<RadioTrackId, number> {
  const unmeasured = ids.filter((id) => !(measured[id] > 0));
  if (unmeasured.length) throw unavailable(`Faltan las duraciones de ${unmeasured.join(', ')} en ${DURATIONS_FILE}: corre npm run radio.`);
  return new Map(ids.map((id) => [id, measured[id]]));
}

const DURATIONS = trackDurations(RADIO_TRACK_IDS, MEASURED);

export const isRadioTrack = (id: RadioTrackId): boolean => DURATIONS.has(id);

export function radioTrackDuration(id: RadioTrackId): number {
  const duration = DURATIONS.get(id);
  if (duration === undefined) throw notFound(`La canción ${id} no está en la radio.`);
  return duration;
}
