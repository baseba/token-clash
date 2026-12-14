import { backgrounds } from '../../../served.ts';
import type { AiLevel, BattleMode, MatchFormat } from '../../../lib/battle.ts';
import type { AbilityInfo, BoostKey, Boosts, FighterView, MajorStatus, MonView } from '../../../api/mon.ts';
import type { Seat } from '../SeatCard.tsx';

export const RESULT_HOLD_MS = 4500;
export const RESULT_WAIT_MS = 120_000;

export type ChallengeStatus = 'open' | 'active' | 'finished' | 'cancelled' | 'abandoned' | 'expired';

export interface ChallengePlayer {
  id: string;
  name: string;
  avatar: string | null;
  frame: string | null;
}

export interface TournamentLabel {
  id: string;
  size: number;
  round: string;
  next: string | null;
  final: boolean;
  number: number;
  total: number;
}

export interface Staging {
  scene: string;
  music: string;
  guestAvatar: string;
  returnTo: string;
  label?: string;
  guestSays?: { lose: string; win: string };
}

interface ChallengeSetup {
  id: string;
  mode: BattleMode;
  format: MatchFormat;
  ai: AiLevel | null;
  visibility: 'public' | 'private';
  tournament: TournamentLabel | null;
  host: ChallengePlayer;
  guest: ChallengePlayer | null;
  hostTeam: MonView[];
  hostTeamSize: number;
  staging: Staging | null;
}

interface FinishedChallenge extends ChallengeSetup {
  status: 'finished';
  final: BattleState & { duo?: DuoView };
}

interface PendingChallenge extends ChallengeSetup {
  status: Exclude<ChallengeStatus, 'finished'>;
  final: null;
}

export type Challenge = FinishedChallenge | PendingChallenge;

export interface BattleFighter extends FighterView {
  uid?: string;
  hidden?: boolean;
  hpPercent?: boolean;
  pp?: Record<string, number>;
  aimable?: boolean;
}

export interface Position {
  side: number;
  slot: number;
}

export interface SlotView {
  fighter: number;
  seat: number;
  mustSwitch: boolean;
}

export interface BattleSide {
  trainerId?: string;
  name: string;
  avatar?: string | null;
  frame?: string | null;
  ball?: string;
  team: BattleFighter[];
  active: number;
  ready?: boolean;
  mustSwitch?: boolean;
  screens?: Record<string, number>;
  hazards?: Record<string, number | boolean>;
  conds?: Record<string, number | boolean>;
  wish?: boolean;
  toxicSpikes?: number;
  future?: string | null;
  slots?: SlotView[];
}

export interface FieldView {
  weather?: string | null;
  weatherSuppressed?: boolean;
  terrain?: string | null;
  rooms?: Record<string, boolean | number>;
}

export interface BattleState {
  status: 'active' | 'finished';
  phase: 'choose' | 'replace' | 'switchout';
  turn: number;
  winner: number | null;
  field: FieldView;
  sides: BattleSide[];
  intro?: BattleEvent[];
  slots?: 1 | 2;
}

export type BattleAction = { type: 'move'; move: number; target?: 'self' | 'foe'; aim?: Position } | { type: 'switch'; to: number };

export interface Aim {
  move: number;
  options: Position[];
}

export interface SlotChoice {
  at: Position;
  actions: BattleAction[];
  aims: Aim[];
}

export interface DuoSeat {
  name: string;
  side: number;
  avatar?: string | null;
  ball?: string;
}

export interface DuoView {
  seats: DuoSeat[];
  owners: number[][];
  owing: number[];
  away: number[];
  autopilot: number[];
  surrenders: number[];
}

export interface BattleFrame {
  type?: 'presence' | 'ready' | 'start' | 'events' | 'skipped';
  state: BattleState;
  you: number | null;
  actions: BattleAction[];
  deadline: number | null;
  forced?: boolean;
  events?: BattleEvent[];
  timedOut?: boolean;
  seat?: number | null;
  choices?: SlotChoice[];
  duo?: DuoView;
}

