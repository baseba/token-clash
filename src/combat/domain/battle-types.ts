import type { AbilityInfo } from '../../catalog/domain/abilities.js';
import type { AttackEntry, BoostKey, Boosts, MajorStatus, MoveCategory, MoveSecondary, NatureInfo, StatKey, Stats, StatusEntry, Weather } from '../../catalog/domain/creatures.js';
import type { Gender, Ivs, Rarity, RosterEntry } from '../../catalog/domain/roster-entry.js';

export type MoveTarget = 'foe' | 'self';

interface MoveFacts extends Omit<AttackEntry, 'category'>, Omit<StatusEntry, 'category'> {
  key: string;
  id: string;
  supported: boolean;
  weakenedByGrassyTerrain?: boolean;
  ignoresAbility?: boolean;
  checksEachHit?: boolean;
  usesTargetAttack?: boolean;
  screen?: string;
  breaksScreens?: boolean;
  clearsScreens?: boolean;
  firstTurnOnly?: boolean;
  rampage?: boolean;
  binds?: boolean;
  traps?: boolean;
  selfSwitch?: boolean;
  forceSwitch?: boolean;
  leavesOne?: boolean;
  crashes?: boolean;
  ignoresDefBoosts?: boolean;
  hitsPhysicalDef?: boolean;
  losesType?: string;
  selfCost?: number;
  usesDefense?: boolean;
  extraType?: string;
  recoilMaxHp?: number;
  usableAsleep?: boolean;
  grounds?: boolean;
  hitsAirborne?: boolean;
  curls?: boolean;
  thaws?: boolean;
  aimable?: MoveTarget;
}

export type MoveData = MoveFacts & ({ kind: 'attack'; category: AttackEntry['category'] } | { kind: 'status'; category: StatusEntry['category'] });

export interface Fighter {
  uid: string;
  name: string;
  speciesName: string;
  speciesId: number;
  types: string[];
  rarity: Rarity;
  shiny: boolean;
  level: number;
  stats: Stats;
  moves: MoveData[];
  sprite: string;
  floats: boolean;
  ability: string | null;
  abilityInfo: AbilityInfo | null;
  gender: Gender | null;
  nature: string | null;
  natureInfo: NatureInfo | null;
  evs: Ivs;
  speciesBase: Stats;
  ivs: Ivs;
  item?: string | null;
}

interface PublicMoveBasics {
  name: string;
  type: string | null;
  power: number;
  accuracy: number | null;
  priority: number;
  category: MoveCategory;
  desc: string;
  key: string;
  contact: boolean;
  pp: number;
  target: string;
  aimable?: MoveTarget;
  charge?: boolean;
  doublesOnly?: boolean;
}

export type PublicMove = PublicMoveBasics &
  (
    | {
        kind: 'attack';
        breaksScreens?: boolean;
        fixedDamage?: number | string;
        ohko?: boolean;
        recharge?: boolean;
        secondary?: MoveSecondary[];
        self?: Boosts;
        recoil?: number;
        drain?: number;
        crit?: number;
        multihit?: boolean;
      }
    | {
        kind: 'status';
        boosts?: Boosts;
        status?: MajorStatus;
        heal?: number;
        weather?: Weather;
        screen?: string;
      }
  );

export interface PublicVolatiles {
  confusion?: boolean;
  attract?: boolean;
  perish?: number;
  charge?: boolean;
  flashFire?: boolean;
  disabled?: string;
  slowStart?: number;
  bound?: string;
  trapped?: boolean;
  saltcure?: boolean;
  smackdown?: boolean;
  noRetreat?: boolean;
  substitute?: boolean;
  taunt?: number;
  encore?: string;
  torment?: boolean;
  healblock?: number;
  yawn?: boolean;
  nightmare?: boolean;
  curse?: boolean;
  focusenergy?: boolean;
  ingrain?: boolean;
  aquaring?: boolean;
  magnetrise?: number;
  telekinesis?: number;
  foresight?: boolean;
  miracleeye?: boolean;
  stockpile?: number;
  gastroacid?: boolean;
  uproar?: boolean;
  imprison?: boolean;
}

