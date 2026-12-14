export type StatKey = 'hp' | 'atk' | 'def' | 'satk' | 'sdef' | 'spd';
export type Stats = Record<StatKey, number>;
export type BoostKey = Exclude<StatKey, 'hp'> | 'acc' | 'eva';
export type Boosts = Partial<Record<BoostKey, number>>;
export type MajorStatus = 'brn' | 'par' | 'psn' | 'tox' | 'slp' | 'frz';
export type MoveCategory = 'physical' | 'special' | 'status';
export type Rarity = 'common' | 'uncommon' | 'rare' | 'legendary';
export type Gender = 'male' | 'female';

export interface AbilityInfo {
  key?: string;
  name: string;
  desc: string;
  inert?: string;
}

interface NatureName {
  key: string;
  name: string;
}

export type NatureInfo = (NatureName & { up: StatKey; down: StatKey }) | (NatureName & { up: null; down: null });

type SecondaryEffect = { boosts: Boosts } | { self: Boosts } | { status: MajorStatus } | { flinch: true } | { confuse: true };

export type MoveSecondary = SecondaryEffect & { chance: number };

interface MoveBasics {
  key?: string;
  id?: string;
  name: string;
  desc: string;
  type: string | null;
  power: number;
  accuracy?: number | null;
  pp?: number;
  priority?: number;
  contact?: boolean;
  doublesOnly?: boolean;
}

interface AttackMoveView extends MoveBasics {
  category: Exclude<MoveCategory, 'status'>;
  multihit?: boolean;
  crit?: number;
  secondary?: MoveSecondary[];
  self?: Boosts;
  recoil?: number;
  drain?: number;
  breaksScreens?: boolean;
}

interface StatusMoveView extends MoveBasics {
  category: 'status';
}

export type MoveView = AttackMoveView | StatusMoveView;

export interface SpriteView {
  sprite: string;
  shiny: boolean;
  gender?: Gender | null;
  rarity?: Rarity;
  floats?: boolean;
}

export interface MonView extends SpriteView {
  name: string;
  speciesName: string;
  rarity: Rarity;
  level: number;
  types: string[];
  gender: Gender | null;
  abilityInfo: AbilityInfo | null;
  stats: Stats;
}

export interface FighterView extends Omit<MonView, 'stats'> {
  stats: Pick<Stats, 'hp'> & Partial<Stats>;
  hp: number;
  boosts?: Boosts;
  status: string | null;
  volatiles?: Partial<Record<string, boolean | number | string>>;
  moves: MoveView[];
  natureInfo?: NatureInfo | null;
  speciesBase?: Stats;
  evs?: Partial<Stats>;
}