interface Where {
  side: number;
  slot?: number;
}

interface Acting extends Where {
  name: string;
}

interface HpChange extends Where {
  hp: number;
  max: number;
  pct?: boolean;
}

export type BattleEvent =
  | { type: 'turn'; turn: number }
  | (Acting & { type: 'move'; move: string; key: string; kind: string; moveType: string | null; category: string; target: string; flags: string[]; effect?: string; stat?: string; multihit?: boolean; drain?: boolean; called?: boolean; why?: string; targets?: Position[] })
  | (Acting & { type: 'charging'; move: string; key: string; hidden?: boolean })
  | (Acting & { type: 'focus'; move: string; key: string })
  | (Acting & { type: 'cant'; reason: string; move?: string })
  | (Where & { type: 'nothing'; reason?: string })
  | (Where & { type: 'notarget' })
  | (Where & { type: 'miss' })
  | (Where & { type: 'immune'; terrain?: string })
  | (Where & { type: 'fizzle'; weather: string })
  | (Acting & { type: 'protected' })
  | (Acting & { type: 'protectBroken' })
  | (Acting & { type: 'endured' })
  | (Acting & { type: 'faint' })
  | (Acting & { type: 'confused' })
  | (Acting & { type: 'stickyWeb' })
  | (Acting & { type: 'switchOut' })
  | (Acting & { type: 'dragged' })
  | (Acting & { type: 'boostsReset' })
  | (Acting & { type: 'bide' })
  | (Acting & { type: 'wish' })
  | (Acting & { type: 'bounced'; move: string })
  | (Acting & { type: 'snatched'; move: string })
  | (Acting & { type: 'grudge'; move: string })
  | (Acting & { type: 'learned'; move: string })
  | (Acting & { type: 'futureStart'; move: string })
  | (Acting & { type: 'futureHit'; move: string })
  | (HpChange & { type: 'damage'; amount: number; eff: number; crit?: boolean })
  | (Acting & { type: 'subDamage'; amount: number; eff: number; crit?: boolean })
  | (HpChange & { type: 'hurt'; amount: number; cause?: string | null })
  | (HpChange & { type: 'heal'; amount: number; quiet?: boolean })
  | (HpChange & { type: 'revive'; index: number; name: string })
  | (HpChange & { type: 'form'; form: string | null; stats: BattleFighter['stats']; types: string[]; sprite: string })
  | (Where & { type: 'hits'; count: number })
  | (Acting & { type: 'destinyBond'; from: string })
  | (Acting & { type: 'infatuated'; by: string })
  | (Acting & { type: 'perish'; count: number })
  | (Acting & { type: 'pp'; move?: string; lost: number })
  | (Acting & { type: 'status'; status: MajorStatus })
  | (Acting & { type: 'cure'; status: MajorStatus })
  | (Where & { type: 'boost'; name?: string; stat: BoostKey; by: number; stage: number })
  | (Acting & { type: 'boosts'; boosts: Boosts })
  | (Acting & { type: 'stats'; stats: BattleFighter['stats'] })
  | (Acting & { type: 'volatile'; kind: string; move?: string; count?: number })
  | (Acting & { type: 'volatileEnd'; kind: string; move?: string })
  | (Acting & { type: 'protect'; kind: string })
  | (Acting & { type: 'healingWish'; kind: string })
  | (Where & { type: 'sideStart'; kind: string; layers?: number; name?: string })
  | (Where & { type: 'sideEnd'; kind: string })
  | (Where & { type: 'hazard'; layers: number })
  | (Where & { type: 'hazardEnd' })
  | (Where & { type: 'teamCured' })
  | (Where & { type: 'replace' })
  | (Where & { type: 'screen'; screen: string; turns: number })
  | (Where & { type: 'screenEnd'; screen: string; cause: string })
  | { type: 'fieldStart'; kind: string }
  | { type: 'fieldEnd'; kind: string }
  | { type: 'weather'; weather: string }
  | { type: 'weatherEnd'; weather: string }
  | { type: 'terrain'; terrain: string }
  | { type: 'terrainEnd'; terrain: string }
  | { type: 'courtChange' }
  | { type: 'allySwitch'; team: number }
  | (Where & { type: 'magnitude'; magnitude: number })
  | (Acting & { type: 'ability'; ability: string | null; info: AbilityInfo | null; note?: string; copied?: string; move?: string; look?: Partial<BattleFighter>; stat?: string })
  | (Acting & { type: 'item'; item: string; usedUp?: boolean })
  | (Where & { type: 'abilityChange'; ability: AbilityInfo | null })
  | (Where & { type: 'types'; types: string[] })
  | (Where & { type: 'transform'; into: string; sprite: string; floats: boolean; types: string[]; stats: BattleFighter['stats']; moves: BattleFighter['moves']; boosts: Boosts })
  | (Acting & { type: 'switch'; to: number; from: string; forced: boolean; mon: BattleFighter })
  | { type: 'end'; winner: number | null; reason?: 'limit' | 'forfeit' };

