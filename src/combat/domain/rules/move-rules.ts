import type { BoostKey, Boosts, MajorStatus, Stats, Weather } from '../../../catalog/domain/creatures.js';
import { TYPES } from '../../../catalog/domain/type-chart.js';
import type { AbilityEffect } from './ability-effects.js';
import type { BattleEvent, BattleFighter, BattleMove, BattleSide, BattleState, FieldSlot, Guard, Hazards, MoveData, SideCondition, Volatiles, Where } from '../battle-types.js';
import { stageMult } from '../conditions.js';

export interface CalledMove {
  key?: string;
  powerMult?: number;
  fail?: string | null;
}

export interface MoveRuleApi {
  battle: BattleState;
  random(): number;
  turn(): number;
  emit(event: BattleEvent): number;
  sideOf(fighter: BattleFighter): number;
  where(fighter: BattleFighter): Where;
  side(sideIndex: number): BattleSide;
  slotOf(fighter: BattleFighter): FieldSlot | null;
  actives(): BattleFighter[];
  foes(fighter: BattleFighter): BattleFighter[];
  name(fighter: BattleFighter): string;
  hurt(fighter: BattleFighter, amount: number, cause?: string): number;
  heal(fighter: BattleFighter, amount: number): number;
  boost(fighter: BattleFighter, changes: Boosts, source?: BattleFighter | null): Boosts;
  setStatus(fighter: BattleFighter, status: MajorStatus, source?: BattleFighter | null): boolean;
  cure(fighter: BattleFighter): void;
  addVolatile(
    fighter: BattleFighter,
    kind: string,
    source?: BattleFighter | null,
    opts?: { ability?: BattleFighter; move?: { key: string; name: string } },
  ): boolean;
  setTypes(fighter: BattleFighter, types: readonly string[]): void;
  changeAbility(fighter: BattleFighter, key: string | null): void;
  transform(fighter: BattleFighter, into: BattleFighter): void;
  dragOut(fighter: BattleFighter): boolean;
  faint(fighter: BattleFighter): void;
  weather(): Weather | null;
  grounded(fighter: BattleFighter): boolean;
  effectiveness(type: string | null | undefined, types: readonly string[]): number;
  speed(fighter: BattleFighter): number;
  flag(fighter: BattleFighter, name: keyof AbilityEffect): boolean;
  abilityDef(key: string | null): AbilityEffect | undefined;
  weight(fighter: BattleFighter): number;
  baseAttack(fighter: BattleFighter): number | undefined;
  moved(fighter: BattleFighter): boolean;
  chosen(fighter: BattleFighter): MoveData | null;
  lastMove(): string | null;
  nothing(fighter: BattleFighter, reason?: string | null): false;
  volatile(fighter: BattleFighter, kind: string, extra?: { move?: string; count?: number }): number;
  volatileEnd(fighter: BattleFighter, kind: string, extra?: { move?: string }): number;
  sideStart(sideIndex: number, kind: string, extra?: { name?: string }): number;
  fieldStart(kind: string): number;
  fieldEnd(kind: string): number;
  setBoosts(fighter: BattleFighter, boosts: Boosts): void;
  setStats(fighter: BattleFighter, stats: Partial<Stats>): void;
  swapBoosts(user: BattleFighter, target: BattleFighter, keys: BoostKey[]): boolean;
  splitStats(user: BattleFighter, target: BattleFighter, keys: Exclude<keyof Stats, 'hp'>[]): boolean;
  protect(fighter: BattleFighter, kind: string): boolean;
  guard(fighter: BattleFighter, kind: Guard): boolean;
  hazard(fighter: BattleFighter, kind: keyof Hazards | 'toxicspikes'): boolean;
  clearHazards(sideIndex: number): boolean;
  courtChange(): boolean;
  allySwitch(fighter: BattleFighter): boolean;
  cureTeam(fighter: BattleFighter): boolean;
  hasBench(fighter: BattleFighter): boolean;
  switchOut(fighter: BattleFighter, pass?: { boosts?: boolean; volatiles?: boolean; substitute?: number } | null): void;
  sacrifice(fighter: BattleFighter, kind: string): boolean;
  revive(fighter: BattleFighter): boolean;
  future(fighter: BattleFighter, move: BattleMove, target: BattleFighter | null): boolean;
  dropStockpile(fighter: BattleFighter): void;
  copyMove(me: BattleFighter, target: BattleFighter, move: BattleMove, options: { permanent?: boolean }): boolean;
  moveData(key: string): MoveData | null;
  callMove(fighter: BattleFighter, key: string, opts?: { powerMult?: number }): void;
  metronomePool(): string[];
}

export interface MoveRule {
  fail?(api: MoveRuleApi, me: BattleFighter, target: BattleFighter | null, move: BattleMove): string | null | undefined | false;
  call?(api: MoveRuleApi, me: BattleFighter, target: BattleFighter | null, move: BattleMove): CalledMove;
  before?(api: MoveRuleApi, me: BattleFighter, target: BattleFighter | null, move: BattleMove): 'skip' | null;
  use?(api: MoveRuleApi, me: BattleFighter, move: BattleMove): boolean;
  useOn?(api: MoveRuleApi, me: BattleFighter, target: BattleFighter, move: BattleMove): boolean;
  after?(api: MoveRuleApi, me: BattleFighter, target: BattleFighter | null, move: BattleMove, dealt: number): void;
  damage?(api: MoveRuleApi, me: BattleFighter, target: BattleFighter, move: BattleMove): number | null | undefined;
  power?(api: MoveRuleApi, me: BattleFighter, target: BattleFighter, move: BattleMove): number;
  hits?(api: MoveRuleApi, me: BattleFighter): number;
  hitPower?(api: MoveRuleApi, me: BattleFighter, hit: number): number;
  hit?(api: MoveRuleApi, me: BattleFighter, target: BattleFighter, move: BattleMove, total: number): void;
}


