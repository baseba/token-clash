import { backgrounds } from '../../../served.ts';
import type { AiLevel, BattleMode } from '../../../lib/battle.ts';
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
  final: BattleState;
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

export type BattleAction = { type: 'move'; move: number; target?: 'self' | 'foe' } | { type: 'switch'; to: number };

export interface BattleFrame {
  type?: 'presence' | 'ready' | 'start' | 'events';
  state: BattleState;
  you: number | null;
  actions: BattleAction[];
  deadline: number | null;
  forced?: boolean;
  events?: BattleEvent[];
  timedOut?: boolean;
}

interface Acting {
  side: number;
  name: string;
}

interface HpChange {
  side: number;
  hp: number;
  max: number;
  pct?: boolean;
}

export type BattleEvent =
  | { type: 'turn'; turn: number }
  | (Acting & { type: 'move'; move: string; key: string; kind: string; moveType: string | null; category: string; target: string; flags: string[]; effect?: string; stat?: string; multihit?: boolean; drain?: boolean; called?: boolean; why?: string })
  | (Acting & { type: 'charging'; move: string; key: string; hidden?: boolean })
  | (Acting & { type: 'focus'; move: string; key: string })
  | (Acting & { type: 'cant'; reason: string; move?: string })
  | { type: 'nothing'; side: number; reason?: string }
  | { type: 'notarget'; side: number }
  | { type: 'miss'; side: number }
  | { type: 'immune'; side: number; terrain?: string }
  | { type: 'fizzle'; side: number; weather: string }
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
  | { type: 'hits'; side: number; count: number }
  | (Acting & { type: 'destinyBond'; from: string })
  | (Acting & { type: 'infatuated'; by: string })
  | (Acting & { type: 'perish'; count: number })
  | (Acting & { type: 'pp'; move?: string; lost: number })
  | (Acting & { type: 'status'; status: MajorStatus })
  | (Acting & { type: 'cure'; status: MajorStatus })
  | { type: 'boost'; side: number; name?: string; stat: BoostKey; by: number; stage: number }
  | (Acting & { type: 'boosts'; boosts: Boosts })
  | (Acting & { type: 'stats'; stats: BattleFighter['stats'] })
  | (Acting & { type: 'volatile'; kind: string; move?: string; count?: number })
  | (Acting & { type: 'volatileEnd'; kind: string; move?: string })
  | (Acting & { type: 'protect'; kind: string })
  | (Acting & { type: 'healingWish'; kind: string })
  | { type: 'sideStart'; side: number; kind: string; layers?: number; name?: string }
  | { type: 'sideEnd'; side: number; kind: string }
  | { type: 'hazard'; side: number; layers: number }
  | { type: 'hazardEnd'; side: number }
  | { type: 'teamCured'; side: number }
  | { type: 'replace'; side: number }
  | { type: 'screen'; side: number; screen: string; turns: number }
  | { type: 'screenEnd'; side: number; screen: string; cause: string }
  | { type: 'fieldStart'; kind: string }
  | { type: 'fieldEnd'; kind: string }
  | { type: 'weather'; weather: string }
  | { type: 'weatherEnd'; weather: string }
  | { type: 'terrain'; terrain: string }
  | { type: 'terrainEnd'; terrain: string }
  | { type: 'courtChange' }
  | { type: 'magnitude'; side: number; magnitude: number }
  | (Acting & { type: 'ability'; ability: string | null; info: AbilityInfo | null; note?: string; copied?: string; move?: string; look?: Partial<BattleFighter>; stat?: string })
  | (Acting & { type: 'item'; item: string; usedUp?: boolean })
  | { type: 'abilityChange'; side: number; ability: AbilityInfo | null }
  | { type: 'types'; side: number; types: string[] }
  | { type: 'transform'; side: number; into: string; sprite: string; floats: boolean; types: string[]; stats: BattleFighter['stats']; moves: BattleFighter['moves']; boosts: Boosts }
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

export const DIE_FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
export const randomFace = (): string => DIE_FACES[Math.floor(Math.random() * DIE_FACES.length)];
