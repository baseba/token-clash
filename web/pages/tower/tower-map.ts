import { towerMap as towerMapModule } from '../../served.ts';
import { entriesOf, floorKindLabel, playerOverworld, ROOMS, type Entrance, type RoomKind, type TowerRun } from './tower.ts';

export interface ForkExit {
  side: 'up' | 'left' | 'right';
  col: number;
  row: number;
}

export interface Cast {
  id?: string;
  el: HTMLDivElement;
  ways: { upTo: number; from: number | string };
  arrive: () => Promise<void>;
  approach: () => Promise<void>;
  takeExit: (index: number) => Promise<void>;
  leave: () => Promise<void>;
  closeIn: () => Promise<void>;
  showdown: (portrait: Node, title: string) => Promise<void>;
}

interface MapScene {
  scene: string;
  seed: string;
  hero: string;
  foe: string | null;
  label: string;
  place: { name: string; detail: string };
  entrance: Entrance | null;
}

interface LabMap extends MapScene {
  stage: 'lab';
}

interface FloorMap extends MapScene {
  stage: 'fork' | 'rest' | 'arrive';
  boss: boolean;
  forks: number;
  from: string | number | null;
  compact: boolean;
}

export type MapOptions = LabMap | FloorMap;

const CAST_STEPS = ['arrive', 'approach', 'takeExit', 'leave', 'closeIn', 'showdown'] as const;

const isWays = (ways: unknown): ways is Cast['ways'] =>
  typeof ways === 'object' && ways !== null && 'upTo' in ways && typeof ways.upTo === 'number' && 'from' in ways && (typeof ways.from === 'number' || typeof ways.from === 'string');

const isCast = (drawn: unknown): drawn is Cast =>
  typeof drawn === 'object' &&
  drawn !== null &&
  'el' in drawn &&
  drawn.el instanceof HTMLDivElement &&
  'ways' in drawn &&
  isWays(drawn.ways) &&
  CAST_STEPS.every((step) => typeof Reflect.get(drawn, step) === 'function');

export function drawMap(options: MapOptions): Cast {
  const drawn: unknown = towerMapModule.towerMap(options as Parameters<typeof towerMapModule.towerMap>[0]);
  if (!isCast(drawn)) throw new Error('tower-map.js no devolvió un mapa');
  return drawn;
}

export const forkExits = (count: number): ForkExit[] => towerMapModule.forkExits(count) as ForkExit[];
const ZONES: readonly string[] = towerMapModule.ZONES;

export function floorCast(run: TowerRun, entrance: Entrance | null, cached: Cast | null): Cast {
  const floor = run.current;
  const choosing = run.status === 'climbing' && run.rooms.length > 0;
  const resting = run.status === 'resting';
  const lastStep = run.trail.find((step) => step.number === run.floor - 1);
  const stage = choosing ? 'fork' : resting ? 'rest' : 'arrive';
  const number = resting ? run.floor - 1 : run.floor;
  const id = `${run.id}:${number}:${stage}:${run.rooms.length}`;
  if (cached?.id === id && !entrance) return cached;
  const room: RoomKind | null = choosing ? null : resting ? (run.lastResult?.floor === number ? (run.lastResult.room ?? null) : null) : floor.room;
  const zone = room && ZONES.includes(room) ? room : null;
  const foe = choosing || (zone && zone !== 'hideout') ? null : resting ? (lastStep?.foe ?? null) : floor.foe;
  const kind = floorKindLabel(floor);
  const restPlace = zone && zone !== 'hideout' ? { name: ROOMS[zone].label, detail: `Piso ${number}` } : { name: 'Descanso', detail: `Piso ${number} superado` };
  const cast = drawMap({
    scene: zone ? `zone-${zone}` : resting ? (lastStep?.scene ?? floor.scene) : floor.scene,
    seed: `${run.id}:${number}`,
    from: entriesOf(run.id)[`${number}:${choosing ? 'fork' : 'floor'}`] ?? null,
    hero: playerOverworld(),
    foe: foe?.key ?? null,
    boss: stage === 'arrive' && floor.kind !== 'trainer',
    stage,
    forks: run.rooms.length,
    label: choosing ? 'El camino se divide' : foe ? `${foe.title} ${foe.name}` : resting ? restPlace.name : kind,
    place: resting ? restPlace : { name: `Piso ${number}`, detail: choosing ? 'El camino se divide' : kind },
    compact: resting && !zone,
    entrance,
  });
  cast.id = id;
  void cast.arrive();
  return cast;
}
