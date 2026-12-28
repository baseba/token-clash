import { abilityOptions, moveOrigins, NATURE_KEYS, natureInfo, speciesData, statsFor } from '../../catalog/domain/creatures.js';
import { shuffled, type Random } from '../../shared/domain/random.js';
import type { Ivs } from '../../catalog/domain/roster-entry.js';
import type { TwistKey } from '../../catalog/domain/tower-cast.js';
import { HELD_ITEMS, boosterOf, type ItemTier } from '../../catalog/domain/held-items.js';
import { moveData } from '../../combat/domain/moves.js';
import { alwaysDamages } from '../../combat/domain/random-party.js';
import { evolutionLevel, evolutionPath, formAtLevel, levelMovesUpTo } from './growth.js';

export const REWARD_KINDS = [
  'candy', 'expCandy', 'vitamin', 'feather', 'mushroom', 'gem', 'weights', 'idealMint', 'expShare',
  'tm', 'tutor', 'eggMove', 'memory', 'supportTm', 'quickClaw', 'mint', 'capsule', 'bottleCap', 'machoBrace', 'vitaminBag', 'shinyCharm',
  'patch', 'stone', 'goldCap', 'powerTm', 'teraShard', 'candyJar', 'linkingCord', 'egg', 'goldenEgg',
  'commonItem', 'rareItem', 'epicItem',
] as const;
export type RewardKind = (typeof REWARD_KINDS)[number];
export type RewardTier = 'common' | 'rare' | 'epic';
export type StatKey = keyof Ivs;

export const REWARD_TIERS: Record<RewardKind, RewardTier> = {
  candy: 'common',
  expCandy: 'common',
  vitamin: 'common',
  feather: 'common',
  mushroom: 'common',
  gem: 'common',
  weights: 'common',
  idealMint: 'common',
  expShare: 'common',
  tm: 'rare',
  tutor: 'rare',
  eggMove: 'rare',
  memory: 'rare',
  supportTm: 'rare',
  quickClaw: 'rare',
  mint: 'rare',
  capsule: 'rare',
  bottleCap: 'rare',
  machoBrace: 'rare',
  vitaminBag: 'rare',
  shinyCharm: 'rare',
  patch: 'epic',
  goldCap: 'epic',
  stone: 'epic',
  powerTm: 'epic',
  teraShard: 'epic',
  candyJar: 'epic',
  linkingCord: 'epic',
  egg: 'epic',
  goldenEgg: 'epic',
  commonItem: 'common',
  rareItem: 'rare',
  epicItem: 'epic',
};

const ITEM_REWARDS = { commonItem: 'common', rareItem: 'rare', epicItem: 'epic' } as const satisfies Readonly<Partial<Record<RewardKind, ItemTier>>>;

export const PARTY_REWARDS: readonly RewardKind[] = ['egg', 'goldenEgg', 'feather', 'candy', 'expCandy', 'expShare', 'candyJar'];
const MOVE_REWARDS = ['tm', 'tutor', 'eggMove', 'powerTm', 'mushroom', 'memory', 'gem', 'supportTm', 'quickClaw', 'teraShard'] as const satisfies readonly RewardKind[];
const LEVEL_REWARDS = ['candy', 'expCandy', 'expShare', 'candyJar'] as const satisfies readonly RewardKind[];

type MoveKind = (typeof MOVE_REWARDS)[number];
type LevelKind = (typeof LEVEL_REWARDS)[number];
type ItemKind = keyof typeof ITEM_REWARDS;

const REWARD_FAMILIES: readonly (readonly RewardKind[])[] = [
  MOVE_REWARDS,
  LEVEL_REWARDS,
  ['vitamin', 'feather', 'machoBrace', 'vitaminBag', 'weights', 'bottleCap', 'goldCap'],
  ['commonItem', 'rareItem', 'epicItem'],
];

export type TrainingChange =
  | { kind: 'vitamin' | 'feather' | 'bottleCap'; stat: StatKey }
  | { kind: 'machoBrace' | 'vitaminBag' | 'weights' | 'goldCap' }
  | { kind: 'idealMint'; natures: Readonly<Record<string, string>> };
type TrainingKind = TrainingChange['kind'];

