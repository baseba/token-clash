import { dexNumber, speciesData, formData, SPECIES_IDS, statsFor, PERFECT_IVS, effectiveness, type MajorStatus, type SpeciesData } from '../../catalog/domain/creatures.js';
import { drawWeighted, shuffled, rng, type Random } from '../../shared/domain/random.js';
import { BATTLE_LEVEL, buildFighter, usableMovepool, MOVES_PER_FIGHTER } from './fighter.js';
import { faintsItsUser, moveAt, moveData, type MoveData } from './moves.js';
import { isLegendary } from '../../catalog/domain/pokedex.js';
import type { Rarity, RosterEntry } from '../../catalog/domain/roster-entry.js';
import { autoOrder, choices, validActions, submit, needsAction, moveWillFail, BATTLE_SIZE } from './battle.js';
import type { Action, BattleFighter, BattleSide, BattleState, MoveAction, SlotChoice, SwitchAction } from './battle-types.js';
import { isRain, isSun, stageMult } from './conditions.js';
import { activeOf, allyOf, fighterAt, foesOf, freshBoosts, positionOf, sideIndexOf } from './engine/state.js';
import { reachOf, splitsItsHits, spreadTargets, targetOptions } from './engine/targeting.js';
import { alwaysDamages, drawSpecies, randomize, GUARANTEED_ATTACKS } from './random-party.js';
import { PARTY_SIZE } from './team-preview.js';

export const AI_LEVELS = ['easy', 'mid', 'hard', 'veryhard', 'skynet'] as const;
export type AiLevel = (typeof AI_LEVELS)[number];
export const isAiLevel = (value: string): value is AiLevel => AI_LEVELS.some((level) => level === value);

export const JEV_LEVEL = 'skynet';
const tactics = (level: AiLevel): Exclude<AiLevel, typeof JEV_LEVEL> => (level === JEV_LEVEL ? 'veryhard' : level);
export const AI_PREFIX = 'ai:';

export const aiTrainerId = (level: AiLevel): string => `${AI_PREFIX}${level}`;
export const aiFrame = (level: AiLevel): string => `ai-${level}`;
export const aiSeatId = (level: AiLevel, seatNumber: number): string => `${aiTrainerId(level)}#${seatNumber}`;
export function aiLevelOf(trainerId: string): AiLevel | null {
  if (!trainerId.startsWith(AI_PREFIX)) return null;
  const level = trainerId.slice(AI_PREFIX.length).split('#')[0];
  return isAiLevel(level) ? level : null;
}

const IMMUNE_BY_ABILITY: Record<string, string> = {
  levitate: 'ground', 'volt-absorb': 'electric', 'lightning-rod': 'electric', 'motor-drive': 'electric', 'water-absorb': 'water',
  'storm-drain': 'water', 'dry-skin': 'water', 'flash-fire': 'fire', 'sap-sipper': 'grass',
};
const STATUS_IMMUNE_TYPES: Record<MajorStatus, string[]> = { par: ['electric'], brn: ['fire'], psn: ['poison', 'steel'], tox: ['poison', 'steel'], frz: ['ice'], slp: [] };
const STATUS_VALUE: Record<string, number> = { slp: 70, par: 55, tox: 52, psn: 35, brn: 48, frz: 40 };

const STRONGEST_AI_TOTAL = 720;

const pickOne = <T>(list: readonly T[], random: Random): T => list[Math.floor(random() * list.length)];
const bst = (data: { stats: readonly number[] }): number => data.stats.reduce((a, b) => a + b, 0);
const fullyEvolved = (data: SpeciesData): boolean => data.stage >= data.chainLen - 1;
const hpShare = (fighter: BattleFighter): number => fighter.hp / fighter.stats.hp;

function rarityOf(id: number): Rarity {
  if (isLegendary(id)) return 'legendary';
  const total = bst(speciesData(id) as SpeciesData);
  return total >= 500 ? 'rare' : total >= 400 ? 'uncommon' : 'common';
}

export function aiPool(): number[] {
  return SPECIES_IDS.filter((id) => bst(speciesData(id) as SpeciesData) <= STRONGEST_AI_TOTAL);
}

function moveValue(move: MoveData, mon: { types: string[]; stats: { atk: number; satk: number } }): number {
  if (move.kind === 'status') {
    const ups = (Object.entries(move.boosts ?? {}) as [string, number][]).filter(([k]) =>
      move.target === 'self' && ['atk', 'satk', 'spd'].includes(k)).length;
    if (ups) return 55 + ups * 12;
    if (move.heal) return 60;
    if (move.status) return STATUS_VALUE[move.status] ?? 30;
    if (move.screen) return 45;
    if (move.weather === 'rain' && mon.types.includes('water')) return 50;
    if (move.volatile === 'leechseed') return 40;
    if (move.volatile === 'confusion') return 30;
    return 12;
  }
  let power = move.power || (move.fixedDamage ? 55 : move.ohko ? 30 : 0);
  if (move.multihit) power *= (move.multihit[0] + move.multihit[1]) / 2;
  const physical = move.category === 'physical';
  const stat = physical ? mon.stats.atk : mon.stats.satk;
  let value = power
    * ((move.accuracy ?? 100) / 100)
    * (move.type && mon.types.includes(move.type) ? 1.5 : 1)
    * (stat / Math.max(1, (mon.stats.atk + mon.stats.satk) / 2));
  if (move.flags.includes('recharge')) value *= 0.55;
  if (move.flags.includes('charge')) value *= 0.55;
  if (move.selfDestruct) value *= 0.3;
  if (move.recoil) value *= 0.9;
  if (move.priority > 0) value *= 1.1;
  if (move.secondary?.length) value *= 1.05;
  return value;
}