type EventsTagged<Event extends BattleEvent, Kind> = Event extends BattleEvent ? (Event['type'] extends Kind ? Event : never) : never;

export type BattleEventOf<Kind extends BattleEvent['type']> = EventsTagged<BattleEvent, Kind>;

export interface LobbySeat extends Seat {
  id: string;
}

export interface LobbyFrame {
  type: 'lobby';
  players: LobbySeat[];
  you: number | null;
}

export interface CountdownPlayer {
  id: string;
  name: string;
  avatar?: string | null;
  frame?: string | null;
  ai?: string | null;
  wins: number;
  losses: number;
  rosterSize: number;
  shinies: number;
  partner?: CountdownPlayer;
}

export interface CountdownFrame {
  type: 'countdown';
  ms: number;
  players: CountdownPlayer[];
  you: number | null;
  tournament: TournamentLabel | null;
  waiting?: string[] | null;
}

export interface PrepFighter extends Omit<BattleFighter, 'moves'> {
  level: number;
  moves?: BattleFighter['moves'];
}

export interface PrepSide {
  trainerId?: string;
  name: string;
  avatar?: string | null;
  frame?: string | null;
  party: PrepFighter[];
  needed: number;
  ready: boolean;
  picks?: number[] | null;
  locked?: number[] | null;
  draft?: number[] | null;
  canReroll?: boolean;
  rerolled?: number | null;
  side?: number;
  partner?: true;
}

export interface PreviewState {
  mode: BattleMode;
  revealed: boolean;
  sides: PrepSide[];
}

export interface PreviewFrame {
  type: 'preview';
  preview: PreviewState;
  you: number | null;
  deadline: number | null;
}

export type Half = 'me' | 'foe';
export const HALVES: Half[] = ['foe', 'me'];

export interface PlayerTag {
  name: string;
  avatar?: string | null;
  frame?: string | null;
}

export const battleScene = (challenge: Pick<Challenge, 'id' | 'staging'>) => (challenge.staging ? backgrounds.sceneNamed(challenge.staging.scene, challenge.id) : backgrounds.sceneFor(challenge.id));
export const battleMusicFor = (challenge: Pick<Challenge, 'id' | 'staging'>): string => (challenge.staging ? `track:${challenge.staging.music}` : `scene:${battleScene(challenge).file}`);
export const battlePath = (id: string): string => `/b/${id}`;
export const battleTitle = (challenge: Pick<Challenge, 'host'>): string => `${challenge.host.name} desafía · Token Clash`;

export const DIE_FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
export const randomFace = (): string => DIE_FACES[Math.floor(Math.random() * DIE_FACES.length)];