type RewardEffect =
  | TrainingChange
  | { kind: LevelKind; levels: number }
  | { kind: MoveKind; move: string }
  | { kind: ItemKind; item: string }
  | { kind: Exclude<RewardKind, TrainingKind | LevelKind | MoveKind | ItemKind> };

export type Reward = RewardEffect & { id: string; tier: RewardTier; fits: string[]; reasons: Record<string, string> };

export interface RewardTarget {
  uid: string;
  speciesId: number;
  finalId: number;
  level: number;
  known: readonly string[];
  abilities: readonly string[];
  evs: Ivs;
  ivs: Ivs;
  nature: string | null;
  shiny: boolean;
  item?: string | null;
}

export interface OfferedReward {
  floor: number;
  kind: RewardKind;
  detail: string | null;
}

export interface RestContext {
  floor: number;
  boss: boolean;
  cap: number;
  minTier: RewardTier;
  maxTier?: RewardTier;
  recruitable: boolean;
  count?: number;
  extra?: number;
  favored?: readonly RewardKind[];
  candyBonus?: number;
  offered?: readonly OfferedReward[];
}

export const TWIST_REWARDS: Partial<Record<TwistKey, Partial<RestContext>>> = {
  market: { extra: 1 },
  tutors: { favored: MOVE_REWARDS },
  sweet: { favored: LEVEL_REWARDS, candyBonus: 1 },
  caps: { favored: ['bottleCap', 'goldCap', 'weights'] },
  items: { favored: ['commonItem', 'rareItem', 'epicItem', 'quickClaw'] },
  meteor: { favored: ['stone', 'linkingCord', 'candyJar'] },
  breeding: { favored: ['egg', 'goldenEgg', 'eggMove'] },
  training: { favored: ['vitamin', 'feather', 'idealMint', 'mint', 'machoBrace', 'vitaminBag'] },
};
const FAVORED_CHANCE = 0.7;

export const REWARDS_PER_REST = 4;
export const KIND_RETURNS_AFTER = 2;
export const DETAIL_RETURNS_AFTER = 8;
export const VITAMIN_EVS = 64;
export const FEATHER_EVS = 24;
export const BRACE_EVS = 32;
export const WEIGHTS_IVS = 8;
const SHARE_LEVELS = 1;
const JAR_LEVELS = 3;
export const CORD_REACH = 5;
const LIGHT_MOVE = 75;
const TERA_MOVE = 80;
const FAST_SPEED = 80;
export const MUSHROOM_REACH = 10;
const POWERFUL_MOVE = 90;
const MORE_REWARDS_FROM = 25;
export const MAX_STAT_EVS = 252;
export const MAX_TOTAL_EVS = 510;
export const STONE_REACH = 6;
export const MAX_IV = 31;
const CANDY_LEVELS = 2;
const BOSS_CANDY_LEVELS = 3;
const USEFUL_POWER = 60;
const tierWeights = (floor: number): Record<RewardTier, number> => ({ common: Math.max(30, 55 - floor * 0.6), rare: 35, epic: Math.min(25, 10 + floor * 0.3) });
export const TIER_ORDER: readonly RewardTier[] = ['common', 'rare', 'epic'];
export const STATS = ['hp', 'atk', 'def', 'satk', 'sdef', 'spd'] as const satisfies readonly StatKey[];
const STAT_NAMES: Record<StatKey, string> = { hp: 'PS', atk: 'Ataque', def: 'Defensa', satk: 'At. Esp.', sdef: 'Def. Esp.', spd: 'Velocidad' };

export const canLearn = (speciesId: number, move: string): boolean => moveOrigins({ finalID: speciesId }).has(move);

const teachable = (target: RewardTarget, origins: readonly string[]): string[] =>
  [...moveOrigins({ finalID: target.speciesId })]
    .filter(([id, origin]) => origins.includes(origin.origin) && !target.known.includes(id))
    .map(([id]) => id);

const useful = (id: string): boolean => {
  const move = moveData(id);
  if (!move?.supported) return false;
  if (alwaysDamages(id)) return move.power >= USEFUL_POWER;
  const raisesOwnStats = move.target === 'self' && Object.values(move.boosts ?? {}).some((stages) => stages > 0);
  return raisesOwnStats || !!(move.heal || move.status || move.screen);
};