export function pickMoveset(entry: RosterEntry, difficulty: TrainedLevel, random: Random): string[] {
  const pool = usableMovepool(entry);
  if (pool.length <= MOVES_PER_FIGHTER) return shuffled(pool, random);
  const mon = buildFighter(entry);
  const scored = pool
    .map((id) => ({ id, move: moveData(id) as MoveData }))
    .map((x) => ({ ...x, value: moveValue(x.move, mon) }));
  const maxStatus = difficulty === 'hard' ? 1 : 2;
  const chosen: typeof scored = [];
  while (chosen.length < MOVES_PER_FIGHTER) {
    const types = new Set(chosen.filter((x) => x.move.kind === 'attack').map((x) => x.move.type));
    const statusCount = chosen.filter((x) => x.move.kind === 'status').length;
    const attacks = chosen.filter((x) => alwaysDamages(x.id)).length;
    let best: (typeof scored)[number] | null = null;
    let bestValue = -1;
    for (const candidate of scored) {
      if (chosen.includes(candidate)) continue;
      if (candidate.move.kind === 'status' && (statusCount >= maxStatus || attacks < GUARANTEED_ATTACKS)) continue;
      if (!alwaysDamages(candidate.id) && chosen.length >= MOVES_PER_FIGHTER - GUARANTEED_ATTACKS + attacks) continue;
      let value = candidate.value;
      if (candidate.move.kind === 'attack') value *= types.has(candidate.move.type) ? 0.4 : types.size ? 1.3 : 1;
      if (value > bestValue) [best, bestValue] = [candidate, value];
    }
    if (!best) break;
    chosen.push(best);
  }
  return chosen.map((x) => x.id);
}

export function canAttack(id: number): boolean {
  return usableMovepool({ finalID: id }).filter(alwaysDamages).length >= GUARANTEED_ATTACKS;
}

const diceBase = (id: number, index: number): RosterEntry => ({ id: `ai-${index}-${id}`, finalID: id, baseID: id, rarity: rarityOf(id), shiny: false, level: BATTLE_LEVEL, ivs: PERFECT_IVS, learned: [] });

function diceEntry(id: number, { random, index }: { random: Random; index: number }): RosterEntry {
  return randomize(diceBase(id, index), random);
}

const attackers = new Map<number, boolean>();

function attacksForSure(id: number): boolean {
  const known = attackers.get(id);
  if (known !== undefined) return known;
  const attacks = canAttack(id);
  attackers.set(id, attacks);
  return attacks;
}

export function aiTeamPool(): number[] {
  return aiPool().filter((id) => fullyEvolved(speciesData(id) as SpeciesData) && attacksForSure(id));
}

const RARITY_CHANCE: Record<Rarity, number> = { common: 20, uncommon: 40, rare: 35, legendary: 5 };

function drawTeamSpecies(pool: readonly number[], count: number, random: Random): number[] {
  const options = drawSpecies(pool, (id) => id, random);
  const rarities = options.map(rarityOf);
  const weights = rarities.map((rarity) => RARITY_CHANCE[rarity] / rarities.filter((other) => other === rarity).length);
  return Array.from({ length: Math.min(count, options.length) }, () => drawWeighted(options, weights, random));
}

const TRAINED_LEVELS = ['hard', 'veryhard', 'skynet'] as const;
type TrainedLevel = (typeof TRAINED_LEVELS)[number];
const isTrainedLevel = (level: AiLevel): level is TrainedLevel => TRAINED_LEVELS.some((trained) => trained === level);
const FAST_BASE_SPEED = 80;
const FULL_EVS = 252;

function trainedEntry(id: number, { random, index, difficulty }: { random: Random; index: number; difficulty: TrainedLevel }): RosterEntry {
  const base = diceBase(id, index);
  const [, attack, , specialAttack, , speed] = (speciesData(id) as SpeciesData).stats;
  const physical = attack >= specialAttack;
  const fast = speed >= FAST_BASE_SPEED;
  const nature = physical ? (fast ? 'jolly' : 'adamant') : fast ? 'timid' : 'modest';
  const evs = { hp: 6, atk: physical ? FULL_EVS : 0, def: 0, satk: physical ? 0 : FULL_EVS, sdef: 0, spd: FULL_EVS };
  const rolled = randomize(base, random);
  return { ...rolled, moveset: pickMoveset(base, difficulty, random), natureChoice: nature, evs };
}

export function buildAiTeam({ difficulty, random = Math.random }: { difficulty: AiLevel; random?: Random }): RosterEntry[] {
  const ids = drawTeamSpecies(aiTeamPool(), PARTY_SIZE, random);
  return ids.map((id, index) => (isTrainedLevel(difficulty) ? trainedEntry(id, { random, index, difficulty }) : diceEntry(id, { random, index })));
}

export function buildAiRandomParty({ random = Math.random }: { random?: Random } = {}): RosterEntry[] {
  const ids = drawTeamSpecies(aiTeamPool(), PARTY_SIZE, random);
  return ids.map((id, index) => diceEntry(id, { random, index }));
}

const REROLL_CHOICES = 3;
const PICK_NOISE: Record<'hard' | 'veryhard', number> = { hard: 2, veryhard: 0.5 };

export function aiRerollCandidates(own: RosterEntry[], random: Random = Math.random): RosterEntry[] {
  const taken = new Set(own.map((entry) => dexNumber(entry.finalID)));
  const free = aiTeamPool().filter((id) => !taken.has(dexNumber(id)));
  return drawTeamSpecies(free, REROLL_CHOICES, random).map((id, i) => diceBase(id, PARTY_SIZE + i));
}

