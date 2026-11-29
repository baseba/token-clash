import { backgrounds } from '../../served.ts';
import type { AiLevel, BattleMode } from '../../lib/battle.ts';
import type { Boosts, FighterView, MonView, Stats } from '../../lib/mon.ts';
import type { Seat } from '../../components/room/SeatCard.tsx';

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

export interface Challenge {
  id: string;
  status: ChallengeStatus;
  mode: BattleMode;
  ai: AiLevel | null;
  visibility: 'public' | 'private';
  tournament: TournamentLabel | null;
  host: ChallengePlayer;
  guest: ChallengePlayer | null;
  hostTeam: MonView[];
  hostTeamSize: number;
  final: BattleState | null;
  staging: Staging | null;
}

export interface BattleFighter extends FighterView {
  uid?: string;
  hidden?: boolean;
  hpPercent?: boolean;
  pp?: Record<string, number>;
  aimable?: boolean;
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
}

export interface BattleAction {
  type: 'move' | 'switch';
  move?: number;
  to?: number;
  target?: 'self' | 'foe';
}

export interface BattleFrame {
  t?: string;
  state: BattleState;
  you: number | null;
  actions: BattleAction[];
  deadline: number | null;
  forced?: boolean;
  events?: BattleEvent[];
  timedOut?: boolean;
}

export interface BattleEvent {
  t: string;
  side: number;
  name?: string;
  move?: string;
  key?: string;
  kind?: string;
  type?: string;
  why?: string;
  multihit?: boolean;
  amount?: number;
  pct?: boolean;
  hp?: number;
  max?: number;
  crit?: boolean;
  eff?: number;
  reason?: string;
  status?: string;
  stat?: string;
  stage?: number;
  by?: number | string;
  ability?: string | { name: string; desc: string } | null;
  note?: string;
  look?: Partial<BattleFighter>;
  info?: BattleFighter['abilityInfo'];
  item?: string;
  usedUp?: boolean;
  hidden?: boolean;
  weather?: string;
  terrain?: string;
  screen?: string;
  turns?: number;
  cause?: string;
  count?: number;
  types?: string[];
  stats?: Stats;
  sprite?: string;
  floats?: boolean;
  into?: string;
  moves?: BattleFighter['moves'];
  boosts?: Boosts;
  to?: number;
  from?: string;
  forced?: boolean;
  mon?: BattleFighter;
  layers?: number;
  index?: number;
  n?: number;
  lost?: number;
  winner?: number | null;
  turn?: number;
  copied?: string;
  target?: string;
  flags?: string[];
}

export interface LobbySeat extends Seat {
  id: string;
}

export interface LobbyFrame {
  t: 'lobby';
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
}

export interface CountdownFrame {
  t: 'countdown';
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
}

export interface PreviewState {
  mode: BattleMode;
  revealed: boolean;
  sides: PrepSide[];
}

export interface PreviewFrame {
  t: string;
  preview: PreviewState;
  you: number | null;
  deadline: number | null;
}

export type Position = 'me' | 'foe';
export const POSITIONS: Position[] = ['me', 'foe'];

export interface PlayerTag {
  name: string;
  avatar?: string | null;
  frame?: string | null;
}

export const battleScene = (challenge: Pick<Challenge, 'id' | 'staging'>) => (challenge.staging ? backgrounds.sceneNamed(challenge.staging.scene, challenge.id) : backgrounds.sceneFor(challenge.id));
export const battleMusicFor = (challenge: Pick<Challenge, 'id' | 'staging'>): string => (challenge.staging ? `track:${challenge.staging.music}` : `scene:${battleScene(challenge).file}`);
export const battlePath = (id: string): string => `/b/${id}`;
export const battleTitle = (challenge: Pick<Challenge, 'host'>): string => `${challenge.host.name} desafía · Token Clash`;
export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
export const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export const DIE_FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
export const randomFace = (): string => DIE_FACES[Math.floor(Math.random() * DIE_FACES.length)];