const power = (id: string): number => moveData(id)?.power ?? 0;
const ANY_ORIGIN = ['level', 'machine', 'tutor', 'egg'];
const MOVE_ORIGINS: Partial<Record<MoveKind, readonly string[]>> = { tm: ['machine'], powerTm: ['machine'], tutor: ['tutor'], eggMove: ['egg'], supportTm: ['machine', 'tutor'] };

function teachableBy(kind: MoveKind, target: RewardTarget): string[] {
  if (kind === 'mushroom') return levelMovesUpTo(target.speciesId, target.level + MUSHROOM_REACH).filter((id) => !target.known.includes(id));
  const moves = teachable(target, MOVE_ORIGINS[kind] ?? ANY_ORIGIN);
  const ownTypes = speciesData(target.speciesId)?.types ?? [];
  const attacks = moves.filter(alwaysDamages);
  const ofOwnType = (id: string) => ownTypes.includes(moveData(id)?.type ?? '');
  switch (kind) {
    case 'powerTm':
      return attacks.filter((id) => power(id) >= POWERFUL_MOVE);
    case 'tm':
      return moves.filter((id) => !alwaysDamages(id) || power(id) < POWERFUL_MOVE);
    case 'supportTm':
      return moves.filter((id) => !alwaysDamages(id));
    case 'memory':
      return attacks.filter((id) => !ofOwnType(id));
    case 'gem':
      return attacks.filter((id) => !ofOwnType(id) && power(id) > 0 && power(id) <= LIGHT_MOVE);
    case 'quickClaw':
      return attacks.filter((id) => (moveData(id)?.priority ?? 0) > 0);
    case 'teraShard':
      return attacks.filter((id) => ofOwnType(id) && power(id) >= TERA_MOVE);
    case 'tutor':
    case 'eggMove':
      return moves;
  }
}

const worthTeaching = (kind: RewardKind, id: string): boolean => kind === 'gem' || kind === 'quickClaw' || useful(id);

export function idealNature(speciesId: number): string {
  const [, attack, , specialAttack, , speed] = speciesData(speciesId)?.stats ?? [0, 0, 0, 0, 0, 0];
  const physical = attack >= specialAttack;
  const fast = speed >= FAST_SPEED;
  return physical ? (fast ? 'jolly' : 'adamant') : fast ? 'timid' : 'modest';
}

const IDEAL_NATURES: Record<StatKey, readonly string[]> = { hp: [], atk: ['adamant', 'jolly'], def: [], satk: ['modest', 'timid'], sdef: [], spd: [] };

const hasIdealNature = (target: Pick<RewardTarget, 'speciesId' | 'nature'>): boolean => IDEAL_NATURES[attackStat(target.speciesId)].includes(target.nature ?? '');

export const attackStat = (speciesId: number): StatKey => {
  const [, attack, , specialAttack] = speciesData(speciesId)?.stats ?? [0, 0, 0, 0];
  return attack >= specialAttack ? 'atk' : 'satk';
};

export interface Training {
  ivs: Ivs;
  evs: Ivs;
  nature: string | null;
}

type TrainingTarget = Pick<RewardTarget, 'uid' | 'speciesId' | 'ivs' | 'evs' | 'nature'>;

const eachStat = (value: (stat: StatKey) => number): Ivs => ({ hp: value('hp'), atk: value('atk'), def: value('def'), satk: value('satk'), sdef: value('sdef'), spd: value('spd') });

function evsWith(evs: Ivs, plan: readonly (readonly [StatKey, number])[]): Ivs {
  const next = { ...evs };
  for (const [key, amount] of plan) next[key] = (next[key] ?? 0) + Math.min(amount, vitaminRoom(next, key));
  return next;
}

export function train(change: TrainingChange, target: TrainingTarget): Training {
  const now = { ivs: target.ivs, evs: target.evs, nature: target.nature };
  switch (change.kind) {
    case 'vitamin':
      return { ...now, evs: evsWith(target.evs, [[change.stat, VITAMIN_EVS]]) };
    case 'feather':
      return { ...now, evs: evsWith(target.evs, [[change.stat, FEATHER_EVS]]) };
    case 'machoBrace':
      return { ...now, evs: evsWith(target.evs, STATS.map((key) => [key, BRACE_EVS] as const)) };
    case 'vitaminBag':
      return { ...now, evs: evsWith(target.evs, [[attackStat(target.speciesId), VITAMIN_EVS], ['spd', VITAMIN_EVS]]) };
    case 'weights':
      return { ...now, ivs: eachStat((key) => Math.min(MAX_IV, (target.ivs[key] ?? 0) + WEIGHTS_IVS)) };
    case 'bottleCap':
      return { ...now, ivs: { ...target.ivs, [change.stat]: MAX_IV } };
    case 'goldCap':
      return { ...now, ivs: eachStat(() => MAX_IV) };
    case 'idealMint':
      return { ...now, nature: change.natures[target.uid] ?? target.nature };
  }
}