export function aiRerollIndex({ difficulty: level, own, random = Math.random }: { difficulty: AiLevel; own: RosterEntry[]; random?: Random }): number {
  const difficulty = tactics(level);
  if (difficulty === 'easy' || difficulty === 'mid') return Math.floor(random() * own.length);
  const strength = (index: number) => bst(speciesData(own[index].finalID) ?? { stats: [] });
  return own.map((_, index) => index).reduce((weakest, index) => (strength(index) < strength(weakest) ? index : weakest), 0);
}

export function aiPicks({
  difficulty: level,
  own,
  random = Math.random,
  count: wanted = BATTLE_SIZE,
}: { difficulty: AiLevel; own: RosterEntry[]; random?: Random; count?: number }): number[] {
  const difficulty = tactics(level);
  const order = own.map((_, i) => i);
  const count = Math.max(0, Math.min(wanted, own.length));
  if (difficulty === 'easy' || difficulty === 'mid') return shuffled(order, random).slice(0, count);
  const strength = (index: number) => bst(speciesData(own[index].finalID) ?? { stats: [] }) / 150;
  return order
    .map((index) => ({ index, score: strength(index) + random() * PICK_NOISE[difficulty] }))
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map((x) => x.index);
}

const guesses = new Map<string, MoveData[]>();

function expectedMoves(fighter: BattleFighter): MoveData[] {
  const key = `${fighter.speciesId}:${fighter.level}`;
  const known = guesses.get(key);
  if (known) return known;
  const probe: RosterEntry = { id: fighter.uid, finalID: fighter.speciesId, baseID: fighter.speciesId, rarity: fighter.rarity, shiny: fighter.shiny, level: fighter.level, ivs: PERFECT_IVS };
  const moves = pickMoveset(probe, 'hard', () => 0.5).map(moveData) as MoveData[];
  guesses.set(key, moves);
  return moves;
}

const reserveSeat = (seat: number): number => -1 - seat;
const neverSentIn = (fighter: BattleFighter): BattleFighter => ({ ...fighter, seat: reserveSeat(fighter.seat) });

function believedFoe(fighter: BattleFighter): BattleFighter {
  if (!fighter.seen) return neverSentIn(fighter);
  const look = fighter.volatiles.illusion ?? fighter.seenAs;
  let moves = fighter.moves;
  let volatiles = fighter.volatiles;
  if (!fighter.volatiles.transformed) {
    const known = (move: MoveData) => fighter.revealedMoves.has(move.key);
    const extra = expectedMoves(fighter).filter((g) => !fighter.moves.some((m) => known(m) && m.key === g.key));
    const slots = fighter.moves.map((m) => (known(m) ? m : extra.shift()));
    moves = slots.filter(Boolean) as MoveData[];
    const slotOf = (slot: number | null | undefined) => (slot == null || !slots[slot] ? undefined : moves.indexOf(slots[slot]));
    volatiles = { ...fighter.volatiles, charging: slotOf(fighter.volatiles.charging), mustRecharge: slotOf(fighter.volatiles.mustRecharge) };
  }
  const base = fighter.form ? formData(fighter.form)?.base : speciesData(fighter.speciesId)?.stats;
  const stats = fighter.volatiles.transformed || !base ? { ...fighter.stats } : statsFor(base, PERFECT_IVS, fighter.level);
  const share = fighter.hp / fighter.stats.hp;
  const ability = fighter.revealedAbilities.has(fighter.ability) ? fighter.ability : null;
  return {
    ...fighter,
    types: look?.types ?? fighter.types,
    stats,
    baseStats: stats,
    hp: fighter.hp > 0 ? Math.max(1, Math.round(stats.hp * share)) : 0,
    moves,
    volatiles,
    pp: Object.fromEntries(moves.map((m) => [m.key, m.pp])),
    ability,
    baseAbility: ability,
  };
}

export function beliefOf(battle: BattleState, sideIndex: number): BattleState {
  const { random, ...state } = battle;
  const copy = structuredClone(state) as BattleState;
  const theirs = copy.sides[1 - sideIndex];
  for (const slot of theirs.slots) slot.action = null;
  for (const fighter of theirs.team) Object.assign(fighter, believedFoe(fighter));
  return copy;
}

function typeEffect(move: MoveData, target: BattleFighter, knowsAbilities: boolean): number {
  let multiplier = effectiveness(move.type, target.types);
  if (knowsAbilities && IMMUNE_BY_ABILITY[target.ability as string] === move.type) multiplier = 0;
  return multiplier;
}

function speedOf(fighter: BattleFighter): number {
  return fighter.stats.spd * stageMult(fighter.boosts.spd) * (fighter.status?.kind === 'par' ? 0.5 : 1);
}

function sharesHitsWithPartner(battle: BattleState, target: BattleFighter, move: MoveData, knowsAbilities: boolean): boolean {
  const partner = splitsItsHits(move) && positionOf(battle, target) !== null ? allyOf(battle, target) : null;
  return partner !== null && typeEffect(move, partner, knowsAbilities) > 0;
}