export interface VisibleFighterView {
  uid: string;
  hidden?: false;
  name: string;
  speciesName: string;
  types: string[];
  rarity: Rarity;
  shiny: boolean;
  level: number;
  stats: Pick<Stats, 'hp'> & Partial<Stats>;
  hp: number;
  hpPercent?: true;
  boosts: Record<BoostKey, number>;
  pp: Record<string, number>;
  gender: Gender | null;
  sprite: string;
  floats: boolean;
  status: string | null;
  volatiles: PublicVolatiles;
  abilityInfo: AbilityInfo | null;
  moves: PublicMove[];
  speciesBase?: Stats;
  evs?: Ivs;
  natureInfo?: NatureInfo | null;
}

export type HiddenFighterView = { uid: string; hidden: true } & { [K in Exclude<keyof VisibleFighterView, 'uid' | 'hidden'>]?: undefined };

export type FighterView = VisibleFighterView | HiddenFighterView;

export interface MoveAction {
  type: 'move';
  move: number;
  target?: MoveTarget;
  aim?: Position;
}

export interface SwitchAction {
  type: 'switch';
  to: number;
}

export type Action = MoveAction | SwitchAction;

export interface SlotChoice {
  at: Position;
  actions: Action[];
  aims: { move: number; options: Position[] }[];
}

export type SideAction = Action & { auto?: boolean };

export interface LockSlot {
  move: number | null;
  called?: MoveData;
}

export type LockedMove = LockSlot & (
  | { kind: 'bide'; turns: number; damage: number }
  | { kind: 'rollout'; count: number }
  | { kind: 'uproar'; turns: number }
);

export interface Volatiles {
  enteredTurn?: number;
  illusion?: Look;
  acted?: boolean;
  aquaRing?: boolean;
  attract?: BattleFighter;
  attention?: { turn: number; powder: boolean };
  bound?: { turns: number; by: BattleFighter; move: string };
  charge?: boolean;
  charging?: number;
  chargeAim?: Position;
  confusion?: number;
  curse?: boolean;
  defenseCurl?: boolean;
  destinyBond?: boolean;
  disabled?: { key: string; name: string; turns: number };
  dragonCheer?: number;
  electrify?: number;
  encore?: { key: string; turns: number };
  endure?: number;
  flashFire?: boolean;
  flinch?: boolean;
  focusEnergy?: boolean;
  focusing?: string;
  foresight?: boolean;
  furyCutter?: number;
  gastroAcid?: boolean;
  glaiveRush?: number;
  grudge?: boolean;
  gulp?: 'arrokuda' | 'pikachu';
  healBlock?: { turns: number };
  helpingHand?: number;
  imprison?: boolean;
  ingrain?: boolean;
  laserFocus?: number;
  lastFailed?: boolean;
  lastMove?: string;
  leechSeed?: Position;
  locked?: LockedMove;
  lockedMove?: string;
  lockOn?: BattleFighter;
  magicCoat?: number;
  magnetRise?: { turns: number };
  roost?: number;
  mimic?: { slot: number; original: MoveData };
  miracleEye?: boolean;
  mustRecharge?: number;
  nightmare?: boolean;
  noRetreat?: boolean;
  octolock?: BattleFighter;
  paradoxStat?: StatKey;
  perish?: number;
  prevMove?: string;
  proteanUsed?: boolean;
  protect?: { turn: number; kind: string };
  rage?: boolean;
  rampage?: { move: number; left: number };
  saltCure?: boolean;
  syrupBomb?: { turns: number };
  tarShot?: boolean;
  throatChop?: { turns: number };
  slowStart?: number;
  smackedDown?: boolean;
  snatch?: number;
  stall?: number;
  stockpile?: { count: number; def: number; sdef: number };
  substitute?: number;
  switchNow?: boolean;
  taunt?: { turns: number };
  telekinesis?: { turns: number };
  torment?: boolean;
  transformed?: Pick<BattleFighter, 'types' | 'stats' | 'moves' | 'sprite' | 'floats' | 'pp'>;
  trappedBy?: BattleFighter;
  turnOrder?: 'next' | 'last';
  truantRest?: boolean;
  uproar?: boolean;
  usedMoves?: Set<string>;
  yawn?: number;
}

export interface Look {
  name: string;
  speciesName: string;
  gender: Gender | null;
  sprite: string;
  floats: boolean;
  types: string[];
  shiny: boolean;
  rarity: Rarity;
}

export interface StatusCondition {
  kind: MajorStatus;
  turns: number;
}