const TRAINING_KINDS: ReadonlySet<RewardKind> = new Set<TrainingKind>(['vitamin', 'feather', 'machoBrace', 'vitaminBag', 'weights', 'bottleCap', 'goldCap', 'idealMint']);
const isTraining = (effect: RewardEffect): effect is TrainingChange => TRAINING_KINDS.has(effect.kind);

export const trainingAfter = (effect: RewardEffect, target: TrainingTarget): Training | null => (isTraining(effect) ? train(effect, target) : null);

export const statsWith = (target: Pick<RewardTarget, 'speciesId' | 'level'>, training: Training) =>
  statsFor(speciesData(target.speciesId)?.stats ?? [0, 0, 0, 0, 0, 0], training.ivs, target.level, training.nature, training.evs);

export function statShift(target: Pick<RewardTarget, 'speciesId' | 'level' | 'ivs' | 'evs' | 'nature'>, after: Training): string | null {
  const before = statsWith(target, { ivs: target.ivs, evs: target.evs, nature: target.nature });
  const next = statsWith(target, after);
  const changed = STATS.filter((stat) => next[stat] !== before[stat]).sort((a, b) => Math.abs(next[b] - before[b]) - Math.abs(next[a] - before[a]));
  if (!changed.length) return null;
  const shown = changed.slice(0, 2).map((stat) => `${STAT_NAMES[stat]} ${before[stat]} → ${next[stat]}`).join(' · ');
  return changed.length > 2 ? `${shown} y ${changed.length - 2} más` : shown;
}

function usefulStat(party: readonly RewardTarget[], random: Random): StatKey {
  const options = [...new Set([...party.map((target) => attackStat(target.speciesId)), 'spd', 'hp'] as StatKey[])];
  return options[Math.floor(random() * options.length)];
}

function levelsUp(target: RewardTarget, levels: number, cap: number): string | null {
  if (target.level >= cap) return null;
  const level = Math.min(cap, target.level + levels);
  const path = evolutionPath(target.finalId);
  const form = formAtLevel(target.finalId, level);
  const evolves = path.indexOf(form) > path.indexOf(target.speciesId);
  return `Nv ${target.level} → ${level}${evolves ? ` · ¡evoluciona en ${speciesData(form)?.name ?? '?'}!` : ''}`;
}

function moveGain(target: RewardTarget, id: string): string {
  const move = moveData(id);
  if (!move || !alwaysDamages(id)) return 'Movimiento de apoyo';
  const types = speciesData(target.speciesId)?.types ?? [];
  const covered = target.known.some((known) => alwaysDamages(known) && moveData(known)?.type === move.type);
  const kind = types.includes(move.type ?? '') ? 'De su tipo' : covered ? 'Otro tipo' : 'Cobertura nueva';
  return `${kind} · Poder ${move.power}`;
}

const canStillEvolve = (target: Pick<RewardTarget, 'speciesId' | 'finalId'>): boolean => {
  const path = evolutionPath(target.finalId);
  return path.indexOf(target.speciesId) < path.length - 1;
};

function heldItemFor(tier: ItemTier, party: readonly RewardTarget[], seen: ReadonlySet<string>, random: Random): string {
  const attackTypes = [...new Set(party.flatMap((target) => target.known.filter(alwaysDamages).map((id) => moveData(id)?.type ?? '')))];
  const boosters = new Set(attackTypes.map((type) => boosterOf(type)));
  const options = Object.values(HELD_ITEMS).filter((item) => item.tier === tier && (!item.boosts || boosters.has(item.key)) && (!item.unevolved || party.some(canStillEvolve)));
  const unseen = options.filter((item) => !seen.has(item.key));
  const pool = unseen.length ? unseen : options;
  return pool[Math.floor(random() * pool.length)].key;
}