export function estimateDamage(
  battle: BattleState,
  attacker: BattleFighter,
  target: BattleFighter,
  move: MoveData | null | undefined,
  knowsAbilities = true,
): number {
  if (!move || move.kind === 'status') return 0;
  const eff = typeEffect(move, target, knowsAbilities);
  if (eff === 0) return 0;
  if (move.ohko) return target.level > attacker.level ? 0 : target.hp * ((move.accuracy ?? 30) / 100);
  if (move.fixedDamage) return move.fixedDamage === 'level' ? attacker.level : Number(move.fixedDamage) || 0;
  const physical = move.category === 'physical';
  const attack = (physical ? attacker.stats.atk : attacker.stats.satk) * stageMult(attacker.boosts[physical ? 'atk' : 'satk']);
  const defense = (physical ? target.stats.def : target.stats.sdef) * stageMult(target.boosts[physical ? 'def' : 'sdef']);
  let power = move.power || 0;
  if (move.multihit) power *= sharesHitsWithPartner(battle, target, move, knowsAbilities) ? 1 : (move.multihit[0] + move.multihit[1]) / 2;
  let dmg = (((2 * attacker.level) / 5 + 2) * power * (attack / Math.max(1, defense))) / 50 + 2;
  if (move.type && attacker.types.includes(move.type)) dmg *= attacker.ability === 'adaptability' ? 2 : 1.5;
  dmg *= eff * 0.925 * ((move.accuracy ?? 100) / 100);
  const weather = battle.field.weather;
  if (isSun(weather)) dmg *= move.type === 'fire' ? 1.5 : move.type === 'water' ? 0.5 : 1;
  if (isRain(weather)) dmg *= move.type === 'water' ? 1.5 : move.type === 'fire' ? 0.5 : 1;
  if (attacker.status?.kind === 'brn' && physical && attacker.ability !== 'guts') dmg *= 0.5;
  const { screens } = battle.sides[sideIndexOf(battle, target)];
  if (screens.auroraveil || (physical ? screens.reflect : screens.lightscreen)) dmg *= 0.5;
  return dmg;
}

function bestDamage(battle: BattleState, attacker: BattleFighter, target: BattleFighter, knowsAbilities: boolean): number {
  let best = 0;
  for (const move of attacker.moves) best = Math.max(best, estimateDamage(battle, attacker, target, move, knowsAbilities));
  return best;
}

function statusImmune(target: BattleFighter, status: MajorStatus): boolean {
  if (target.status) return true;
  return STATUS_IMMUNE_TYPES[status].some((t) => target.types.includes(t));
}

export const AI_MODULES = ['checkBadMove', 'tryToFaint', 'checkViability', 'preferHighestDamage', 'hpAware', 'setupFirstTurn', 'smartSwitching', 'smartMonChoices', 'tryTo2hko', 'speedRace', 'lookahead'] as const;
export type AiModule = (typeof AI_MODULES)[number];

export interface AiProfile {
  modules: readonly AiModule[];
  noise: number;
  switchFailure: number;
}

const BASIC: readonly AiModule[] = ['checkBadMove', 'tryToFaint', 'checkViability'];
const SMART: readonly AiModule[] = [...BASIC, 'preferHighestDamage', 'hpAware', 'setupFirstTurn', 'smartSwitching', 'smartMonChoices'];

export const AI_PROFILES: Record<Exclude<AiLevel, typeof JEV_LEVEL>, AiProfile> = {
  easy: { modules: [], noise: 60, switchFailure: 1 },
  mid: { modules: BASIC, noise: 30, switchFailure: 1 },
  hard: { modules: SMART, noise: 12, switchFailure: 0.4 },
  veryhard: { modules: [...SMART, 'tryTo2hko', 'speedRace', 'lookahead'], noise: 0, switchFailure: 0 },
};

const BASE_SCORE = 100;
const BAD_MOVE = -100;
const KO_BONUS = 40;
const PRIORITY_KO_BONUS = 20;
const DAMAGE_WEIGHT = 30;
const HIGHEST_DAMAGE_BONUS = 15;
const SETUP_FIRST_TURN_BONUS = 15;
const LOW_HP = 0.3;
const TWO_HIT_BONUS = 10;
const DOOMED_PENALTY = 25;

const has = (profile: AiProfile, module: AiModule): boolean => profile.modules.includes(module);

const rivalHasScreens = (battle: BattleState, sideIndex: number): boolean => Object.keys(battle.sides[1 - sideIndex].screens).length > 0;

const losesTheBattle = (battle: BattleState, me: BattleFighter, move: MoveData): boolean =>
  faintsItsUser(move) && battle.sides[sideIndexOf(battle, me)].team.every((fighter) => fighter === me || fighter.hp <= 0);

function withoutLosingMoves(battle: BattleState, me: BattleFighter, profile: AiProfile, options: Action[]): Action[] {
  if (!has(profile, 'checkBadMove')) return options;
  const kept = options.filter((option) => option.type !== 'move' || !losesTheBattle(battle, me, moveAt(me, option.move)));
  return kept.length ? kept : options;
}

function badMove(battle: BattleState, sideIndex: number, idx: number, me: BattleFighter, foe: BattleFighter, knowsAbilities: boolean): boolean {
  const move = moveAt(me, idx);
  const side = battle.sides[sideIndex];
  if (moveWillFail(battle, me, idx, foe)) return true;
  if (move.kind !== 'status') return estimateDamage(battle, me, foe, move, knowsAbilities) <= 0;
  if (move.status) return statusImmune(foe, move.status);
  if (move.heal) return hpShare(me) >= 1;
  if (move.screen) return !!side.screens[move.screen] || (move.screen === 'auroraveil' && !['hail', 'snow'].includes(battle.field.weather as string));
  if (move.weather && battle.field.weather === move.weather) return true;
  if (move.terrain && battle.field.terrain === move.terrain) return true;
  if (move.clearsScreens && rivalHasScreens(battle, sideIndex)) return false;
  if (move.boosts && move.target === 'self') {
    const ups = (Object.entries(move.boosts) as [keyof BattleFighter['boosts'], number][]).filter(([, v]) => v > 0);
    return !ups.length || ups.every(([k]) => (me.boosts[k] ?? 0) >= 6);
  }
  if (move.boosts) return (Object.keys(move.boosts) as (keyof BattleFighter['boosts'])[]).every((k) => (foe.boosts[k] ?? 0) <= -6);
  if (move.volatile === 'leechseed') return foe.types.includes('grass') || !!foe.volatiles.leechSeed;
  if (move.volatile === 'confusion') return !!foe.volatiles.confusion;
  if (move.volatile === 'attract') return !!foe.volatiles.attract;
  return false;
}