export const IMPOSSIBLE_MOVES = new Set([
  'belch', 'bestow', 'fling', 'natural-gift', 'recycle', 'stuff-cheeks', 'switcheroo', 'trick', 'teatime', 'embargo', 'magic-room', 'magnetic-flux',
]);

const SIDE_TURNS: Record<string, number> = { tailwind: 4, safeguard: 5, mist: 5, 'lucky-chant': 5 };
const ROOM_TURNS: Record<string, number> = { gravity: 5, 'trick-room': 5, 'wonder-room': 5, 'mud-sport': 5, 'water-sport': 5 };
const NO_COPY_ABILITY = new Set<string | null>(['wonder-guard', 'multitype', 'illusion', 'stance-change', 'schooling', 'comatose', 'shields-down', 'disguise', 'rks-system', 'battle-bond', 'power-construct', 'ice-face', 'gulp-missile', 'zen-mode', 'imposter', 'trace', 'receiver', 'power-of-alchemy', 'neutralizing-gas', 'as-one-glastrier', 'as-one-spectrier', 'commander', 'zero-to-hero', 'tera-shift', 'protosynthesis', 'quark-drive']);
const NO_ENCORE = new Set(['encore', 'transform', 'mimic', 'sketch', 'struggle', 'sleep-talk', 'metronome', 'assist', 'copycat', 'mirror-move', 'me-first', 'instruct']);
const STATS: BoostKey[] = ['atk', 'def', 'satk', 'sdef', 'spd', 'acc', 'eva'];
const NATURE_POWER: Record<string, string> = { electric: 'thunderbolt', grassy: 'energy-ball', misty: 'moonblast', psychic: 'psychic' };
const CAMOUFLAGE: Record<string, string> = { electric: 'electric', grassy: 'grass', misty: 'fairy', psychic: 'psychic' };
export const FULL_FRIENDSHIP_POWER = 102;
const MAGNITUDES: [number, number, number][] = [[4, 10, 0.05], [5, 30, 0.15], [6, 50, 0.35], [7, 70, 0.65], [8, 90, 0.85], [9, 110, 0.95]];
const TOP_MAGNITUDE: [number, number] = [10, 150];

const pick = <T>(api: MoveRuleApi, list: readonly T[]): T => list[Math.floor(api.random() * list.length)];
const positive = (boosts: Boosts): number => (Object.values(boosts) as number[]).reduce((sum, v) => sum + Math.max(0, v), 0);
const lastMoveOf = (api: MoveRuleApi, fighter: BattleFighter | null | undefined): MoveData | null =>
  (fighter?.volatiles.lastMove ? api.moveData(fighter.volatiles.lastMove) : null);
const stockpiled = (fighter: BattleFighter): number => fighter.volatiles.stockpile?.count ?? 0;

function fixedRatio(ratio: number, table: readonly (readonly [number, number])[], floor: number): number {
  for (const [min, power] of table) if (ratio >= min) return power;
  return floor;
}

function weightPower(kg: number): number {
  if (kg < 10) return 20;
  if (kg < 25) return 40;
  if (kg < 50) return 60;
  if (kg < 100) return 80;
  if (kg < 200) return 100;
  return 120;
}

function setSide(api: MoveRuleApi, me: BattleFighter, key: SideCondition, turns: number, target: BattleFighter = me): boolean {
  const sideIndex = api.sideOf(target);
  const conds = api.side(sideIndex).conds;
  if (conds[key]) return false;
  conds[key] = turns;
  api.sideStart(sideIndex, key);
  return true;
}

function setRoom(api: MoveRuleApi, key: string, turns: number): boolean {
  const rooms = api.battle.field.rooms;
  if (rooms[key] && (key === 'trickroom' || key === 'wonderroom')) {
    delete rooms[key];
    api.fieldEnd(key);
    return true;
  }
  if (rooms[key]) return false;
  rooms[key] = turns;
  api.fieldStart(key);
  if (key === 'gravity') {
    for (const fighter of api.actives()) {
      if (fighter.volatiles.magnetRise || fighter.volatiles.telekinesis) {
        delete fighter.volatiles.magnetRise;
        delete fighter.volatiles.telekinesis;
        api.volatileEnd(fighter, 'airborne');
      }
    }
  }
  return true;
}

const UNLIFTABLE = new Set([50, 51, 769, 770]);

function setVol<K extends keyof Volatiles>(
  api: MoveRuleApi,
  fighter: BattleFighter,
  key: K,
  value: Volatiles[K],
  kind: string = key,
  extra: { move?: string } = {},
): boolean {
  if (fighter.volatiles[key]) return false;
  fighter.volatiles[key] = value;
  api.volatile(fighter, kind, extra);
  return true;
}