function itemFit(key: string, target: RewardTarget): string | null {
  const item = HELD_ITEMS[key];
  if (target.item === key) return null;
  if (item.unevolved && !canStillEvolve(target)) return null;
  const boosted = item.boosts ? target.known.filter((id) => alwaysDamages(id) && moveData(id)?.type === item.boosts) : [];
  if (item.boosts && !boosted.length) return null;
  const why = boosted.length ? `Potencia ${boosted.map((id) => moveData(id)?.name ?? id).slice(0, 2).join(' y ')}` : 'Lo lleva en batalla';
  return target.item ? `${why} · deja ${HELD_ITEMS[target.item]?.name ?? target.item}` : why;
}

export function cordEvolution(target: Pick<RewardTarget, 'speciesId' | 'finalId' | 'level'>): number | null {
  const path = evolutionPath(target.finalId);
  const next = path[path.indexOf(target.speciesId) + 1];
  const at = next ? speciesData(next)?.evolvesAt : null;
  return next && at && target.level < at && target.level >= at - CORD_REACH ? next : null;
}

const evTotal = (evs: Ivs): number => STATS.reduce((sum, stat) => sum + (evs[stat] ?? 0), 0);
const gained = (before: Ivs, after: Ivs): number => evTotal(after) - evTotal(before);

const totalEvs = (evs: Ivs): number => STATS.reduce((sum, stat) => sum + (evs[stat] ?? 0), 0);

export const vitaminRoom = (evs: Ivs, stat: StatKey): number => Math.max(0, Math.min(VITAMIN_EVS, MAX_STAT_EVS - (evs[stat] ?? 0), MAX_TOTAL_EVS - totalEvs(evs)));

export const statRoom = (change: { kind: 'vitamin' | 'bottleCap'; stat: StatKey }, target: Pick<RewardTarget, 'evs' | 'ivs'>): boolean =>
  change.kind === 'vitamin' ? vitaminRoom(target.evs, change.stat) > 0 : target.ivs[change.stat] < MAX_IV;

export type StatChoiceKind = 'vitamin' | 'feather' | 'bottleCap';

const featherRoom = (evs: Ivs, stat: StatKey): number => Math.min(FEATHER_EVS, vitaminRoom(evs, stat));

function statFit(kind: StatChoiceKind, stat: StatKey, target: RewardTarget): string | null {
  const shift = () => statShift(target, train({ kind, stat }, target));
  switch (kind) {
    case 'vitamin':
      return vitaminRoom(target.evs, stat) ? (shift() ?? `+${vitaminRoom(target.evs, stat)} EVs de ${STAT_NAMES[stat]}`) : null;
    case 'feather':
      return featherRoom(target.evs, stat) ? (shift() ?? `${STAT_NAMES[stat]}: +${featherRoom(target.evs, stat)} EVs`) : null;
    case 'bottleCap':
      return target.ivs[stat] < MAX_IV ? (shift() ?? `IV de ${STAT_NAMES[stat]}: ${target.ivs[stat]} → ${MAX_IV}`) : null;
  }
}

function statMiss(kind: StatChoiceKind, stat: StatKey, target: RewardTarget): string {
  switch (kind) {
    case 'vitamin':
      return totalEvs(target.evs) >= MAX_TOTAL_EVS ? `Ya tiene ${MAX_TOTAL_EVS} EVs` : `${STAT_NAMES[stat]} ya tiene ${MAX_STAT_EVS} EVs`;
    case 'feather':
      return `${STAT_NAMES[stat]} ya no tiene espacio para EVs`;
    case 'bottleCap':
      return STATS.every((other) => target.ivs[other] >= MAX_IV) ? `Todos sus IVs ya son ${MAX_IV}` : `Su IV de ${STAT_NAMES[stat]} ya es ${MAX_IV}`;
  }
}

const judgeStat = (kind: StatChoiceKind, stat: StatKey, party: readonly RewardTarget[]) =>
  judged(party, (target) => statFit(kind, stat, target), (target) => statMiss(kind, stat, target));

export interface StatChoice {
  fits: string[];
  reasons: Record<string, string>;
  statsAfter: Record<string, ReturnType<typeof statsWith>>;
}

