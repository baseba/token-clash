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
  t?: 'presence' | 'ready' | 'start' | 'events';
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
  | { t: 'turn'; turn: number }
  | (Acting & { t: 'move'; move: string; key: string; kind: string; type: string | null; category: string; target: string; flags: string[]; effect?: string; stat?: string; multihit?: boolean; drain?: boolean; called?: boolean; why?: string })
  | (Acting & { t: 'charging'; move: string; key: string; hidden?: boolean })
  | (Acting & { t: 'focus'; move: string; key: string })
  | (Acting & { t: 'cant'; reason: string; move?: string })
  | { t: 'nothing'; side: number; reason?: string }
  | { t: 'notarget'; side: number }
  | { t: 'miss'; side: number }
  | { t: 'immune'; side: number; terrain?: string }
  | { t: 'fizzle'; side: number; weather: string }
  | (Acting & { t: 'protected' })
  | (Acting & { t: 'protectBroken' })
  | (Acting & { t: 'endured' })
  | (Acting & { t: 'faint' })
  | (Acting & { t: 'confused' })
  | (Acting & { t: 'stickyWeb' })
  | (Acting & { t: 'switchOut' })
  | (Acting & { t: 'dragged' })
  | (Acting & { t: 'boostsReset' })
  | (Acting & { t: 'bide' })
  | (Acting & { t: 'wish' })
  | (Acting & { t: 'bounced'; move: string })
  | (Acting & { t: 'snatched'; move: string })
  | (Acting & { t: 'grudge'; move: string })
  | (Acting & { t: 'learned'; move: string })
  | (Acting & { t: 'futureStart'; move: string })
  | (Acting & { t: 'futureHit'; move: string })
  | (HpChange & { t: 'damage'; amount: number; eff: number; crit?: boolean })
  | (Acting & { t: 'subDamage'; amount: number; eff: number; crit?: boolean })
  | (HpChange & { t: 'hurt'; amount: number; cause?: string | null })
  | (HpChange & { t: 'heal'; amount: number; quiet?: boolean })
  | (HpChange & { t: 'revive'; index: number; name: string })
  | (HpChange & { t: 'form'; form: string | null; stats: BattleFighter['stats']; types: string[]; sprite: string })
  | { t: 'hits'; side: number; count: number }
  | (Acting & { t: 'destinyBond'; from: string })
  | (Acting & { t: 'infatuated'; by: string })
  | (Acting & { t: 'perish'; count: number })
  | (Acting & { t: 'pp'; move?: string; lost: number })
  | (Acting & { t: 'status'; status: MajorStatus })
  | (Acting & { t: 'cure'; status: MajorStatus })
  | { t: 'boost'; side: number; name?: string; stat: BoostKey; by: number; stage: number }
  | (Acting & { t: 'boosts'; boosts: Boosts })
  | (Acting & { t: 'stats'; stats: BattleFighter['stats'] })
  | (Acting & { t: 'volatile'; kind: string; move?: string; count?: number })
  | (Acting & { t: 'volatileEnd'; kind: string; move?: string })
  | (Acting & { t: 'protect'; kind: string })
  | (Acting & { t: 'healingWish'; kind: string })
  | { t: 'sideStart'; side: number; kind: string; layers?: number; name?: string }
  | { t: 'sideEnd'; side: number; kind: string }
  | { t: 'hazard'; side: number; layers: number }
  | { t: 'hazardEnd'; side: number }
  | { t: 'teamCured'; side: number }
  | { t: 'replace'; side: number }
  | { t: 'screen'; side: number; screen: string; turns: number }
  | { t: 'screenEnd'; side: number; screen: string; cause: string }
  | { t: 'fieldStart'; kind: string }
  | { t: 'fieldEnd'; kind: string }
  | { t: 'weather'; weather: string }
  | { t: 'weatherEnd'; weather: string }
  | { t: 'terrain'; terrain: string }
  | { t: 'terrainEnd'; terrain: string }
  | { t: 'courtChange' }
  | { t: 'magnitude'; side: number; n: number }
  | (Acting & { t: 'ability'; ability: string | null; info: AbilityInfo | null; note?: string; copied?: string; move?: string; look?: Partial<BattleFighter>; stat?: string })
  | (Acting & { t: 'item'; item: string; usedUp?: boolean })
  | { t: 'abilityChange'; side: number; ability: AbilityInfo | null }
  | { t: 'types'; side: number; types: string[] }
  | { t: 'transform'; side: number; into: string; sprite: string; floats: boolean; types: string[]; stats: BattleFighter['stats']; moves: BattleFighter['moves']; boosts: Boosts }
  | (Acting & { t: 'switch'; to: number; from: string; forced: boolean; mon: BattleFighter })
  | { t: 'end'; winner: number | null; reason?: 'limit' | 'forfeit' };

type EventsTagged<Event extends BattleEvent, Kind> = Event extends BattleEvent ? (Event['t'] extends Kind ? Event : never) : never;

export type BattleEventOf<Kind extends BattleEvent['t']> = EventsTagged<BattleEvent, Kind>;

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
  t: 'preview';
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