function viability(battle: BattleState, sideIndex: number, move: MoveData, me: BattleFighter, foe: BattleFighter, damage: number, threat: number): number {
  if (move.kind !== 'status') {
    let score = DAMAGE_WEIGHT * Math.min(1, damage / Math.max(1, foe.hp));
    if (move.selfDestruct) score -= 30;
    if (move.flags.includes('recharge') && damage < foe.hp) score -= 15;
    return score;
  }
  if (move.status) return move.status === 'par' && speedOf(foe) <= speedOf(me) ? -5 : ((STATUS_VALUE[move.status] ?? 30) - 40) / 2;
  if (move.heal) return hpShare(me) < 0.5 ? 25 : hpShare(me) < 0.7 ? 5 : -20;
  if (move.screen) return threat > 0.25 ? 12 : 0;
  if (move.weather || move.terrain) return (move.weather === 'rain' && me.types.includes('water')) || (move.weather === 'sun' && me.types.includes('fire')) ? 10 : -10;
  if (move.clearsScreens) return rivalHasScreens(battle, sideIndex) ? 12 : -15;
  if (move.boosts && move.target === 'self') return hpShare(me) >= 0.6 && threat < 0.5 ? 12 : -12;
  if (move.boosts) return -8;
  if (move.volatile === 'leechseed') return 6;
  return -15;
}

export function scoreMoves(
  battle: BattleState,
  sideIndex: number,
  me: BattleFighter,
  foe: BattleFighter,
  profile: AiProfile,
  random: Random,
  legal: Action[] = validActions(battle, sideIndex),
): { action: MoveAction; score: number }[] {
  const actions = legal.filter((o): o is MoveAction => o.type === 'move');
  if (!foe || foe.hp <= 0) return actions.map((action) => ({ action, score: BASE_SCORE }));
  const threat = bestDamage(battle, foe, me, true) / Math.max(1, me.hp);
  const damages = actions.map((action) => estimateDamage(battle, me, foe, moveAt(me, action.move), true));
  const strongest = Math.max(...damages);
  const firstTurn = !me.volatiles.acted;
  return actions.map((action, i) => {
    const move = moveAt(me, action.move);
    const damage = damages[i];
    const attacking = move.kind !== 'status';
    let score = BASE_SCORE;
    if (has(profile, 'checkBadMove') && badMove(battle, sideIndex, action.move, me, foe, true)) score += BAD_MOVE;
    if (has(profile, 'tryToFaint') && attacking && damage >= foe.hp) {
      score += KO_BONUS;
      if (move.priority > 0 && threat >= 1 && speedOf(foe) >= speedOf(me)) score += PRIORITY_KO_BONUS;
    }
    if (has(profile, 'checkViability')) score += viability(battle, sideIndex, move, me, foe, damage, threat);
    if (has(profile, 'preferHighestDamage') && attacking && damage > 0 && damage === strongest) score += HIGHEST_DAMAGE_BONUS;
    if (has(profile, 'tryTo2hko') && attacking && damage < foe.hp && damage * 2 >= foe.hp) score += TWO_HIT_BONUS;
    if (has(profile, 'speedRace') && threat >= 1 && speedOf(foe) > speedOf(me) && !(attacking && damage >= foe.hp && move.priority > 0)) score -= DOOMED_PENALTY;
    if (has(profile, 'hpAware') && hpShare(me) < LOW_HP) {
      if (!attacking && !move.heal) score -= 20;
      if (move.selfDestruct) score += 35;
    }
    if (has(profile, 'setupFirstTurn') && firstTurn && !attacking && ((move.boosts && move.target === 'self') || move.screen || move.sideCondition)) score += SETUP_FIRST_TURN_BONUS;
    return { action, score: score + random() * (profile.noise || 0.01) };
  });
}

export function scoreMove(battle: BattleState, sideIndex: number, idx: number): number {
  const me = activeOf(battle, sideIndex);
  const scored = scoreMoves(battle, sideIndex, me, activeOf(battle, 1 - sideIndex), AI_PROFILES.veryhard, () => 0, me.moves.map((_, move) => ({ type: 'move', move })));
  return scored.find((x) => x.action.move === idx)?.score ?? 0;
}

function matchupScore(battle: BattleState, mon: BattleFighter, foe: BattleFighter | null | undefined, knowsAbilities: boolean): number {
  if (!foe || foe.hp <= 0) return hpShare(mon);
  const dealt = Math.min(1, bestDamage(battle, mon, foe, knowsAbilities) / foe.hp);
  const taken = Math.min(1, bestDamage(battle, foe, mon, knowsAbilities) / Math.max(1, mon.hp));
  const faster = speedOf(mon) > speedOf(foe) ? 0.15 : 0;
  return dealt - taken + faster + hpShare(mon) * 0.3;
}

const STANDING_VALUE = 1;

function sideValue(side: BattleSide): number {
  return side.team.reduce((sum, fighter) => sum + (fighter.hp > 0 ? STANDING_VALUE + hpShare(fighter) : 0), 0);
}

function evaluate(battle: BattleState, sideIndex: number): number {
  if (battle.status === 'finished') return battle.winner === sideIndex ? 100 : battle.winner === null ? 0 : -100;
  return sideValue(battle.sides[sideIndex]) - sideValue(battle.sides[1 - sideIndex]);
}