export function statChoices(kind: StatChoiceKind, party: readonly RewardTarget[]): Record<StatKey, StatChoice> {
  const choice = (stat: StatKey): StatChoice => {
    const judgement = judgeStat(kind, stat, party);
    const fitting = party.filter((target) => judgement.fits.includes(target.uid));
    return { ...judgement, statsAfter: Object.fromEntries(fitting.map((target) => [target.uid, statsWith(target, train({ kind, stat }, target))])) };
  };
  return { hp: choice('hp'), atk: choice('atk'), def: choice('def'), satk: choice('satk'), sdef: choice('sdef'), spd: choice('spd') };
}

function judgeRolledStat(kind: 'vitamin' | 'bottleCap', stat: StatKey, party: readonly RewardTarget[]) {
  const otherStatFits = (target: RewardTarget) => STATS.some((other) => statFit(kind, other, target));
  return judged(
    party,
    (target) => statFit(kind, stat, target) ?? (otherStatFits(target) ? `${statMiss(kind, stat, target)}: elige otro stat` : null),
    (target) => statMiss(kind, stat, target),
  );
}

export function stoneEvolution(target: Pick<RewardTarget, 'speciesId' | 'finalId' | 'level'>): number | null {
  const path = evolutionPath(target.finalId);
  const next = path[path.indexOf(target.speciesId) + 1];
  if (!next || speciesData(next)?.evolvesAt) return null;
  return target.level >= (evolutionLevel(next) ?? Infinity) - STONE_REACH ? next : null;
}

export const lockedAbilities = (target: Pick<RewardTarget, 'speciesId' | 'abilities'>, hidden: boolean): string[] =>
  abilityOptions({ finalID: target.speciesId })
    .filter((option) => option.hidden === hidden && !target.abilities.includes(option.key))
    .map((option) => option.key);

function judged(party: readonly RewardTarget[], fitsWhy: (target: RewardTarget) => string | null, whyNot: (target: RewardTarget) => string) {
  const reasons: Record<string, string> = {};
  const fits: string[] = [];
  for (const target of party) {
    const why = fitsWhy(target);
    if (why) fits.push(target.uid);
    reasons[target.uid] = why ?? whyNot(target);
  }
  return { fits, reasons };
}