export interface BattleFighter extends Fighter {
  seat: number;
  hp: number;
  boosts: Record<BoostKey, number>;
  status: StatusCondition | null;
  volatiles: Volatiles;
  activeTurns: number;
  form: string | null;
  permanentForm?: string | null;
  teraType?: string | null;
  baseTypes: string[];
  baseStats: Stats;
  baseSprite: string;
  speciesStats: Stats;
  speciesTypes: string[];
  seen: boolean;
  seenAs: Look | null;
  baseAbility: string | null;
  revealedAbilities: Set<string | null>;
  revealedMoves: Set<string>;
  pp: Record<string, number>;
  fainted?: boolean;
  turnHit?: { by: BattleFighter; physical: boolean; special: boolean; amount: number };
  timesHit?: number;
  raisedOnTurn?: number;
  loweredOnTurn?: number;
  onceUsed?: boolean;
  battleBondUsed?: boolean;
  disguiseBusted?: boolean;
  heroPending?: boolean;
  syrupUsed?: boolean;
}

interface MoveInUse {
  effectivePriority: number;
  priorityRaised?: boolean;
  slot: number | null;
  lock: LockSlot;
  skinBoost?: boolean;
  powerMult?: number;
  bideDamage?: number;
  usedAsleep?: boolean;
}

export type BattleMove = MoveData & MoveInUse;

export type AnyMove = MoveData | BattleMove;

export interface FieldState {
  weather: Weather | null;
  weatherTurns: number;
  weatherSetter: BattleFighter | null;
  terrain: string | null;
  terrainTurns: number;
  rooms: Record<string, number>;
  ionDeluge?: number;
}

export interface Hazards {
  spikes: number;
  stealthrock: boolean;
  stickyweb: boolean;
}

export type SideCondition = 'tailwind' | 'safeguard' | 'mist' | 'luckychant';
export type Guard = 'quickguard' | 'wideguard' | 'craftyshield';

export type SlotCount = 1 | 2;

export interface Position {
  side: number;
  slot: number;
}

export interface Seat {
  trainerId: string;
  name: string;
  avatar: string | null;
  frame: string | null;
  ball: string;
  side: number;
}

export interface FieldSlot {
  seat: number;
  fighter: number;
  action: SideAction | null;
  mustSwitch: boolean;
  pass?: Volatiles & { boosts?: Record<BoostKey, number> };
  healingWish?: string;
  wish?: { at: number; amount: number; name: string };
  future?: { at: number; user: BattleFighter; move: BattleMove; name: string };
}

export interface BattleSide {
  team: BattleFighter[];
  slots: FieldSlot[];
  toxicSpikes: number;
  screens: Record<string, number>;
  hazards: Hazards;
  conds: Partial<Record<SideCondition, number>>;
  guards: Set<Guard>;
  faintedTurn?: number;
}

export interface Where {
  side: number;
  slot?: number;
}

interface About extends Where {
  name: string;
}

interface HpChange extends Where {
  hp: number;
  max: number;
}

export type OrderReason = 'priority' | 'speed' | 'tie';

export type StatusMoveEffect = { effect: 'heal' | 'weather' | 'debuff' } | { effect: 'boost'; stat: string };

export type MoveEvent = About & {
  type: 'move';
  move: string;
  moveType: string | null;
  key: string;
  category: MoveCategory;
  target: string;
  flags: string[];
  called?: true;
  why?: OrderReason;
  targets?: Position[];
} & ({ kind: 'attack'; multihit?: true; drain?: true } | ({ kind: 'status' } & StatusMoveEffect));