const SEARCH_SEEDS = 2;

function lookahead(battle: BattleState, sideIndex: number, options: Action[]): Action {
  const replies = validActions(battle, 1 - sideIndex);
  let best = options[0];
  let bestValue = -Infinity;
  for (const mine of options) {
    const outcomes = replies.map((reply) => {
      let total = 0;
      for (let seed = 0; seed < SEARCH_SEEDS; seed++)
        total += playOut(battle, sideIndex, [mine], 1 - sideIndex, [reply], `${battle.turn}:${seed}:${JSON.stringify(mine)}:${JSON.stringify(reply)}`);
      return total / SEARCH_SEEDS;
    });
    const tiebreak = mine.type === 'move' ? scoreMove(battle, sideIndex, mine.move) / 1e5 : 0;
    const value = 0.6 * Math.min(...outcomes) + 0.4 * (outcomes.reduce((a, x) => a + x, 0) / outcomes.length) + tiebreak - (mine.type === 'switch' ? LOOKAHEAD_SWITCH_COST : 0);
    if (value > bestValue) [best, bestValue] = [mine, value];
  }
  return best;
}

function searchedOrPlanned<Choice>(search: () => Choice, planned: () => Choice): Choice {
  try {
    return search();
  } catch {
    return planned();
  }
}

function chooseReplacement(battle: BattleState, sideIndex: number, foe: BattleFighter, profile: AiProfile, switches: SwitchAction[], random: Random): SwitchAction {
  if (!has(profile, 'smartMonChoices')) return profile.noise >= AI_PROFILES.easy.noise ? switches[0] : pickOne(switches, random);
  const side = battle.sides[sideIndex];
  if (foe && foe.hp > 0) {
    const revenge = switches.find((action) => {
      const mon = side.team[action.to];
      return speedOf(mon) > speedOf(foe) && bestDamage(battle, mon, foe, true) >= foe.hp;
    });
    if (revenge) return revenge;
  }
  return switches
    .map((action) => ({ action, score: matchupScore(battle, side.team[action.to], foe, true) + random() * profile.noise * 0.002 }))
    .sort((x, y) => y.score - x.score)[0].action;
}

const SWITCH_MARGIN = 0.35;
const LOOKAHEAD_SWITCH_COST = 0.25;

const justCameIn = (battle: BattleState, me: BattleFighter): boolean => battle.turn > 1 && me.activeTurns < 1;

function shouldSwitch(
  battle: BattleState,
  sideIndex: number,
  me: BattleFighter,
  foe: BattleFighter,
  profile: AiProfile,
  best: number,
  switches: SwitchAction[],
  random: Random,
): SwitchAction | null {
  if (!switches.length || !has(profile, 'smartSwitching') || random() < profile.switchFailure) return null;
  const side = battle.sides[sideIndex];
  if (justCameIn(battle, me)) return null;
  const canKo = bestDamage(battle, me, foe, true) >= foe.hp;
  const doomed = bestDamage(battle, foe, me, true) >= me.hp && speedOf(foe) > speedOf(me);
  const stuck = best < BASE_SCORE;
  if (canKo || !(doomed || stuck)) return null;
  const here = matchupScore(battle, me, foe, true);
  const alt = switches
    .map((action) => ({ action, score: matchupScore(battle, side.team[action.to], foe, true) }))
    .sort((x, y) => y.score - x.score)[0];
  if (alt.score <= here + SWITCH_MARGIN) return null;
  return alt.action;
}

export function chooseAction(battle: BattleState, sideIndex: number, level: AiLevel, random: Random = Math.random): Action | null {
  const profile = AI_PROFILES[tactics(level)];
  const options = withoutLosingMoves(battle, activeOf(battle, sideIndex), profile, validActions(battle, sideIndex));
  if (!options.length) return null;
  if (options.length === 1) return options[0];
  const belief = beliefOf(battle, sideIndex);
  const switches = options.filter((o): o is SwitchAction => o.type === 'switch');
  const me = activeOf(belief, sideIndex);
  const foe = activeOf(belief, 1 - sideIndex);

  if (!options.some((o) => o.type === 'move')) return chooseReplacement(belief, sideIndex, foe, profile, switches, random);
  const scored = scoreMoves(belief, sideIndex, me, foe, profile, random, options).sort((x, y) => y.score - x.score);
  const planned = () => shouldSwitch(belief, sideIndex, me, foe, profile, scored[0].score, switches, random) ?? scored[0].action;
  if (!has(profile, 'lookahead')) return planned();
  const shortlist = [...scored.map((x) => x.action), ...(justCameIn(belief, me) ? [] : switches)];
  return searchedOrPlanned(() => lookahead(belief, sideIndex, shortlist), planned);
}

const SPREAD_SHARE = 0.75;
const ALLY_HIT_WEIGHT = 40;
const ALLY_HEAL_BONUS = 25;
const PLANS_PER_SLOT = 3;
const ORDERS_SEARCHED = 6;
const RIVAL_REPLIES = 4;
const HEALS_TARGET = new Set(['heal-pulse', 'floral-healing', 'pollen-puff']);

interface Plan {
  action: Action;
  score: number;
  target: BattleFighter | null;
  kos?: boolean;
}

interface Order {
  actions: Action[];
  score: number;
}

const smartIn = (profile: AiProfile): boolean => has(profile, 'checkViability');
const noiseOf = (profile: AiProfile, random: Random): number => random() * (profile.noise || 0.01);
const plain = (action: Action, score: number): Plan => ({ action, score, target: null });