function makeReward(kind: RewardKind, party: readonly RewardTarget[], context: RestContext, seen: ReadonlySet<string>, random: Random): Reward | null {
  const { floor, boss, cap, recruitable } = context;
  const base = <K extends RewardKind>(of: K, detail = '') => ({ id: `${floor}:${of}${detail}`, kind: of, tier: REWARD_TIERS[of] });
  const atCap = () => `Ya está en el tope (Nv ${cap})`;
  switch (kind) {
    case 'candy': {
      const levels = (boss ? BOSS_CANDY_LEVELS : CANDY_LEVELS) + (context.candyBonus ?? 0);
      const judgement = judged(party, (target) => levelsUp(target, levels, cap), atCap);
      return judgement.fits.length ? { ...base(kind), levels, ...judgement } : null;
    }
    case 'expCandy': {
      const levels = 1 + (context.candyBonus ?? 0);
      const judgement = judged(party, (target) => levelsUp(target, levels, cap), atCap);
      return judgement.fits.length ? { ...base(kind), levels, ...judgement } : null;
    }
    case 'expShare':
    case 'candyJar': {
      const levels = (kind === 'candyJar' ? JAR_LEVELS : SHARE_LEVELS) + (context.candyBonus ?? 0);
      const judgement = judged(party, (target) => levelsUp(target, levels, cap), atCap);
      return judgement.fits.length ? { ...base(kind), levels, ...judgement } : null;
    }
    case 'weights': {
      const judgement = judged(
        party,
        (target) => (STATS.some((stat) => target.ivs[stat] < MAX_IV) ? statShift(target, train({ kind }, target)) ?? `Sus IVs suben hasta ${WEIGHTS_IVS}` : null),
        () => `Todos sus IVs ya son ${MAX_IV}`,
      );
      return judgement.fits.length ? { ...base(kind), ...judgement } : null;
    }
    case 'idealMint': {
      const natures = Object.fromEntries(party.map((target) => [target.uid, idealNature(target.speciesId)]));
      const judgement = judged(
        party,
        (target) => (!hasIdealNature(target) ? `${natureInfo(natures[target.uid]).name}: ${statShift(target, { ivs: target.ivs, evs: target.evs, nature: natures[target.uid] }) ?? 'mismos stats'}` : null),
        (target) => `Ya es ${natureInfo(target.nature ?? natures[target.uid]).name}`,
      );
      return judgement.fits.length ? { ...base(kind), natures, ...judgement } : null;
    }
    case 'machoBrace':
    case 'vitaminBag': {
      const judgement = judged(
        party,
        (target) => {
          const after = train({ kind }, target);
          return gained(target.evs, after.evs) ? statShift(target, after) ?? `+${gained(target.evs, after.evs)} EVs` : null;
        },
        () => 'No le queda espacio para esos EVs',
      );
      return judgement.fits.length ? { ...base(kind), ...judgement } : null;
    }
    case 'shinyCharm': {
      const judgement = judged(party, (target) => (target.shiny ? null : 'Se vuelve shiny'), () => 'Ya es shiny');
      return judgement.fits.length ? { ...base(kind), ...judgement } : null;
    }
    case 'linkingCord': {
      const judgement = judged(
        party,
        (target) => {
          const next = cordEvolution(target);
          return next ? `Evoluciona en ${speciesData(next)?.name ?? '?'} ya (normalmente Nv ${speciesData(next)?.evolvesAt})` : null;
        },
        () => 'No evoluciona por nivel pronto',
      );
      return judgement.fits.length ? { ...base(kind), ...judgement } : null;
    }
    case 'bottleCap':
    case 'vitamin': {
      const stat = usefulStat(party, random);
      const judgement = judgeRolledStat(kind, stat, party);
      return judgement.fits.length ? { ...base(kind, `:${stat}`), stat, ...judgement } : null;
    }
    case 'goldCap': {
      const below = (target: RewardTarget) => STATS.filter((stat) => target.ivs[stat] < MAX_IV).length;
      const judgement = judged(party, (target) => (below(target) ? statShift(target, train({ kind }, target)) ?? `${below(target)} IVs suben a ${MAX_IV}` : null), () => `Todos sus IVs ya son ${MAX_IV}`);
      return judgement.fits.length ? { ...base(kind), ...judgement } : null;
    }
    case 'feather': {
      const stat = usefulStat(party, random);
      const judgement = judgeStat(kind, stat, party);
      return party.filter((target) => totalEvs(target.evs) < MAX_TOTAL_EVS).length >= 2 ? { ...base(kind, `:${stat}`), stat, ...judgement } : null;
    }
    case 'tm':
    case 'tutor':
    case 'eggMove':
    case 'powerTm':
    case 'mushroom':
    case 'memory':
    case 'gem':
    case 'supportTm':
    case 'quickClaw':
    case 'teraShard': {
      const move = shuffled([...new Set(party.flatMap((target) => teachableBy(kind, target)))].filter((id) => worthTeaching(kind, id) && !seen.has(id)), random)[0];
      if (!move) return null;
      const judgement = judged(
        party,
        (target) => (canLearn(target.speciesId, move) && !target.known.includes(move) ? `${kind === 'mushroom' && teachableBy(kind, target).includes(move) ? 'Lo aprendería pronto · ' : ''}${moveGain(target, move)}` : null),
        (target) => (target.known.includes(move) ? 'Ya lo conoce' : 'No lo aprende'),
      );
      return { ...base(kind, `:${move}`), move, ...judgement };
    }
    case 'mint':
      return { ...base(kind), fits: party.map((target) => target.uid), reasons: Object.fromEntries(party.map((target) => [target.uid, 'Cambia su naturaleza'])) };
    case 'capsule':
    case 'patch': {
      const hidden = kind === 'patch';
      const judgement = judged(
        party,
        (target) => {
          const locked = lockedAbilities(target, hidden);
          return locked.length ? (locked.length === 1 ? 'Desbloquea 1 habilidad' : `Desbloquea ${locked.length} habilidades`) : null;
        },
        () => (hidden ? 'No tiene habilidad oculta por abrir' : 'Ya tiene sus habilidades'),
      );
      return judgement.fits.length ? { ...base(kind), ...judgement } : null;
    }
    case 'stone': {
      const judgement = judged(
        party,
        (target) => {
          const next = stoneEvolution(target);
          return next ? `Evoluciona en ${speciesData(next)?.name ?? '?'} ya (normalmente Nv ${evolutionLevel(next)})` : null;
        },
        () => 'No evoluciona así o aún le falta',
      );
      return judgement.fits.length ? { ...base(kind), ...judgement } : null;
    }
    case 'egg':
    case 'goldenEgg':
      return recruitable ? { ...base(kind), fits: party.map((target) => target.uid), reasons: {} } : null;
    case 'commonItem':
    case 'rareItem':
    case 'epicItem': {
      const item = heldItemFor(ITEM_REWARDS[kind], party, seen, random);
      const judgement = judged(party, (target) => itemFit(item, target), (target) => (target.item === item ? 'Ya lo lleva' : HELD_ITEMS[item].unevolved ? 'Ya no evoluciona' : 'No tiene ataques de ese tipo'));
      return judgement.fits.length ? { ...base(kind, `:${item}`), item, ...judgement } : null;
    }
  }
}