function moveTurn(api: MoveRuleApi, me: BattleFighter, target: BattleFighter, order: 'next' | 'last', kind: string): boolean {
  if (target === me || api.moved(target) || !api.chosen(target)) return api.nothing(me);
  target.volatiles.turnOrder = order;
  api.volatile(target, kind);
  return true;
}

function drawAttention(api: MoveRuleApi, me: BattleFighter, powder: boolean): boolean {
  if (api.actives().length < 3) return api.nothing(me);
  me.volatiles.attention = { turn: api.turn(), powder };
  api.volatile(me, powder ? 'ragepowder' : 'followme');
  return true;
}

function copyAbility(api: MoveRuleApi, to: BattleFighter, key: string | null): boolean {
  if (!key || NO_COPY_ABILITY.has(key) || to.ability === key || NO_COPY_ABILITY.has(to.ability)) return false;
  api.changeAbility(to, key);
  return true;
}

function setBoosts(api: MoveRuleApi, fighter: BattleFighter, boosts: Boosts): boolean {
  api.setBoosts(fighter, boosts);
  return true;
}

const protect: MoveRule = { use: (api, me, move) => api.protect(me, move.id) };

export const MOVE_RULES: Record<string, MoveRule> = {
  protect,
  detect: protect,
  'kings-shield': protect,
  'spiky-shield': protect,
  'baneful-bunker': protect,
  obstruct: protect,
  'silk-trap': protect,
  'burning-bulwark': protect,
  endure: { use: (api, me) => api.protect(me, 'endure') },
  'quick-guard': { use: (api, me) => api.guard(me, 'quickguard') },
  'wide-guard': { use: (api, me) => api.guard(me, 'wideguard') },
  'crafty-shield': { use: (api, me) => api.guard(me, 'craftyshield') },

  substitute: {
    use(api, me) {
      if (me.volatiles.substitute || me.hp <= Math.floor(me.stats.hp / 4) || me.stats.hp === 1) return api.nothing(me, me.volatiles.substitute ? null : 'lowHp');
      api.hurt(me, Math.floor(me.stats.hp / 4), 'cost');
      me.volatiles.substitute = Math.floor(me.stats.hp / 4);
      api.volatile(me, 'substitute');
      return true;
    },
  },

  spikes: { use: (api, me) => api.hazard(me, 'spikes') },
  'stealth-rock': { use: (api, me) => api.hazard(me, 'stealthrock') },
  'toxic-spikes': { use: (api, me) => api.hazard(me, 'toxicspikes') },
  'sticky-web': { use: (api, me) => api.hazard(me, 'stickyweb') },
  tailwind: { use: (api, me) => setSide(api, me, 'tailwind', SIDE_TURNS.tailwind) },
  safeguard: { use: (api, me) => setSide(api, me, 'safeguard', SIDE_TURNS.safeguard) },
  mist: { use: (api, me) => setSide(api, me, 'mist', SIDE_TURNS.mist) },
  'lucky-chant': { use: (api, me) => setSide(api, me, 'luckychant', SIDE_TURNS['lucky-chant']) },
  gravity: { use: (api) => setRoom(api, 'gravity', ROOM_TURNS.gravity) },
  'trick-room': { use: (api) => setRoom(api, 'trickroom', ROOM_TURNS['trick-room']) },
  'wonder-room': { use: (api) => setRoom(api, 'wonderroom', ROOM_TURNS['wonder-room']) },
  'mud-sport': { use: (api) => setRoom(api, 'mudsport', ROOM_TURNS['mud-sport']) },
  'water-sport': { use: (api) => setRoom(api, 'watersport', ROOM_TURNS['water-sport']) },
  'fairy-lock': { use: (api) => setRoom(api, 'fairylock', 2) },
  'court-change': { use: (api) => api.courtChange() },
  'tidy-up': {
    use(api, me) {
      for (const fighter of api.actives()) if (fighter.volatiles.substitute) {
        delete fighter.volatiles.substitute;
        api.volatileEnd(fighter, 'substitute');
      }
      api.clearHazards(0);
      api.clearHazards(1);
      api.boost(me, { atk: 1, spd: 1 }, me);
      return true;
    },
  },

  haze: {
    use: (api) => {
      for (const fighter of api.actives()) setBoosts(api, fighter, Object.fromEntries(STATS.map((k) => [k, 0])));
      return true;
    },
  },
  'psych-up': {
    useOn: (api, me, target) => {
      setBoosts(api, me, target.boosts);
      if (target.volatiles.focusEnergy) me.volatiles.focusEnergy = true;
      return true;
    },
  },
  'topsy-turvy': {
    useOn: (api, me, target) =>
      (Object.values(target.boosts).some(Boolean)
        ? setBoosts(api, target, Object.fromEntries(STATS.map((k) => [k, -target.boosts[k] || 0])))
        : api.nothing(me)),
  },
  'guard-swap': { useOn: (api, me, target) => api.swapBoosts(me, target, ['def', 'sdef']) },
  'power-swap': { useOn: (api, me, target) => api.swapBoosts(me, target, ['atk', 'satk']) },
  'heart-swap': { useOn: (api, me, target) => api.swapBoosts(me, target, STATS) },
  'speed-swap': {
    useOn: (api, me, target) => {
      const ownSpeed = me.stats.spd;
      api.setStats(me, { spd: target.stats.spd });
      api.setStats(target, { spd: ownSpeed });
      return true;
    },
  },
  'guard-split': { useOn: (api, me, target) => api.splitStats(me, target, ['def', 'sdef']) },
  'power-split': { useOn: (api, me, target) => api.splitStats(me, target, ['atk', 'satk']) },
  'power-trick': {
    use: (api, me) => {
      api.setStats(me, { atk: me.stats.def, def: me.stats.atk });
      me.volatiles.powerTrick = !me.volatiles.powerTrick;
      return true;
    },
  },
  acupressure: {
    useOn(api, me, target) {
      const open = STATS.filter((k) => target.boosts[k] < 6);
      if (!open.length) return api.nothing(me);
      api.boost(target, { [pick(api, open)]: 2 }, me);
      return true;
    },
  },
  'belly-drum': {
    use(api, me) {
      if (me.hp <= Math.floor(me.stats.hp / 2) || me.boosts.atk >= 6) return api.nothing(me, me.boosts.atk >= 6 ? null : 'lowHp');
      api.hurt(me, Math.floor(me.stats.hp / 2), 'cost');
      api.boost(me, { atk: 12 }, me);
      return true;
    },
  },
  'focus-energy': { use: (api, me) => setVol(api, me, 'focusEnergy', true, 'focusenergy') },
  'laser-focus': {
    use: (api, me) => {
      me.volatiles.laserFocus = api.turn() + 1;
      api.volatile(me, 'laserfocus');
      return true;
    },
  },
  'lock-on': {
    useOn: (api, me, target) => {
      me.volatiles.lockOn = target;
      api.volatile(me, 'lockon');
      return true;
    },
  },
  'mind-reader': {
    useOn: (api, me, target) => {
      me.volatiles.lockOn = target;
      api.volatile(me, 'lockon');
      return true;
    },
  },
  'magnet-rise': {
    use: (api, me) =>
      (api.battle.field.rooms.gravity || me.volatiles.ingrain ? api.nothing(me) : setVol(api, me, 'magnetRise', { turns: 5 }, 'magnetrise')),
  },
  telekinesis: {
    useOn: (api, me, target) =>
      (api.battle.field.rooms.gravity || target.volatiles.ingrain || UNLIFTABLE.has(target.speciesId) ? api.nothing(me) : setVol(api, target, 'telekinesis', { turns: 3 })),
  },
  roost: {
    use(api, me) {
      if (!api.heal(me, me.stats.hp / 2)) return api.nothing(me);
      me.volatiles.roost = api.turn();
      return true;
    },
  },
  ingrain: { use: (api, me) => setVol(api, me, 'ingrain', true) },
  'aqua-ring': { use: (api, me) => setVol(api, me, 'aquaRing', true, 'aquaring') },
  stockpile: {
    use(api, me) {
      if (stockpiled(me) >= 3) return api.nothing(me);
      const applied = api.boost(me, { def: 1, sdef: 1 }, me);
      me.volatiles.stockpile = {
        count: stockpiled(me) + 1,
        def: (me.volatiles.stockpile?.def ?? 0) + (applied.def ?? 0),
        sdef: (me.volatiles.stockpile?.sdef ?? 0) + (applied.sdef ?? 0),
      };
      api.volatile(me, 'stockpile', { count: me.volatiles.stockpile.count });
      return true;
    },
  },
  swallow: {
    use(api, me) {
      const stockpile = stockpiled(me);
      if (!stockpile) return api.nothing(me, 'noStockpile');
      api.heal(me, me.stats.hp * [0.25, 0.5, 1][stockpile - 1]);
      api.dropStockpile(me);
      return true;
    },
  },

  taunt: { useOn: (api, _me, target) => setVol(api, target, 'taunt', { turns: 3 }) },
  torment: { useOn: (api, _me, target) => setVol(api, target, 'torment', true) },
  'heal-block': { useOn: (api, _me, target) => setVol(api, target, 'healBlock', { turns: 5 }, 'healblock') },
  imprison: {
    use: (api, me) =>
      (api.foes(me).some((foe) => foe.moves.some((m) => me.moves.some((x) => x.key === m.key))) ? setVol(api, me, 'imprison', true) : api.nothing(me)),
  },
  encore: {
    useOn(api, me, target) {
      const last = target.volatiles.lastMove;
      if (!last || NO_ENCORE.has(last) || target.volatiles.encore || !target.moves.some((m) => m.key === last)) return api.nothing(me);
      return setVol(api, target, 'encore', { key: last, turns: 3 }, 'encore', { move: api.moveData(last)?.name });
    },
  },
  disable: {
    useOn(api, me, target) {
      const last = target.volatiles.lastMove && target.moves.find((m) => m.key === target.volatiles.lastMove);
      return last ? api.addVolatile(target, 'disable', me, { move: last }) : api.nothing(me);
    },
  },
  spite: {
    useOn(api, me, target) {
      const last = target.volatiles.lastMove;
      if (!last || !(target.pp[last] > 0)) return api.nothing(me);
      const lost = Math.min(4, target.pp[last]);
      target.pp[last] -= lost;
      api.emit({ type: 'pp', ...api.where(target), name: api.name(target), move: api.moveData(last)?.name, lost });
      return true;
    },
  },
  yawn: {
    useOn(api, me, target) {
      if (target.status || target.volatiles.yawn || api.side(api.sideOf(target)).conds.safeguard) return api.nothing(me);
      return setVol(api, target, 'yawn', 2);
    },
  },
  nightmare: { useOn: (api, me, target) => (target.status?.kind === 'slp' ? setVol(api, target, 'nightmare', true) : api.nothing(me, 'notAsleep')) },
  curse: {
    useOn(api, me, target) {
      if (!me.types.includes('ghost')) return Object.keys(api.boost(me, { spd: -1, atk: 1, def: 1 }, me)).length > 0;
      if (target.volatiles.curse) return api.nothing(me);
      api.hurt(me, Math.floor(me.stats.hp / 2), 'cost');
      return setVol(api, target, 'curse', true);
    },
  },
  foresight: { useOn: (api, _me, target) => setVol(api, target, 'foresight', true) },
  'odor-sleuth': { useOn: (api, _me, target) => setVol(api, target, 'foresight', true) },
  'miracle-eye': { useOn: (api, _me, target) => setVol(api, target, 'miracleEye', true, 'miracleeye') },
  'mean-look': {
    useOn(api, me, target) {
      if (target.volatiles.trappedBy) return api.nothing(me);
      target.volatiles.trappedBy = me;
      api.volatile(target, 'trapped');
      return true;
    },
  },
  block: {
    useOn(api, me, target) {
      if (target.volatiles.trappedBy) return api.nothing(me);
      target.volatiles.trappedBy = me;
      api.volatile(target, 'trapped');
      return true;
    },
  },
  'spider-web': {
    useOn(api, me, target) {
      if (target.volatiles.trappedBy) return api.nothing(me);
      target.volatiles.trappedBy = me;
      api.volatile(target, 'trapped');
      return true;
    },
  },
  octolock: {
    useOn(api, me, target) {
      if (target.volatiles.octolock) return api.nothing(me);
      target.volatiles.trappedBy = me;
      target.volatiles.octolock = me;
      api.volatile(target, 'octolock');
      return true;
    },
  },
  electrify: {
    useOn(api, me, target) {
      if (api.moved(target)) return api.nothing(me);
      target.volatiles.electrify = api.turn();
      api.volatile(target, 'electrify');
      return true;
    },
  },
  'gastro-acid': {
    useOn: (api, me, target) => (api.abilityDef(target.ability)?.unsuppressable ? api.nothing(me) : setVol(api, target, 'gastroAcid', true, 'gastroacid')),
  },
  'destiny-bond': {
    use(api, me) {
      if (me.volatiles.prevMove === 'destiny-bond') return api.nothing(me);
      me.volatiles.destinyBond = true;
      api.volatile(me, 'destinybond');
      return true;
    },
  },
  grudge: { use: (api, me) => setVol(api, me, 'grudge', true) },
  'perish-song': {
    use(api, me) {
      let did = false;
      for (const fighter of api.actives()) did = api.addVolatile(fighter, 'perish', me) || did;
      return did;
    },
  },
  snatch: {
    use(api, me) {
      me.volatiles.snatch = api.turn();
      api.volatile(me, 'snatch');
      return true;
    },
  },
  'magic-coat': {
    use(api, me) {
      me.volatiles.magicCoat = api.turn();
      api.volatile(me, 'magiccoat');
      return true;
    },
  },
  quash: { useOn: (api, me, target) => moveTurn(api, me, target, 'last', 'quash') },
  'after-you': { useOn: (api, me, target) => moveTurn(api, me, target, 'next', 'afteryou') },
  'helping-hand': { useOn: (api, me, target) => (target === me ? api.nothing(me) : (target.volatiles.helpingHand = api.turn(), api.volatile(target, 'helpinghand'), true)) },
  'follow-me': { use: (api, me) => drawAttention(api, me, false) },
  'rage-powder': { use: (api, me) => drawAttention(api, me, true) },
  'ally-switch': { use: (api, me) => api.allySwitch(me) || api.nothing(me) },
  'dragon-cheer': {
    useOn: (api, me, target) => (target === me ? api.nothing(me) : setVol(api, target, 'dragonCheer', target.types.includes('dragon') ? 2 : 1, 'dragoncheer') || api.nothing(me)),
  },

  'role-play': { useOn: (api, me, target) => copyAbility(api, me, target.ability) || api.nothing(me) },
  doodle: { useOn: (api, me, target) => copyAbility(api, me, target.ability) || api.nothing(me) },
  entrainment: {
    useOn: (api, me, target) => (api.abilityDef(target.ability)?.unsuppressable ? api.nothing(me) : copyAbility(api, target, me.ability) || api.nothing(me)),
  },
  'simple-beam': {
    useOn: (api, me, target) =>
      (api.abilityDef(target.ability)?.unsuppressable || target.ability === 'simple' ? api.nothing(me) : (api.changeAbility(target, 'simple'), true)),
  },
  'worry-seed': {
    useOn(api, me, target) {
      if (api.abilityDef(target.ability)?.unsuppressable || target.ability === 'insomnia') return api.nothing(me);
      api.changeAbility(target, 'insomnia');
      if (target.status?.kind === 'slp') api.cure(target);
      return true;
    },
  },
  'skill-swap': {
    useOn(api, me, target) {
      const mine = me.ability;
      const theirs = target.ability;
      if (!mine || !theirs || NO_COPY_ABILITY.has(mine) || NO_COPY_ABILITY.has(theirs)) return api.nothing(me);
      api.changeAbility(me, theirs);
      api.changeAbility(target, mine);
      return true;
    },
  },

  soak: { useOn: (api, me, target) => (target.types.length === 1 && target.types[0] === 'water' ? api.nothing(me) : (api.setTypes(target, ['water']), true)) },
  'magic-powder': {
    useOn: (api, me, target) => (target.types.length === 1 && target.types[0] === 'psychic' ? api.nothing(me) : (api.setTypes(target, ['psychic']), true)),
  },
  'forests-curse': { useOn: (api, me, target) => (target.types.includes('grass') ? api.nothing(me) : (api.setTypes(target, [...target.types, 'grass']), true)) },
  'trick-or-treat': { useOn: (api, me, target) => (target.types.includes('ghost') ? api.nothing(me) : (api.setTypes(target, [...target.types, 'ghost']), true)) },
  'reflect-type': { useOn: (api, me, target) => (api.setTypes(me, [...target.types]), true) },
  conversion: {
    use(api, me) {
      const type = me.moves[0]?.type;
      if (!type || (me.types.length === 1 && me.types[0] === type)) return api.nothing(me);
      api.setTypes(me, [type]);
      return true;
    },
  },
  'conversion-2': {
    useOn(api, me, target) {
      const last = lastMoveOf(api, target);
      if (!last?.type) return api.nothing(me);
      const resist = Object.keys(TYPES).filter((t) => api.effectiveness(last.type, [t]) < 1 && !(me.types.length === 1 && me.types[0] === t));
      if (!resist.length) return api.nothing(me);
      api.setTypes(me, [pick(api, resist)]);
      return true;
    },
  },
  camouflage: {
    use(api, me) {
      const type = CAMOUFLAGE[api.battle.field.terrain as string] ?? 'normal';
      if (me.types.length === 1 && me.types[0] === type) return api.nothing(me);
      api.setTypes(me, [type]);
      return true;
    },
  },
  transform: {
    useOn: (api, me, target) =>
      (target.volatiles.transformed || me.volatiles.transformed || target.volatiles.substitute ? api.nothing(me) : (api.transform(me, target), true)),
  },
  sketch: { useOn: (api, me, target, move) => api.copyMove(me, target, move, { permanent: true }) },
  mimic: { useOn: (api, me, target, move) => api.copyMove(me, target, move, { permanent: false }) },

  'venom-drench': {
    useOn: (api, me, target) =>
      (target.status?.kind === 'psn' || target.status?.kind === 'tox' ? Object.keys(api.boost(target, { atk: -1, satk: -1, spd: -1 }, me)).length > 0 : api.nothing(me)),
  },
  'psycho-shift': {
    useOn(api, me, target) {
      if (!me.status || target.status) return api.nothing(me);
      if (!api.setStatus(target, me.status.kind, me)) return api.nothing(me);
      api.cure(me);
      return true;
    },
  },
  purify: { useOn: (api, me, target) => (target.status ? (api.cure(target), api.heal(me, me.stats.hp / 2), true) : api.nothing(me)) },
  'pain-split': {
    useOn(api, me, target) {
      const avg = Math.floor((me.hp + target.hp) / 2);
      for (const fighter of [me, target]) {
        if (avg > fighter.hp) api.heal(fighter, avg - fighter.hp);
        else if (avg < fighter.hp) api.hurt(fighter, fighter.hp - Math.min(avg, fighter.stats.hp), 'painsplit');
      }
      return true;
    },
  },
  'strength-sap': {
    useOn(api, me, target) {
      if (target.boosts.atk <= -6) return api.nothing(me);
      const amount = Math.floor(target.stats.atk * stageMult(target.boosts.atk));
      api.boost(target, { atk: -1 }, me);
      api.heal(me, amount);
      return true;
    },
  },
  'floral-healing': {
    useOn: (api, me, target) => api.heal(target, target.stats.hp * (api.battle.field.terrain === 'grassy' ? 2 / 3 : 1 / 2)) > 0 || api.nothing(me),
  },
  'heal-pulse': { useOn: (api, me, target) => api.heal(target, target.stats.hp / 2) > 0 || api.nothing(me) },
  'jungle-healing': {
    use: (api, me) => {
      const healed = api.heal(me, me.stats.hp / 4);
      const cured = !!me.status;
      api.cure(me);
      return healed > 0 || cured || api.nothing(me);
    },
  },
  refresh: { use: (api, me) => ((['brn', 'par', 'psn', 'tox'] as (string | undefined)[]).includes(me.status?.kind) ? (api.cure(me), true) : api.nothing(me)) },
  'heal-bell': { useOn: (api, me) => api.cureTeam(me) },
  aromatherapy: { useOn: (api, me) => api.cureTeam(me) },
  wish: {
    use(api, me) {
      const slot = api.slotOf(me);
      if (!slot || slot.wish) return api.nothing(me);
      slot.wish = { at: api.turn() + 1, amount: Math.floor(me.stats.hp / 2), name: api.name(me) };
      api.sideStart(api.sideOf(me), 'wish', { name: api.name(me) });
      return true;
    },
  },
  'healing-wish': { use: (api, me) => api.sacrifice(me, 'healingwish') },
  'lunar-dance': { use: (api, me) => api.sacrifice(me, 'lunardance') },
  'revival-blessing': { use: (api, me) => api.revive(me) },
  splash: { use: (api, me) => (api.nothing(me, 'splash'), true) },
  teleport: { use: (api, me) => (api.hasBench(me) ? (api.switchOut(me), true) : api.nothing(me, 'noBench')) },
  'baton-pass': {
    use: (api, me) => (api.hasBench(me) ? (api.switchOut(me, { boosts: true, volatiles: true }), true) : api.nothing(me, 'noBench')),
  },
  'shed-tail': {
    use(api, me) {
      if (!api.hasBench(me)) return api.nothing(me, 'noBench');
      if (me.hp <= Math.ceil(me.stats.hp / 2)) return api.nothing(me, 'lowHp');
      api.hurt(me, Math.ceil(me.stats.hp / 2), 'cost');
      api.switchOut(me, { substitute: Math.floor(me.stats.hp / 4) });
      return true;
    },
  },
  'parting-shot': {
    useOn(api, me, target) {
      const applied = api.boost(target, { atk: -1, satk: -1 }, me);
      if (!Object.keys(applied).length) return api.nothing(me);
      if (api.hasBench(me)) api.switchOut(me);
      return true;
    },
  },
  roar: { useOn: (api, me, target) => api.dragOut(target) || api.nothing(me, 'noBench') },
  whirlwind: { useOn: (api, me, target) => api.dragOut(target) || api.nothing(me, 'noBench') },

  'super-fang': { damage: (_api, _me, target) => Math.max(1, Math.floor(target.hp / 2)) },
  'natures-madness': { damage: (_api, _me, target) => Math.max(1, Math.floor(target.hp / 2)) },
  ruination: { damage: (_api, _me, target) => Math.max(1, Math.floor(target.hp / 2)) },
  endeavor: { damage: (_api, me, target) => (target.hp > me.hp ? target.hp - me.hp : null) },
  'final-gambit': { damage: (_api, me) => me.hp, hit: (api, me) => api.faint(me) },
  psywave: { damage: (api, me) => Math.max(1, Math.floor((me.level * (50 + Math.floor(api.random() * 101))) / 100)) },
  counter: { damage: (_api, me, target) => (me.turnHit?.by === target && me.turnHit.physical ? me.turnHit.amount * 2 : null) },
  'mirror-coat': { damage: (_api, me, target) => (me.turnHit?.by === target && me.turnHit.special ? me.turnHit.amount * 2 : null) },
  'metal-burst': { damage: (_api, me, target) => (me.turnHit?.by === target ? Math.floor(me.turnHit.amount * 1.5) : null) },
  comeuppance: { damage: (_api, me, target) => (me.turnHit?.by === target ? Math.floor(me.turnHit.amount * 1.5) : null) },
  bide: {
    before(api, me, _target, move) {
      const lock = me.volatiles.locked?.kind === 'bide' ? me.volatiles.locked : null;
      if (!lock) {
        me.volatiles.locked = { move: move.slot, kind: 'bide', turns: 2, damage: 0 };
        api.volatile(me, 'bide');
        return 'skip';
      }
      if (--lock.turns > 0) {
        api.emit({ type: 'bide', ...api.where(me), name: api.name(me) });
        return 'skip';
      }
      delete me.volatiles.locked;
      move.bideDamage = lock.damage * 2;
      return null;
    },
    damage: (_api, _me, _target, move) => ((move.bideDamage ?? 0) > 0 ? move.bideDamage : null),
  },

  'crush-grip': { power: (_api, _me, target) => Math.max(1, Math.floor((120 * target.hp) / target.stats.hp)) },
  'hard-press': { power: (_api, _me, target) => Math.max(1, Math.floor((100 * target.hp) / target.stats.hp)) },
  'triple-axel': { hitPower: (_api, _me, hit) => 20 * (hit + 1) },
  'wring-out': { power: (_api, _me, target) => Math.max(1, Math.floor((120 * target.hp) / target.stats.hp)) },
  flail: { power: (_api, me) => fixedRatio(Math.floor((48 * me.hp) / me.stats.hp), [[33, 20], [17, 40], [10, 80], [5, 100], [2, 150]], 200) },
  reversal: { power: (_api, me) => fixedRatio(Math.floor((48 * me.hp) / me.stats.hp), [[33, 20], [17, 40], [10, 80], [5, 100], [2, 150]], 200) },
  'electro-ball': {
    power: (api, me, target) => fixedRatio(api.speed(me) / Math.max(1, api.speed(target)), [[4, 150], [3, 120], [2, 80], [1, 60]], 40),
  },
  'gyro-ball': { power: (api, me, target) => Math.min(150, Math.floor((25 * api.speed(target)) / Math.max(1, api.speed(me))) + 1) },
  'low-kick': { power: (api, _me, target) => weightPower(api.weight(target)) },
  'grass-knot': { power: (api, _me, target) => weightPower(api.weight(target)) },
  'heavy-slam': { power: (api, me, target) => fixedRatio(api.weight(me) / api.weight(target), [[5, 120], [4, 100], [3, 80], [2, 60]], 40) },
  'heat-crash': { power: (api, me, target) => fixedRatio(api.weight(me) / api.weight(target), [[5, 120], [4, 100], [3, 80], [2, 60]], 40) },
  return: { power: () => FULL_FRIENDSHIP_POWER },
  frustration: { power: () => FULL_FRIENDSHIP_POWER },
  'trump-card': { power: (_api, me, _target, move) => [200, 80, 60, 50][me.pp[move.key] ?? 4] ?? 40 },
  punishment: { power: (_api, _me, target) => Math.min(200, 60 + 20 * positive(target.boosts)) },
  magnitude: {
    before(api, me, _target, move) {
      const roll = api.random();
      const [magnitude, power] = MAGNITUDES.find(([, , p]) => roll < p) ?? TOP_MAGNITUDE;
      move.power = power;
      api.emit({ type: 'magnitude', ...api.where(me), magnitude });
      return null;
    },
    power: (_api, _me, _target, move) => move.power,
  },
  present: {
    before(api, me, target, move) {
      const roll = api.random();
      if (roll < 0.2 && target) {
        api.heal(target, target.stats.hp / 4) || api.nothing(me);
        return 'skip';
      }
      move.power = roll < 0.6 ? 40 : roll < 0.9 ? 80 : 120;
      return null;
    },
    power: (_api, _me, _target, move) => move.power,
  },
  'spit-up': {
    fail: (_api, me) => (stockpiled(me) ? null : 'noStockpile'),
    power: (_api, me) => 100 * stockpiled(me),
    hit: (api, me) => api.dropStockpile(me),
  },
  'beat-up': {
    hits: (api, me) => api.side(api.sideOf(me)).team.filter((o) => o.hp > 0 && !o.status).length || 1,
    hitPower: (api, me, hit) => {
      const crew = api.side(api.sideOf(me)).team.filter((o) => o.hp > 0 && !o.status);
      const fighter = crew[hit] ?? me;
      return 5 + Math.floor((api.baseAttack(fighter) ?? 50) / 10);
    },
  },
  rollout: {
    power(_api, me, _target, move) {
      const count = me.volatiles.locked?.kind === 'rollout' ? me.volatiles.locked.count : 0;
      return move.power * 2 ** count * (me.volatiles.defenseCurl ? 2 : 1);
    },
    after(_api, me, _target, move, dealt) {
      const lock = me.volatiles.locked?.kind === 'rollout' ? me.volatiles.locked : null;
      if (!dealt) delete me.volatiles.locked;
      else if (!lock) me.volatiles.locked = { move: move.slot, kind: 'rollout', count: 1 };
      else if (++lock.count >= 5) delete me.volatiles.locked;
    },
  },
  uproar: {
    after(api, me, _target, move) {
      const lock = me.volatiles.locked?.kind === 'uproar' ? me.volatiles.locked : null;
      if (!lock) {
        me.volatiles.locked = { move: move.slot, kind: 'uproar', turns: 2 };
        me.volatiles.uproar = true;
        api.volatile(me, 'uproar');
        for (const fighter of api.actives()) if (fighter.status?.kind === 'slp') api.cure(fighter);
      } else if (--lock.turns <= 0) {
        delete me.volatiles.locked;
        delete me.volatiles.uproar;
        api.volatileEnd(me, 'uproar');
      }
    },
  },
  rage: {
    after(_api, me) {
      me.volatiles.rage = true;
    },
  },
  'future-sight': { before: (api, me, target, move) => (api.future(me, move, target), 'skip') },
  'doom-desire': { before: (api, me, target, move) => (api.future(me, move, target), 'skip') },

  'sleep-talk': {
    call(api, me) {
      if (me.status?.kind !== 'slp' && !api.flag(me, 'comatose')) return { fail: 'notAsleepSelf' };
      const options = me.moves.filter((m) => !m.flags.includes('nosleeptalk') && !m.flags.includes('charge') && m.key !== 'sleep-talk' && m.supported);
      return options.length ? { key: pick(api, options).key } : { fail: null };
    },
  },
  metronome: { call: (api) => ({ key: pick(api, api.metronomePool()) }) },
  assist: {
    call(api, me) {
      const options = api.side(api.sideOf(me)).team
        .filter((o) => o !== me)
        .flatMap((o) => o.moves)
        .filter((m) => m.supported && !m.flags.includes('noassist') && !m.flags.includes('charge'));
      return options.length ? { key: pick(api, options).key } : { fail: null };
    },
  },
  copycat: {
    call(api) {
      const last = api.lastMove();
      const move = last && api.moveData(last);
      return move && move.supported && !move.flags.includes('failcopycat') ? { key: last } : { fail: null };
    },
  },
  'mirror-move': {
    call(api, _me, target) {
      const move = lastMoveOf(api, target);
      return move && move.supported && move.flags.includes('mirror') ? { key: move.key } : { fail: null };
    },
  },
  'me-first': {
    call(api, _me, target) {
      if (!target) return { fail: null };
      const theirs = api.chosen(target);
      if (!theirs || api.moved(target) || theirs.kind === 'status' || theirs.flags.includes('failmefirst')) return { fail: null };
      return { key: theirs.key, powerMult: 1.5 };
    },
  },
  'nature-power': { call: (api) => ({ key: NATURE_POWER[api.battle.field.terrain as string] ?? 'tri-attack' }) },
  instruct: {
    useOn(api, me, target) {
      const last = lastMoveOf(api, target);
      if (!last
        || !last.supported
        || last.flags.includes('failinstruct')
        || last.flags.includes('charge')
        || !target.moves.some((m) => m.key === last.key))
        return api.nothing(me);
      api.callMove(target, last.key);
      return true;
    },
  },
};

MOVE_RULES['ice-ball'] = MOVE_RULES.rollout;