function mostThreatening(battle: BattleState, me: BattleFighter, foes: BattleFighter[]): BattleFighter | null {
  let worst: BattleFighter | null = null;
  let worstDamage = -1;
  for (const foe of foes) {
    const damage = bestDamage(battle, foe, me, true);
    if (damage > worstDamage) [worst, worstDamage] = [foe, damage];
  }
  return worst;
}

function allyPlan(me: BattleFighter, action: MoveAction, ally: BattleFighter, profile: AiProfile, random: Random): Plan {
  const move = moveAt(me, action.move);
  const share = hpShare(ally);
  const support = HEALS_TARGET.has(move.id) ? (share < 0.5 ? ALLY_HEAL_BONUS : share < 0.7 ? 5 : BAD_MOVE) : move.aimable ? 5 : BAD_MOVE;
  return plain(action, BASE_SCORE + (smartIn(profile) ? support : 0) + noiseOf(profile, random));
}

function spreadPlan(battle: BattleState, me: BattleFighter, action: MoveAction, profile: AiProfile, random: Random): Plan {
  const move = moveAt(me, action.move);
  const struck = spreadTargets(battle, me, move);
  const share = struck.length > 1 ? SPREAD_SHARE : 1;
  let score = BASE_SCORE;
  let landed = false;
  for (const target of struck) {
    const damage = estimateDamage(battle, me, target, move, true) * share;
    const portion = Math.min(1, damage / Math.max(1, target.hp));
    if (sideIndexOf(battle, target) === sideIndexOf(battle, me)) score -= ALLY_HIT_WEIGHT * portion;
    else {
      landed = landed || damage > 0;
      score += DAMAGE_WEIGHT * portion + (damage >= target.hp ? KO_BONUS : 0);
    }
  }
  if (!landed) score += BAD_MOVE;
  return plain(action, (smartIn(profile) ? score : BASE_SCORE) + noiseOf(profile, random));
}

function movePlans(
  battle: BattleState,
  me: BattleFighter,
  action: MoveAction,
  scored: Map<BattleFighter, Map<number, number>>,
  threat: BattleFighter | null,
  profile: AiProfile,
  random: Random,
): Plan[] {
  const move = moveAt(me, action.move);
  const against = (foe: BattleFighter | null) => (foe ? scored.get(foe)?.get(action.move) : undefined) ?? BASE_SCORE;
  switch (reachOf(move)) {
    case 'one': {
      const options = targetOptions(battle, me, move);
      if (!options.length) return [plain(action, BASE_SCORE + BAD_MOVE)];
      return options.map((aim): Plan => {
        const target = fighterAt(battle, aim);
        const aimed = { ...action, aim };
        if (target === me) return plain(aimed, against(threat));
        if (sideIndexOf(battle, target) === sideIndexOf(battle, me)) return allyPlan(me, aimed, target, profile, random);
        return { action: aimed, score: against(target), target, kos: estimateDamage(battle, me, target, move, true) >= target.hp };
      });
    }
    case 'every':
      return [move.kind === 'status' ? plain(action, against(threat)) : spreadPlan(battle, me, action, profile, random)];
    case 'randomFoe': {
      const foes = [...scored.keys()];
      return [plain(action, foes.length ? foes.reduce((sum, foe) => sum + against(foe), 0) / foes.length : BASE_SCORE)];
    }
    case 'nobody':
    case 'lastAttacker':
      return [plain(action, against(threat))];
  }
}

function slotPlans(battle: BattleState, sideIndex: number, { at, actions }: SlotChoice, profile: AiProfile, random: Random): Plan[] {
  const me = fighterAt(battle, at);
  const foes = foesOf(battle, me);
  const moves = withoutLosingMoves(battle, me, profile, actions).filter((option): option is MoveAction => option.type === 'move');
  const switches = actions.filter((option): option is SwitchAction => option.type === 'switch');
  const threat = mostThreatening(battle, me, foes);
  const scored = new Map(foes.map((foe) => [foe, new Map(scoreMoves(battle, sideIndex, me, foe, profile, random, moves).map((x) => [x.action.move, x.score]))]));
  const plans = moves.flatMap((action) => movePlans(battle, me, action, scored, threat, profile, random));
  const best = Math.max(...plans.map((plan) => plan.score));
  const escape = threat ? shouldSwitch(battle, sideIndex, me, threat, profile, best, switches, random) : null;
  if (escape) plans.push(plain(escape, best + 1));
  return plans.sort((a, b) => b.score - a.score).slice(0, PLANS_PER_SLOT);
}

function overkill([first, second]: Plan[], [one, two]: BattleFighter[]): number {
  if (!first.target || first.target !== second.target) return 0;
  const [lead, follow] = speedOf(one) >= speedOf(two) ? [first, second] : [second, first];
  return lead.kos ? DAMAGE_WEIGHT + (follow.kos ? KO_BONUS : 0) : 0;
}

const incoming = (action: Action): number | null => (action.type === 'switch' ? action.to : null);

function jointOrders(plans: Plan[][], fighters: BattleFighter[]): Order[] {
  const [firsts, seconds] = plans;
  if (!seconds) return firsts.map((plan) => ({ actions: [plan.action], score: plan.score }));
  const orders: Order[] = [];
  for (const first of firsts)
    for (const second of seconds) {
      if (incoming(first.action) !== null && incoming(first.action) === incoming(second.action)) continue;
      orders.push({ actions: [first.action, second.action], score: first.score + second.score - overkill([first, second], fighters) });
    }
  return orders.sort((a, b) => b.score - a.score);
}