const detailOf = (reward: Reward): string | null => ('move' in reward ? reward.move : 'item' in reward ? reward.item : null);

export const offeredAt = (floor: number, rewards: readonly Reward[]): OfferedReward[] => rewards.map((reward) => ({ floor, kind: reward.kind, detail: detailOf(reward) }));

const crowded = (kind: RewardKind, rewards: readonly Reward[]): boolean =>
  REWARD_FAMILIES.some((family) => family.includes(kind) && rewards.some((reward) => family.includes(reward.kind)));

export function restRewards(party: readonly RewardTarget[], context: RestContext, random: Random): Reward[] {
  const count = (context.count ?? REWARDS_PER_REST + (context.floor >= MORE_REWARDS_FROM ? 1 : 0)) + (context.extra ?? 0);
  const weights = tierWeights(context.floor);
  const maxIndex = TIER_ORDER.indexOf(context.maxTier ?? 'epic');
  const minIndex = Math.min(TIER_ORDER.indexOf(context.minTier), maxIndex);
  const rewards: Reward[] = [];
  const tried = new Set<RewardKind>();
  const offered = context.offered ?? [];
  const recentKinds = new Set(offered.filter(({ floor }) => floor >= context.floor - KIND_RETURNS_AFTER).map(({ kind }) => kind));
  const seen = new Set(offered.flatMap(({ floor, detail }) => (detail && floor >= context.floor - DETAIL_RETURNS_AFTER ? [detail] : [])));
  while (rewards.length < count) {
    const lastSlot = rewards.length === count - 1;
    const promised = rewards.some((reward) => TIER_ORDER.indexOf(reward.tier) >= minIndex);
    const tiers = TIER_ORDER.filter((_, i) => i <= maxIndex && (promised || !lastSlot || i >= minIndex));
    const open = tiers.filter((tier) => REWARD_KINDS.some((kind) => REWARD_TIERS[kind] === tier && !tried.has(kind)));
    if (!open.length) break;
    const weight = (tier: RewardTier) => weights[tier] * (context.favored?.some((kind) => REWARD_TIERS[kind] === tier && !tried.has(kind)) ? 2 : 1);
    let roll = random() * open.reduce((sum, tier) => sum + weight(tier), 0);
    const tier = open.find((option) => (roll -= weight(option)) <= 0) ?? open[0];
    const kinds = REWARD_KINDS.filter((kind) => REWARD_TIERS[kind] === tier && !tried.has(kind));
    const liked = kinds.filter((kind) => context.favored?.includes(kind));
    const roomy = kinds.filter((option) => !crowded(option, rewards));
    const drawable = liked.length && random() < FAVORED_CHANCE ? liked : roomy.length ? roomy : kinds;
    const fresh = drawable.filter((option) => !recentKinds.has(option));
    const pool = fresh.length ? fresh : drawable;
    const kind = pool[Math.floor(random() * pool.length)];
    tried.add(kind);
    const reward = makeReward(kind, party, context, seen, random);
    if (!reward) continue;
    rewards.push(reward);
    const detail = detailOf(reward);
    if (detail) seen.add(detail);
  }
  return rewards;
}

export const isNature = (key: string): boolean => (NATURE_KEYS as readonly string[]).includes(key);