export type BattleEvent =
  | { type: 'turn'; turn: number }
  | MoveEvent
  | (About & { type: 'charging'; move: string; key: string; hidden: boolean })
  | (About & { type: 'redirected' })
  | (About & { type: 'focus'; move: string; key: string })
  | (About & { type: 'cant'; reason: string; move?: string })
  | (Where & { type: 'nothing'; reason?: string })
  | (Where & { type: 'notarget' | 'miss' })
  | (Where & { type: 'immune'; terrain?: string })
  | (Where & { type: 'fizzle'; weather: Weather })
  | (About & { type: 'protected' | 'protectBroken' | 'endured' | 'faint' | 'confused' | 'stickyWeb' | 'switchOut' | 'dragged' | 'boostsReset' | 'bide' | 'wish' })
  | (About & { type: 'bounced' | 'snatched' | 'grudge' | 'learned' | 'futureStart' | 'futureHit'; move: string })
  | (HpChange & { type: 'damage'; amount: number; eff: number; crit: boolean })
  | (About & { type: 'subDamage'; amount: number; eff: number; crit: boolean })
  | (HpChange & { type: 'hurt'; amount: number; cause?: string | null })
  | (HpChange & { type: 'heal'; amount: number; quiet?: true })
  | (HpChange & { type: 'revive'; index: number; name: string })
  | (HpChange & { type: 'form'; form: string | null; stats: Stats; types: string[]; sprite: string })
  | (Where & { type: 'hits'; count: number })
  | (About & { type: 'destinyBond'; from: string })
  | (About & { type: 'infatuated'; by: string })
  | (About & { type: 'perish'; count: number })
  | (About & { type: 'pp'; move?: string; lost: number })
  | (About & { type: 'status' | 'cure'; status: MajorStatus })
  | (Where & { type: 'boost'; name?: string; stat: BoostKey; by: number; stage: number })
  | (About & { type: 'boosts'; boosts: Record<BoostKey, number> })
  | (About & { type: 'stats'; stats: Stats })
  | (About & { type: 'volatile'; kind: string; move?: string; count?: number })
  | (About & { type: 'volatileEnd'; kind: string; move?: string })
  | (About & { type: 'protect' | 'healingWish'; kind: string })
  | { type: 'sideStart'; side: number; kind: string; layers?: number; name?: string }
  | { type: 'sideEnd'; side: number; kind: string }
  | { type: 'hazard'; side: number; layers: number }
  | { type: 'hazardEnd' | 'teamCured'; side: number }
  | (Where & { type: 'replace' })
  | { type: 'screen'; side: number; screen: string; turns: number }
  | { type: 'screenEnd'; side: number; screen: string; cause: string }
  | { type: 'fieldStart' | 'fieldEnd'; kind: string }
  | { type: 'weather' | 'weatherEnd'; weather: Weather }
  | { type: 'terrain' | 'terrainEnd'; terrain: string }
  | { type: 'courtChange' }
  | { type: 'allySwitch'; team: number }
  | (Where & { type: 'magnitude'; magnitude: number })
  | (About & { type: 'ability'; ability: string | null; info: AbilityInfo | null; note?: string } & AbilityDetails)
  | (About & { type: 'item'; item: string; usedUp?: true })
  | (Where & { type: 'abilityChange'; ability: AbilityInfo | null })
  | (Where & { type: 'types'; types: string[] })
  | (Where & {
      type: 'transform';
      into: string;
      sprite: string;
      floats: boolean;
      types: string[];
      stats: Stats;
      moves: PublicMove[];
      boosts: Record<BoostKey, number>;
    })
  | (About & { type: 'switch'; to: number; from: string; forced: boolean; card: FighterView; seen: FighterView })
  | { type: 'end'; winner: number | null; reason?: 'limit' | 'forfeit' };

export interface AbilityDetails {
  copied?: string;
  move?: string;
  look?: Look;
  stat?: StatKey;
}

export interface Mover extends MoveAction {
  at: Position;
  auto?: boolean;
  fighter: BattleFighter;
  prio: number;
  frac: number;
  spd: number;
  tie: number;
  why?: OrderReason | null;
}

export interface PausedTurn {
  movers: Mover[];
  next: number;
}

export interface EchoChain {
  turn: number;
  count: number;
}

export interface MoveMemory {
  last?: string;
  echo: EchoChain;
}

export interface BattleState {
  id: string;
  random: () => number;
  status: 'active' | 'finished';
  phase: 'choose' | 'replace' | 'switchout';
  turn: number;
  winner: number | null;
  field: FieldState;
  slots: SlotCount;
  seats: Seat[];
  sides: BattleSide[];
  events: BattleEvent[];
  moved: Set<BattleFighter>;
  moldBreaker: Set<BattleFighter> | null;
  intro: BattleEvent[];
  chosen: Map<BattleFighter, MoveData | null>;
  memory: MoveMemory;
  pending?: PausedTurn;
}

export interface SeatInput {
  trainerId: string;
  name: string;
  avatar?: string;
  frame?: string | null;
  ball?: string;
  entries: RosterEntry[];
}

export interface BattleSideInput extends SeatInput {
  partner?: SeatInput;
}
