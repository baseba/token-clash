import { untrack } from 'solid-js';
import type { AiLevel } from '../../lib/battle.ts';
import type { AbilityInfo, Gender, MoveView, NatureInfo, Stats } from '../../api/mon.ts';
import { me } from '../../auth/session.ts';
import { storage } from '../../state/storage.ts';
import { towerCast, types } from '../../served.ts';
import { FLOOR_LABEL, type FloorKind, type FloorScore, type TowerRecord } from '../stats/stats.ts';

export type RoomKind = 'trainer' | 'tough' | 'calm' | 'rest' | 'den' | 'hideout' | 'deal';
export type Entrance = 'walk' | 'fromBelow' | 'battle';

export interface Foe {
  key: string;
  title: string;
  name: string;
}

export interface LevelRange {
  min: number;
  max: number;
}

export interface EvoStep {
  id: number;
  name: string;
  sprite: string;
  level: number | null;
}

export interface Evolution {
  id: number;
  name: string;
  sprite: string;
}

export interface HeldItem {
  key: string;
  name: string;
  desc: string;
}

export interface OptionAbility extends AbilityInfo {
  key: string;
  hidden?: boolean;
}

export interface TowerMonView {
  uid?: string;
  name: string;
  speciesName: string;
  speciesId: number;
  types: string[];
  level: number;
  sprite: string;
  shiny: boolean;
  gender: Gender | null;
  stats: Stats;
  speciesBase?: Stats;
  evs?: Partial<Stats>;
  abilityInfo: AbilityInfo | null;
  natureInfo: NatureInfo | null;
  moves: MoveView[];
}

export type TowerMove = MoveView & { key: string };

export interface TowerMon extends TowerMonView {
  uid: string;
  exp: { now: number; from: number; to: number };
  known: TowerMove[];
  equipped: string[];
  item: HeldItem | null;
  ability: string | null;
  abilities: OptionAbility[];
  abilityOptions: OptionAbility[];
  line: EvoStep[];
  atCap: boolean;
  locked: { capsule: OptionAbility[]; patch: OptionAbility[] };
  stone: Evolution | null;
  cord: Evolution | null;
  evolvesInto: { id: number; name: string } | null;
  evolutionHeld: boolean;
}

export interface Offer {
  id: string;
  guide: { key: string; title: string; line?: string | null };
  level: number;
  mon: TowerMonView;
  line: EvoStep[];
}

export type RewardTier = 'common' | 'rare' | 'epic';

export interface Reward {
  id: string;
  kind: string;
  tier: RewardTier;
  fits: string[];
  reasons?: Record<string, string>;
  levels?: number;
  stat?: string;
  natures?: Record<string, string>;
  item?: string;
  moveInfo?: TowerMove;
  itemInfo?: HeldItem;
  statsAfter?: Record<string, Stats>;
  byStat?: Record<string, StatJudgement>;
}

export interface StatJudgement {
  fits: string[];
  reasons: Record<string, string>;
  statsAfter: Record<string, Stats>;
}

export interface Room {
  kind: RoomKind;
  label: string;
  icon: string;
  hint: string;
  foe: Foe | null;
  level: number;
  levels: LevelRange | null;
  types?: string[];
  teamSize: number;
  trained: boolean;
}

export interface Floor {
  kind: FloorKind;
  room: RoomKind | null;
  foe: Foe | null;
  types: string[];
  scene: string;
  level: number;
  levels: LevelRange | null;
  teamSize: number;
  trained: boolean;
  lines: { hello: string; lose: string };
}

export interface TrailStep {
  number: number;
  kind: FloorKind;
  known: boolean;
  scene?: string;
  foe?: Foe | null;
}

export interface Growth {
  uid: string;
  fromLevel: number;
  toLevel: number;
  fromSpecies: number;
  toSpecies: number;
  fromName: string;
  toName: string;
  fromSprite: string;
  toSprite: string;
  gender: Gender | null;
  statsBefore: Stats;
  statsAfter: Stats;
  learned: TowerMove[];
}

export interface Rival extends Foe {
  lose: string;
}

export interface FloorResult {
  floor: number;
  room?: RoomKind | null;
  rival: Rival | null;
  growth: Growth[];
}