function replacements(battle: BattleState, sideIndex: number, owed: SlotChoice[], profile: AiProfile, random: Random): Action[] {
  const taken = new Set<number>();
  return owed.map(({ at, actions }) => {
    const switches = actions.filter((option): option is SwitchAction => option.type === 'switch' && !taken.has(option.to));
    const leaving = fighterAt(battle, at);
    const picked = chooseReplacement(battle, sideIndex, foesOf(battle, leaving)[0] ?? leaving, profile, switches, random);
    taken.add(picked.to);
    return picked;
  });
}

function plannedOrders(battle: BattleState, seat: number, profile: AiProfile, random: Random, owed: SlotChoice[] = choices(battle, seat)): Order[] {
  const sideIndex = battle.seats[seat].side;
  if (!owed.length) return [];
  if (battle.phase !== 'choose') return [{ actions: replacements(battle, sideIndex, owed, profile, random), score: 0 }];
  const fighters = owed.map(({ at }) => fighterAt(battle, at));
  return jointOrders(owed.map((choice) => slotPlans(battle, sideIndex, choice, profile, random)), fighters);
}

const DRAGS_OUT_WITHOUT_HITTING = new Set(['roar', 'whirlwind']);
const dragsOut = (move: MoveData): boolean => !!move.forceSwitch || DRAGS_OUT_WITHOUT_HITTING.has(move.id);

const dragsAFoeOut = (battle: BattleState, seat: number, actions: Action[]): boolean =>
  choices(battle, seat).some(({ at }, index) => {
    const action = actions[index];
    return action.type === 'move' && dragsOut(moveAt(fighterAt(battle, at), action.move));
  });

const unknownLike = (shown: BattleFighter): BattleFighter => ({ ...shown, hp: shown.stats.hp, status: null, boosts: freshBoosts(), types: [], ability: null, baseAbility: null, item: null });

function standInForReserves(battle: BattleState, sideIndex: number): void {
  const side = battle.sides[sideIndex];
  side.team = side.team.map((fighter) => {
    const slot = side.slots.find((held) => held.seat === reserveSeat(fighter.seat));
    return slot ? unknownLike(side.team[slot.fighter]) : fighter;
  });
}

function playOut(battle: BattleState, seat: number, mine: Action[], rival: number, reply: Action[], seed: string): number {
  const { random, ...state } = battle;
  const copy = structuredClone(state) as BattleState;
  copy.random = rng(seed);
  if (dragsAFoeOut(copy, seat, mine)) standInForReserves(copy, battle.seats[rival].side);
  const scripted = new Map([[seat, mine], [rival, reply]]);
  const owing = () => copy.seats.findIndex((_, index) => needsAction(copy, index));
  for (let actor = owing(); actor !== -1 && copy.turn === battle.turn; actor = owing()) {
    const actions = scripted.get(actor) ?? plannedOrders(copy, actor, AI_PROFILES.veryhard, () => 0)[0].actions;
    scripted.delete(actor);
    submit(copy, actor, ...actions);
  }
  return evaluate(copy, battle.seats[seat].side);
}

function searchOrders(battle: BattleState, seat: number, orders: Order[]): Action[] {
  const sideIndex = battle.seats[seat].side;
  const rival = battle.seats.findIndex((other, index) => other.side !== sideIndex && needsAction(battle, index));
  const replies = plannedOrders(battle, rival, AI_PROFILES.veryhard, () => 0).slice(0, RIVAL_REPLIES).map((order) => order.actions);
  let best = orders[0].actions;
  let bestValue = -Infinity;
  for (const mine of orders) {
    const outcomes = replies.map((reply) => {
      let total = 0;
      for (let seed = 0; seed < SEARCH_SEEDS; seed++)
        total += playOut(battle, seat, mine.actions, rival, reply, `${battle.turn}:${seed}:${JSON.stringify(mine.actions)}:${JSON.stringify(reply)}`);
      return total / SEARCH_SEEDS;
    });
    const value = 0.6 * Math.min(...outcomes) + 0.4 * (outcomes.reduce((sum, x) => sum + x, 0) / outcomes.length) + mine.score / 1e5;
    if (value > bestValue) [best, bestValue] = [mine.actions, value];
  }
  return best;
}

const PLAY_OUT_LIMIT = 2000;

function playAiOrder(battle: BattleState, seat: number, level: AiLevel, random: Random): void {
  const planned = chooseOrder(battle, seat, level, random);
  try {
    submit(battle, seat, ...(planned.length ? planned : autoOrder(battle, seat)));
  } catch {
    submit(battle, seat, ...autoOrder(battle, seat));
  }
}

export function playToTheEnd(battle: BattleState, levelOf: (seat: number) => AiLevel, random: Random = Math.random): void {
  for (let rounds = 0; battle.status === 'active' && rounds < PLAY_OUT_LIMIT; rounds++)
    for (const seat of battle.seats.keys()) if (battle.status === 'active' && needsAction(battle, seat)) playAiOrder(battle, seat, levelOf(seat), random);
}

export function chooseOrder(battle: BattleState, seat: number, level: AiLevel, random: Random = Math.random): Action[] {
  if (battle.slots === 1) {
    const action = chooseAction(battle, seat, level, random);
    return action ? [action] : [];
  }
  const profile = AI_PROFILES[tactics(level)];
  const belief = beliefOf(battle, battle.seats[seat].side);
  const orders = plannedOrders(belief, seat, profile, random, choices(battle, seat));
  if (!orders.length) return [];
  if (has(profile, 'lookahead') && belief.phase === 'choose') return searchedOrPlanned(() => searchOrders(belief, seat, orders.slice(0, ORDERS_SEARCHED)), () => orders[0].actions);
  return orders[0].actions;
}