interface RunBase {
  id: string;
  difficulty: AiLevel;
  length: number | null;
  floor: number;
  cleared: number;
  twist: string | null;
  points: number;
  log: FloorScore[];
  starters: number;
  cap: number;
  picks: number;
  rerolls: number;
  rooms: Room[];
  party: TowerMon[];
  offers: Offer[];
  rewards: Reward[];
  natures: NatureInfo[];
  current: Floor;
  trail: TrailStep[];
}

interface DraftingRun extends RunBase {
  status: 'drafting';
  room: null;
  challengeId: null;
  lastResult: null;
}

interface ClimbingRun extends RunBase {
  status: 'climbing';
  room: RoomKind | null;
  challengeId: string | null;
  lastResult: FloorResult | null;
}

interface RestingRun extends RunBase {
  status: 'resting';
  room: null;
  challengeId: null;
  lastResult: FloorResult;
}

interface ClearedRun extends RunBase {
  status: 'cleared';
  room: null;
  challengeId: null;
  lastResult: FloorResult;
}

interface LostRun extends RunBase {
  status: 'lost';
  room: RoomKind | null;
  challengeId: null;
  lastResult: FloorResult;
}

interface AbandonedRun extends RunBase {
  status: 'abandoned';
  room: RoomKind | null;
  challengeId: null;
  lastResult: FloorResult | null;
}

export type TowerRun = DraftingRun | ClimbingRun | RestingRun | ClearedRun | LostRun | AbandonedRun;

export interface TowerData {
  run: TowerRun | null;
  last: TowerRun | null;
  records: TowerRecord[];
}

export interface Twist {
  name: string;
  icon: string;
  text: string;
}

export const TOWER_PATH = '/torre';
export const NEW_CLIMB_PATH = '/?rival=torre';

export const PARTY_LIMIT: number = towerCast.PARTY_LIMIT;
export const PROFESSOR: { key: string; name: string } = towerCast.PROFESSOR;
export const PROFESSOR_LINES: { hello: string; picked: string; twist: string } = towerCast.PROFESSOR_LINES;
export const RECRUIT_LINE: string = towerCast.RECRUIT_LINE;
export const ROOMS: Record<RoomKind, { label: string }> = towerCast.ROOMS;
export const STOP_PEOPLE: Record<string, { speaker: string; lines: string[] }> = towerCast.STOP_PEOPLE;
export const TWISTS: Record<string, Twist> = towerCast.TWISTS;

export const FLOOR_ICON: Record<FloorKind, string> = { trainer: 'swords', gym: 'shield', elite: 'star', champion: 'crown' };

export const twistOf = (run: Pick<TowerRun, 'twist'>): Twist | null => (run.twist ? (TWISTS[run.twist] ?? null) : null);

export const playerOverworld = (): string => untrack(() => me()?.avatar) || 'player_m';

export const isDesk = (): boolean => matchMedia('(min-width: 900px)').matches;

export const joinNames = (list: readonly string[]): string => (list.length > 1 ? `${list.slice(0, -1).join(', ')} y ${list.at(-1)}` : (list[0] ?? ''));

export const levelsLabel = (levels: LevelRange | null | undefined, fallback: number): string => (!levels || levels.min === levels.max ? `Nv ${levels?.min ?? fallback}` : `Nv ${levels.min} a ${levels.max}`);

export const floorKindLabel = (floor: Pick<Floor, 'kind' | 'room'>): string => (floor.room && floor.room !== 'trainer' ? ROOMS[floor.room].label : FLOOR_LABEL[floor.kind]);

export function floorLabel(step: TrailStep): string {
  if (!step.known) return step.kind === 'trainer' ? '?' : FLOOR_LABEL[step.kind];
  if (step.kind !== 'trainer') return `${FLOOR_LABEL[step.kind]} · ${step.foe?.name ?? ''}`;
  return step.foe ? `${step.foe.title} ${step.foe.name}` : 'Ruta';
}

export const floorPillText = (run: TowerRun): string => (run.status === 'resting' ? `Piso ${run.floor - 1} ✓` : `Piso ${run.floor}${run.length ? ` de ${run.length}` : ''}`);

export const upcomingFoes = (run: TowerRun): { name: string; types: string[] }[] =>
  run.status === 'climbing' && run.room && run.current.foe && run.current.types.length ? [{ name: `${run.current.foe.title} ${run.current.foe.name}`, types: run.current.types }] : [];

export function leftBehind(run: TowerRun): string | null {
  const rewards = run.picks > 0 ? run.rewards.length : 0;
  const lost = [rewards ? (run.picks > 1 && rewards > 1 ? `${Math.min(run.picks, rewards)} premios por elegir` : 'un premio por elegir') : null, run.offers.length ? 'un Pokémon que quiere unirse a tu equipo' : null].filter((item): item is string =>
    Boolean(item),
  );
  return lost.length ? joinNames(lost) : null;
}

export const toPlayer = (text: string): string => text.replaceAll('{o}', /(^|_)f(_|$)/.test(playerOverworld()) ? 'a' : 'o');

export const lineFor = (lines: readonly string[], seed: string): string => lines[[...seed].reduce((hash, letter) => (hash * 31 + letter.charCodeAt(0)) >>> 0, 7) % lines.length];

export function stopLine(run: TowerRun): { speaker: string; text: string } | null {
  const person = run.lastResult?.room ? STOP_PEOPLE[run.lastResult.room] : undefined;
  if (!person || run.lastResult?.floor !== run.floor - 1) return null;
  return { speaker: person.speaker, text: toPlayer(lineFor(person.lines, `${run.id}:${run.floor}`)) };
}

export function typeDefense(monTypes: readonly string[]): { weak: [string, number][]; strong: [string, number][] } {
  const rows = Object.keys(types.TYPES).map((type): [string, number] => [type, types.effectiveness(type, [...monTypes])]);
  const list = (test: (times: number) => boolean) => rows.filter(([, times]) => test(times)).sort((a, b) => b[1] - a[1]);
  return { weak: list((times) => times >= 2), strong: list((times) => times < 1) };
}

export function matchupAgainst(party: readonly TowerMon[], foeTypes: readonly string[]): { strong: string[]; weak: string[] } {
  const hits = (mon: TowerMon) =>
    [...new Set([...mon.types, ...mon.known.filter((move) => mon.equipped.includes(move.key) && move.category !== 'status').flatMap((move) => move.type || [])])].filter((type) =>
      foeTypes.some((foeType) => types.effectiveness(type, [foeType]) >= 2),
    );
  const fears = (mon: TowerMon) => foeTypes.filter((type) => types.effectiveness(type, mon.types) >= 2);
  const describe = (word: string, by: (mon: TowerMon) => string[]) =>
    party
      .map((mon) => ({ mon, found: by(mon) }))
      .filter((entry) => entry.found.length)
      .map(({ mon, found }) => `${mon.name} (${word} ${found.map((type) => types.typeLabel(type)).join(', ')})`);
  return { strong: describe('con', hits), weak: describe('por', fears) };
}

export const resultKey = (run: TowerRun): string => `tw-seen:${run.id}:${run.lastResult?.floor}`;
export const recruitSkipKey = (run: TowerRun): string => `tw-recruit-skip:${run.id}:${run.floor}`;

export const sessionFlag = {
  get(key: string): boolean {
    try {
      return Boolean(sessionStorage.getItem(key));
    } catch {
      return false;
    }
  },
  set(key: string): void {
    try {
      sessionStorage.setItem(key, '1');
    } catch {
      return;
    }
  },
};

const TOWER_ENTRIES = 'tower-entries';

type Entries = Record<string, string | number>;

const isEntry = (from: unknown): from is string | number => typeof from === 'string' || typeof from === 'number';

const isEntries = (entries: unknown): entries is Entries => typeof entries === 'object' && entries !== null && !Array.isArray(entries) && Object.values(entries).every(isEntry);

export function entriesOf(runId: string): Entries {
  try {
    const saved: unknown = JSON.parse(storage.getItem(TOWER_ENTRIES) ?? 'null');
    if (typeof saved !== 'object' || saved === null || !('run' in saved) || saved.run !== runId || !('entries' in saved)) return {};
    return isEntries(saved.entries) ? saved.entries : {};
  } catch {
    return {};
  }
}

export const rememberEntry = (runId: string, key: string, from: string | number): void => {
  storage.setItem(TOWER_ENTRIES, JSON.stringify({ run: runId, entries: { ...entriesOf(runId), [key]: from } }));
};

let pendingEntrance: Entrance | null = null;

export const setEntrance = (entrance: Entrance | null): void => {
  pendingEntrance = entrance;
};

export const takeEntrance = (): Entrance | null => {
  const entrance = pendingEntrance;
  pendingEntrance = null;
  return entrance;
};
