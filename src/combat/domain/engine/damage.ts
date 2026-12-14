import type { BoostKey, Boosts, MajorStatus } from '../../../catalog/domain/creatures.js';
import { MOVE_RULES, type MoveRuleApi } from '../rules/move-rules.js';
import { faintsItsUser } from '../moves.js';
import { isRain, isSun, poisoned, stageMult } from '../conditions.js';
import type { AnyMove, BattleFighter, BattleMove, BattleState } from '../battle-types.js';
import { dragOut, faint } from './switching.js';
import { asleep, clearHazards, clearScreens, cure, currentWeather, grounded, heal, hurt, setTypes, STAGE_LIMIT, typeEffectiveness, weatherFor } from './effects.js';
import { clamp, emit, freshBoosts, hasBench, nameOf, sideIndexOf, where } from './state.js';
import { addVolatile, boost, chain, clearTerrain, mul, run, setStatus } from './ability-engine.js';
import { abilityDef, anyActiveHas, flag, otherActiveHas, showAbility } from './abilities.js';
import { splitsItsHits } from './targeting.js';

const accuracyMult = (stage: number): number => (stage >= 0 ? (3 + stage) / 3 : 3 / (3 - stage));

export function bypassesSub(battle: BattleState, me: BattleFighter, move: AnyMove): boolean {
  return move.flags.includes('bypasssub') || flag(battle, me, 'infiltrates');
}

export function blockedByProtection(battle: BattleState, me: BattleFighter, target: BattleFighter | null, move: BattleMove, quiet = false): boolean {
  if (!target || target === me) return false;
  const guards = battle.sides[sideIndexOf(battle, target)].guards;
  const prot = target.volatiles.protect?.turn === battle.turn ? target.volatiles.protect.kind : null;
  const status = move.kind === 'status';
  const shielded = prot && move.flags.includes('protect') && !(status && ['kings-shield', 'obstruct', 'silk-trap'].includes(prot));
  const guarded =
    (guards.has('quickguard') && move.effectivePriority > 0 && move.flags.includes('protect')) ||
    (guards.has('wideguard') && move.spread) ||
    (guards.has('craftyshield') && status);
  if (!shielded && !guarded) return false;
  if (!quiet) emit(battle, { type: 'protected', ...where(battle, target), name: nameOf(target) });
  if (shielded && move.flags.includes('contact')) {
    if (prot === 'spiky-shield') hurt(battle, me, me.stats.hp / 8, 'spikyshield');
    if (prot === 'kings-shield') boost(battle, me, { atk: -1 }, target);
    if (prot === 'obstruct') boost(battle, me, { def: -2 }, target);
    if (prot === 'silk-trap') boost(battle, me, { spd: -1 }, target);
    if (prot === 'baneful-bunker') setStatus(battle, me, 'psn', target);
    if (prot === 'burning-bulwark') setStatus(battle, me, 'brn', target);
  }
  if (move.crashes) hurt(battle, me, me.stats.hp / 2, 'crash');
  return true;
}

function liftProtection(battle: BattleState, target: BattleFighter): void {
  const guards = battle.sides[sideIndexOf(battle, target)].guards;
  if (target.volatiles.protect?.turn !== battle.turn && !guards.size) return;
  delete target.volatiles.protect;
  delete target.volatiles.stall;
  guards.clear();
  emit(battle, { type: 'protectBroken', ...where(battle, target), name: nameOf(target) });
}

export function targetRefusal(me: BattleFighter, target: BattleFighter, move: AnyMove): string | null {
  if (move.id === 'synchronoise' && !target.types.some((t) => me.types.includes(t))) return 'noSharedType';
  if (move.id === 'captivate' && (!target.gender || !me.gender || target.gender === me.gender)) return !target.gender || !me.gender ? 'genderless' : 'sameGender';
  return null;
}

const SCREEN_SHARE: Record<BattleState['slots'], number> = { 1: 0.5, 2: 2732 / 4096 };

function screened(battle: BattleState, me: BattleFighter, target: BattleFighter, move: AnyMove): boolean {
  if (flag(battle, me, 'infiltrates')) return false;
  const screens = battle.sides[sideIndexOf(battle, target)].screens;
  if (screens.auroraveil) return true;
  return move.category === 'physical' ? !!screens.reflect : !!screens.lightscreen;
}

const STATUSED = new Set<MajorStatus | null>(['brn', 'par', 'psn', 'tox']);

function basePower(battle: BattleState, me: BattleFighter, target: BattleFighter, move: BattleMove): number {
  const sideIndex = sideIndexOf(battle, me);
  const side = battle.sides[sideIndex];
  const power = move.power;
  switch (move.id) {
    case 'eruption':
    case 'water-spout':
    case 'dragon-energy':
      return Math.max(1, Math.floor((150 * me.hp) / me.stats.hp));
    case 'facade':
      return STATUSED.has(me.status?.kind ?? null) ? power * 2 : power;
    case 'hex':
      return target.status || flag(battle, target, 'comatose') ? power * 2 : power;
    case 'venoshock':
    case 'barb-barrage':
      return poisoned(target.status?.kind ?? null) ? power * 2 : power;
    case 'lash-out':
      return me.loweredOnTurn === battle.turn ? power * 2 : power;
    case 'brine':
      return target.hp * 2 <= target.stats.hp ? power * 2 : power;
    case 'acrobatics':
      return power * 2;
    case 'payback':
      return battle.moved.has(target) ? power * 2 : power;
    case 'avalanche':
    case 'revenge':
      return me.turnHit?.by === target ? power * 2 : power;
    case 'assurance':
      return target.turnHit ? power * 2 : power;
    case 'stored-power':
    case 'power-trip':
      return power + 20 * Object.values(me.boosts).reduce((sum, v) => sum + Math.max(0, v), 0);
    case 'fury-cutter':
      return Math.min(160, power * 2 ** (me.volatiles.furyCutter ?? 0));
    case 'echoed-voice':
      return Math.min(200, power * battle.memory.echo.count);
    case 'retaliate':
      return side.faintedTurn === battle.turn - 1 ? power * 2 : power;
    case 'last-respects':
      return power + 50 * side.team.filter((o) => o.hp <= 0).length;
    case 'rage-fist':
      return Math.min(350, power + 50 * (me.timesHit ?? 0));
    case 'rising-voltage':
      return battle.field.terrain === 'electric' && grounded(battle, target) ? power * 2 : power;
    case 'expanding-force':
      return battle.field.terrain === 'psychic' && grounded(battle, me) ? power * 1.5 : power;
    case 'psyblade':
      return battle.field.terrain === 'electric' ? power * 1.5 : power;
    case 'misty-explosion':
      return battle.field.terrain === 'misty' && grounded(battle, me) ? power * 1.5 : power;
    case 'smelling-salts':
      return target.status?.kind === 'par' ? power * 2 : power;
    case 'wake-up-slap':
      return asleep(battle, target) ? power * 2 : power;
    case 'bolt-beak':
    case 'fishious-rend':
      return battle.moved.has(target) ? power : power * 2;
    case 'stomping-tantrum':
    case 'temper-flare':
      return me.volatiles.lastFailed ? power * 2 : power;
    case 'fickle-beam':
      return battle.random() < 0.3 ? power * 2 : power;
    default:
      return power;
  }
}

function afterHit(battle: BattleState, me: BattleFighter, target: BattleFighter, move: BattleMove): void {
  if (target.hp > 0) {
    if (move.id === 'smelling-salts' && target.status?.kind === 'par') cure(battle, target);
    if (move.id === 'wake-up-slap' && target.status?.kind === 'slp') cure(battle, target);
    if (move.id === 'clear-smog' && Object.values(target.boosts).some(Boolean)) {
      target.boosts = freshBoosts();
      emit(battle, { type: 'boostsReset', ...where(battle, target), name: nameOf(target) });
    }
    if (move.grounds && !target.volatiles.smackedDown && (target.types.includes('flying') || flag(battle, target, 'levitates') || target.volatiles.magnetRise || target.volatiles.telekinesis)) {
      target.volatiles.smackedDown = true;
      delete target.volatiles.magnetRise;
      delete target.volatiles.telekinesis;
      emit(battle, { type: 'volatile', ...where(battle, target), name: nameOf(target), kind: 'smackdown' });
    }
    if (move.binds && !target.volatiles.bound) {
      target.volatiles.bound = { turns: 4 + Math.floor(battle.random() * 2), by: me, move: move.name };
      emit(battle, { type: 'volatile', ...where(battle, target), name: nameOf(target), kind: 'bound', move: move.name });
    }
    if (move.traps && !target.volatiles.trappedBy) {
      target.volatiles.trappedBy = me;
      emit(battle, { type: 'volatile', ...where(battle, target), name: nameOf(target), kind: 'trapped' });
      if (move.id === 'jaw-lock' && !me.volatiles.trappedBy) me.volatiles.trappedBy = target;
    }
    if (move.id === 'salt-cure' && !target.volatiles.saltCure) {
      target.volatiles.saltCure = true;
      emit(battle, { type: 'volatile', ...where(battle, target), name: nameOf(target), kind: 'saltcure' });
    }
    afterHitOnTarget(battle, me, target, move);
  }
  if (move.id === 'stone-axe') setStealthRock(battle, 1 - sideIndexOf(battle, me));
  if (move.id === 'fell-stinger' && target.hp <= 0) boost(battle, me, { atk: 3 }, me);
}

const DIRE_CLAW_CHANCE = 0.5;
const DIRE_CLAW_STATUSES: MajorStatus[] = ['psn', 'par', 'slp'];
const THROAT_CHOP_TURNS = 2;
const PSYCHIC_NOISE_TURNS = 2;
const SYRUP_BOMB_TURNS = 3;

function afterHitOnTarget(battle: BattleState, me: BattleFighter, target: BattleFighter, move: BattleMove): void {
  const raisedNow = target.raisedOnTurn === battle.turn;
  const mark = (kind: string) => emit(battle, { type: 'volatile', ...where(battle, target), name: nameOf(target), kind });
  if (move.id === 'burning-jealousy' && raisedNow) setStatus(battle, target, 'brn', me);
  if (move.id === 'alluring-voice' && raisedNow) addVolatile(battle, target, 'confusion', me);
  if (move.id === 'dire-claw' && battle.random() < DIRE_CLAW_CHANCE) setStatus(battle, target, DIRE_CLAW_STATUSES[Math.floor(battle.random() * DIRE_CLAW_STATUSES.length)], me);
  if (move.id === 'sparkling-aria' && target.status?.kind === 'brn') cure(battle, target);
  if (move.id === 'throat-chop' && !target.volatiles.throatChop) {
    target.volatiles.throatChop = { turns: THROAT_CHOP_TURNS };
    mark('throatchop');
  }
  if (move.id === 'psychic-noise' && !target.volatiles.healBlock) {
    target.volatiles.healBlock = { turns: PSYCHIC_NOISE_TURNS };
    mark('healblock');
  }
  if (move.id === 'syrup-bomb' && !target.volatiles.syrupBomb) {
    target.volatiles.syrupBomb = { turns: SYRUP_BOMB_TURNS };
    mark('syrupbomb');
  }
  if (move.id === 'core-enforcer' && battle.moved.has(target) && !target.volatiles.gastroAcid && !abilityDef(battle, target)?.unsuppressable) {
    target.volatiles.gastroAcid = true;
    mark('gastroacid');
  }
}

function setStealthRock(battle: BattleState, sideIndex: number): void {
  const hazards = battle.sides[sideIndex].hazards;
  if (hazards.stealthrock) return;
  hazards.stealthrock = true;
  emit(battle, { type: 'sideStart', side: sideIndex, kind: 'stealthrock' });
}

function afterSelf(battle: BattleState, me: BattleFighter, move: BattleMove): void {
  if (move.losesType && me.hp > 0) setTypes(battle, me, me.types.filter((t) => t !== move.losesType));
  if ((move.id === 'steel-roller' || move.id === 'ice-spinner') && battle.field.terrain) clearTerrain(battle);
  if (move.id === 'plasma-fists' && battle.field.ionDeluge !== battle.turn) {
    battle.field.ionDeluge = battle.turn;
    emit(battle, { type: 'fieldStart', kind: 'iondeluge' });
  }
  if (move.id === 'glaive-rush') me.volatiles.glaiveRush = battle.turn;
  if (move.selfSwitch && hasBench(battle, me)) me.volatiles.switchNow = true;
}

function stealBoosts(battle: BattleState, me: BattleFighter, target: BattleFighter): void {
  const stolen: Boosts = Object.fromEntries((Object.entries(target.boosts) as [BoostKey, number][]).filter(([, v]) => v > 0));
  for (const [stat, stages] of Object.entries(stolen) as [BoostKey, number][]) {
    target.boosts[stat] = 0;
    emit(battle, { type: 'boost', ...where(battle, target), name: nameOf(target), stat, by: -stages, stage: 0 });
  }
  boost(battle, me, stolen, me);
}

function rollHits(battle: BattleState, me: BattleFighter, move: BattleMove): number {
  if (move.multihit) {
    const [lo, hi] = move.multihit;
    if (lo === hi) return lo;
    if (flag(battle, me, 'maxHits')) return hi;
    const roll = battle.random();
    return roll < 0.35 ? 2 : roll < 0.7 ? 3 : roll < 0.85 ? 4 : 5;
  }
  return flag(battle, me, 'parentalBond') ? 2 : 1;
}

export const HIDDEN_BY: Record<string, string> = { fly: 'air', bounce: 'air', 'sky-drop': 'air', dig: 'ground', dive: 'water', 'phantom-force': 'vanished', 'shadow-force': 'vanished' };
const REACHES_HIDDEN: Partial<Record<string, string[]>> = { air: ['gust', 'twister', 'thunder', 'sky-uppercut', 'hurricane', 'smack-down', 'thousand-arrows'], ground: ['earthquake', 'magnitude', 'fissure'], water: ['surf', 'whirlpool'] };

function hiddenFrom(target: BattleFighter, move: AnyMove): boolean {
  if (target.volatiles.charging == null) return false;
  const place = HIDDEN_BY[target.moves[target.volatiles.charging].id];
  return !!place && !REACHES_HIDDEN[place]?.includes(move.id);
}

export function hits(battle: BattleState, me: BattleFighter, target: BattleFighter, move: BattleMove): boolean {
  if (hiddenFrom(target, move)) return flag(battle, me, 'alwaysHits') || flag(battle, target, 'alwaysHits');
  if (move.ohko) return battle.random() * 100 < 30 + me.level - target.level;
  if (move.accuracy == null || flag(battle, me, 'alwaysHits') || flag(battle, target, 'alwaysHits')) return true;
  if (target.volatiles.telekinesis || me.volatiles.lockOn === target) return true;
  const weather = currentWeather(battle);
  if (move.id === 'blizzard' && (weather === 'hail' || weather === 'snow')) return true;
  if ((move.id === 'thunder' || move.id === 'hurricane') && isRain(weather)) return true;
  if ((move.id === 'thunder' || move.id === 'hurricane') && isSun(weather)) return battle.random() * 100 < 50;
  if (move.kind === 'status' && flag(battle, target, 'wonderSkin')) return battle.random() < 0.5;
  const accStage = flag(battle, target, 'unaware') ? 0 : me.boosts.acc;
  const evaStage = flag(battle, me, 'unaware') || flag(battle, me, 'ignoresEvasion') || target.volatiles.foresight || target.volatiles.miracleEye
    ? Math.min(0, target.boosts.eva)
    : target.boosts.eva;
  let acc = move.accuracy * accuracyMult(clamp(accStage - evaStage, -STAGE_LIMIT, STAGE_LIMIT));
  if (battle.field.rooms.gravity) acc *= 5 / 3;
  acc = chain(battle, me, 'onAccuracy', acc, move, target);
  acc = chain(battle, target, 'onEvasion', acc, move, me);
  return battle.random() * 100 < acc;
}

function rollCrit(battle: BattleState, me: BattleFighter, target: BattleFighter, move: BattleMove): boolean {
  if (flag(battle, target, 'critImmune') || battle.sides[sideIndexOf(battle, target)].conds.luckychant) return false;
  if (me.volatiles.laserFocus != null && me.volatiles.laserFocus >= battle.turn) return true;
  const stage = chain(battle, me, 'onCritStage', (move.crit || 0) + (me.volatiles.focusEnergy ? 2 : 0) + (me.volatiles.dragonCheer ?? 0), move, target);
  return battle.random() < [1 / 24, 1 / 8, 1 / 2, 1][clamp(stage, 0, 3)];
}

function ruin(battle: BattleState, fighter: BattleFighter, key: string): number {
  return otherActiveHas(battle, fighter, key) ? 0.75 : 1;
}

function powerMods(battle: BattleState, me: BattleFighter, target: BattleFighter, move: BattleMove): number {
  let multiplier = mul(battle, me, 'onBasePower', move, target) * mul(battle, target, 'onIncoming', move, me);
  if ((move.type === 'dark' && anyActiveHas(battle, 'dark-aura')) || (move.type === 'fairy' && anyActiveHas(battle, 'fairy-aura')))
    multiplier *= anyActiveHas(battle, 'aura-break') ? 0.75 : 4 / 3;
  const terrain = battle.field.terrain;
  if (grounded(battle, me)
    && ((terrain === 'electric' && move.type === 'electric')
      || (terrain === 'grassy' && move.type === 'grass')
      || (terrain === 'psychic' && move.type === 'psychic')))
    multiplier *= 1.3;
  if (grounded(battle, target) && terrain === 'misty' && move.type === 'dragon') multiplier *= 0.5;
  if (grounded(battle, target) && terrain === 'grassy' && move.weakenedByGrassyTerrain) multiplier *= 0.5;
  if (me.volatiles.charge && move.type === 'electric') multiplier *= 2;
  if (me.volatiles.helpingHand === battle.turn) multiplier *= 1.5;
  if (battle.field.rooms.mudsport && move.type === 'electric') multiplier /= 3;
  if (battle.field.rooms.watersport && move.type === 'fire') multiplier /= 3;
  return multiplier;
}

export function computeDamage(
  battle: BattleState,
  me: BattleFighter,
  target: BattleFighter,
  move: BattleMove,
  eff: number,
  hitPower: number,
  spread = false,
): { dmg: number; crit: boolean } {
  const crit = rollCrit(battle, me, target, move);
  const physical = move.category === 'physical';
  const atkKey = move.usesDefense ? 'def' : physical ? 'atk' : 'satk';
  const defKey = physical || move.hitsPhysicalDef ? 'def' : 'sdef';
  const attacker = move.usesTargetAttack ? target : me;
  const atkBoost = flag(battle, target, 'unaware') ? 0 : attacker.boosts[atkKey];
  const atkStage = crit ? Math.max(0, atkBoost) : atkBoost;
  const defBoost = flag(battle, me, 'unaware') || move.ignoresDefBoosts ? 0 : target.boosts[defKey];
  const defStage = crit ? Math.min(0, defBoost) : defBoost;
  const weather = currentWeather(battle);

  const attack = Math.max(1, pokeRound(Math.floor(attacker.stats[atkKey] * stageMult(atkStage))
    * mul(battle, me, 'onAttack', move, target)
    * ruin(battle, me, physical ? 'tablets-of-ruin' : 'vessel-of-ruin')));
  const defStat = battle.field.rooms.wonderroom ? (defKey === 'def' ? 'sdef' : 'def') : defKey;
  let defense = Math.max(1, pokeRound(Math.floor(target.stats[defStat] * stageMult(defStage))
    * mul(battle, target, 'onDefense', move, me)
    * ruin(battle, target, physical ? 'sword-of-ruin' : 'beads-of-ruin')));
  if ((weather === 'sand' && !physical && target.types.includes('rock')) || (weather === 'snow' && physical && target.types.includes('ice'))) defense = pokeRound(defense * 1.5);

  const power = Math.max(1, pokeRound(hitPower * powerMods(battle, me, target, move)));
  const mw = weatherFor(battle, me);
  const weatherMod = isSun(mw)
    ? move.type === 'fire' || move.id === 'hydro-steam' ? 1.5 : move.type === 'water' ? 0.5 : 1
    : isRain(mw) ? (move.type === 'water' ? 1.5 : move.type === 'fire' ? 0.5 : 1) : 1;
  let final = !crit && screened(battle, me, target, move) ? SCREEN_SHARE[battle.slots] : 1;
  if ((move.id === 'collision-course' || move.id === 'electro-drift') && eff > 1) final *= 5461 / 4096;
  if (target.volatiles.glaiveRush != null && battle.turn - target.volatiles.glaiveRush <= 1) final *= 2;
  final *= mul(battle, me, 'onAttackerFinal', move, target, { eff, crit }) * mul(battle, target, 'onDefenderFinal', move, me, { eff, crit });
  const dmg = finishDamage(baseDamage(me.level, power, attack, defense), {
    spread: spread ? 0.75 : 1,
    weather: weatherMod,
    crit,
    roll: damageRoll(battle.random()),
    stab: move.type && (me.types.includes(move.type) || (me.teraType && me.speciesTypes.includes(move.type))) ? abilityDef(battle, me)?.stab ?? 1.5 : 1,
    eff,
    burned: me.status?.kind === 'brn' && physical && !flag(battle, me, 'ignoresBurn') && move.id !== 'facade',
    final,
  });
  return { dmg, crit };
}

export const pokeRound = (value: number): number => (value % 1 > 0.5 ? Math.ceil(value) : Math.floor(value));

export const damageRoll = (random: number): number => 85 + Math.min(15, Math.floor(random * 16));

export function baseDamage(level: number, power: number, attack: number, defense: number): number {
  return Math.floor(Math.floor(Math.floor((2 * level) / 5 + 2) * power * attack / defense) / 50) + 2;
}

export interface DamageModifiers {
  spread: number;
  weather: number;
  crit: boolean;
  roll: number;
  stab: number;
  eff: number;
  burned: boolean;
  final: number;
}

export function finishDamage(base: number, mods: DamageModifiers): number {
  let dmg = pokeRound(pokeRound(base * mods.spread) * mods.weather);
  if (mods.crit) dmg = Math.floor(dmg * 1.5);
  dmg = Math.floor((dmg * mods.roll) / 100);
  dmg = pokeRound(dmg * mods.stab);
  dmg = Math.floor(dmg * mods.eff);
  if (mods.burned) dmg = Math.floor(dmg / 2);
  dmg = pokeRound(dmg * mods.final);
  return Math.max(1, dmg);
}

const sheerForced = (battle: BattleState, me: BattleFighter, move: BattleMove): boolean => !!move.secondary?.length && flag(battle, me, 'sheerForce');

function applySecondaries(battle: BattleState, me: BattleFighter, target: BattleFighter, move: BattleMove): void {
  if (!move.secondary?.length || sheerForced(battle, me, move)) return;
  const odds = flag(battle, me, 'doublesSecondaries') ? 2 : 1;
  for (const sec of move.secondary) {
    if (battle.random() * 100 >= sec.chance * odds) continue;
    if ('self' in sec) {
      boost(battle, me, sec.self, me);
      continue;
    }
    if (flag(battle, target, 'blocksSecondaries')) continue;
    if ('status' in sec) setStatus(battle, target, sec.status, me);
    else if ('flinch' in sec) addVolatile(battle, target, 'flinch', me);
    else if ('confuse' in sec) addVolatile(battle, target, 'confusion', me);
    else boost(battle, target, sec.boosts, me);
  }
}

function fixedDamage(me: BattleFighter, target: BattleFighter, move: AnyMove): number {
  if (move.ohko) return target.hp;
  if (move.fixedDamage === 'level') return me.level;
  return Number(move.fixedDamage);
}

interface Reached {
  typeEff: number;
  fixed: number | undefined;
}

interface Strike {
  target: BattleFighter;
  total: number;
  hpLost: number;
  landed: number;
  toSub: boolean;
}

export function attack(battle: BattleState, me: BattleFighter, targets: BattleFighter[], move: BattleMove, api: MoveRuleApi): number {
  if (!targets.length) {
    emit(battle, { type: 'notarget', ...where(battle, me) });
    return 0;
  }
  const weather = currentWeather(battle);
  if ((weather === 'heavyrain' && move.type === 'fire') || (weather === 'harshsun' && move.type === 'water')) {
    emit(battle, { type: 'fizzle', ...where(battle, me), weather });
    return 0;
  }
  try {
    const strikes: Strike[] = [];
    const answers: (() => void)[] = [];
    if (targets.length > 1 && splitsItsHits(move)) strikes.push(...dartStrikes(battle, me, targets, move, api));
    else {
      for (const target of targets) {
        const struck = strike(battle, me, target, move, api, targets.length > 1 ? answers : null);
        if (struck) strikes.push(struck);
      }
    }
    if (strikes.length) afterStrikes(battle, me, strikes, move, api, answers);
    return strikes.length;
  } finally {
    battle.moldBreaker = null;
  }
}

function dartStrikes(battle: BattleState, me: BattleFighter, targets: BattleFighter[], move: BattleMove, api: MoveRuleApi): Strike[] {
  let quiet = true;
  const inReach: { target: BattleFighter; reached: Reached }[] = [];
  for (const target of targets) {
    const reached = reach(battle, me, target, move, api, quiet);
    if (reached) inReach.push({ target, reached });
    else quiet = false;
  }
  const dart: BattleMove = inReach.length > 1 ? { ...move, multihit: [1, 1] } : move;
  return inReach.map(({ target, reached }) => land(battle, me, target, dart, api, null, reached));
}

function strike(battle: BattleState, me: BattleFighter, target: BattleFighter, move: BattleMove, api: MoveRuleApi, answers: (() => void)[] | null): Strike | null {
  const reached = reach(battle, me, target, move, api, false);
  return reached ? land(battle, me, target, move, api, answers, reached) : null;
}

function reach(battle: BattleState, me: BattleFighter, target: BattleFighter, move: BattleMove, api: MoveRuleApi, quiet: boolean): Reached | null {
  if (move.ohko && target.level > me.level) {
    emit(battle, { type: 'nothing', ...where(battle, me) });
    return null;
  }
  if (blockedByProtection(battle, me, target, move, quiet)) return null;
  const rules = MOVE_RULES[move.id];
  const typeEff = typeEffectiveness(battle, move, me, target);
  const crash = () => move.crashes && hurt(battle, me, me.stats.hp / 2, 'crash');
  if (flag(battle, me, 'moldBreaker') || move.ignoresAbility) (battle.moldBreaker ??= new Set()).add(target);
  if (run(battle, target, 'onTryHit', move, me)) {
    crash();
    return null;
  }
  if (typeEff === 0 && !move.ignoresImmunity) {
    if (!quiet) emit(battle, { type: 'immune', ...where(battle, target) });
    crash();
    return null;
  }
  if (battle.slots === 2 && targetRefusal(me, target, move)) {
    emit(battle, { type: 'immune', ...where(battle, target) });
    return null;
  }
  if (battle.field.terrain === 'psychic' && move.effectivePriority > 0 && grounded(battle, target)) {
    emit(battle, { type: 'immune', ...where(battle, target), terrain: 'psychic' });
    return null;
  }
  if (!hits(battle, me, target, move)) {
    if (!quiet) emit(battle, { type: 'miss', ...where(battle, me) });
    crash();
    return null;
  }
  const fixed = rules?.damage ? rules.damage(api, me, target, move) : undefined;
  if (fixed === null) {
    emit(battle, { type: 'nothing', ...where(battle, me) });
    return null;
  }
  return { typeEff, fixed };
}

function land(battle: BattleState, me: BattleFighter, target: BattleFighter, move: BattleMove, api: MoveRuleApi, answers: (() => void)[] | null, { typeEff, fixed }: Reached): Strike {
  const rules = MOVE_RULES[move.id];
  if (move.breaksProtect) liftProtection(battle, target);
  if (move.breaksScreens) clearScreens(battle, sideIndexOf(battle, target), 'broken');
  const power = rules?.power ? rules.power(api, me, target, move) : basePower(battle, me, target, move);
  const powered = { ...move, power };
  if (move.id === 'spectral-thief') stealBoosts(battle, me, target);
  const eff = chain(battle, target, 'onEffectiveness', typeEff || 1, move, me);
  const count = rules?.hits ? rules.hits(api, me) : rollHits(battle, me, move);
  let total = 0;
  let hpLost = 0;
  let landed = 0;
  let toSub = false;
  for (let i = 0; i < count && target.hp > 0 && (answers !== null || me.hp > 0); i++) {
    if (i > 0 && move.checksEachHit && !flag(battle, me, 'maxHits') && !hits(battle, me, target, move)) break;
    const hitPower = rules?.hitPower ? rules.hitPower(api, me, i) : i > 0 && !move.multihit ? power * 0.25 : power;
    const { dmg, crit } = fixed !== undefined
      ? { dmg: fixed, crit: false }
      : move.ohko || move.fixedDamage
        ? { dmg: fixedDamage(me, target, move), crit: false }
        : computeDamage(battle, me, target, powered, eff, hitPower, answers !== null);
    if (target.volatiles.substitute && !bypassesSub(battle, me, move)) {
      const absorbed = Math.min(target.volatiles.substitute, dmg);
      target.volatiles.substitute -= absorbed;
      total += absorbed;
      landed += 1;
      toSub = true;
      emit(battle, { type: 'subDamage', ...where(battle, target), name: nameOf(target), amount: absorbed, eff, crit });
      if (target.volatiles.substitute <= 0) {
        delete target.volatiles.substitute;
        emit(battle, { type: 'volatileEnd', ...where(battle, target), name: nameOf(target), kind: 'substitute' });
      }
      drain(battle, me, target, move, absorbed, Math.ceil);
      continue;
    }
    let dealt = Math.min(target.hp, chain(battle, target, 'onDamage', dmg, move, me));
    if (move.leavesOne && dealt >= target.hp) dealt = Math.max(0, target.hp - 1);
    const endured = target.volatiles.endure === battle.turn && dealt >= target.hp;
    if (endured) dealt = target.hp - 1;
    const before = target.hp;
    target.hp -= dealt;
    total += dealt;
    hpLost += dealt;
    landed += 1;
    emit(battle, { type: 'damage', ...where(battle, target), amount: dealt, hp: target.hp, max: target.stats.hp, eff, crit });
    if (endured) emit(battle, { type: 'endured', ...where(battle, target), name: nameOf(target) });
    drain(battle, me, target, move, dealt, Math.round);
    if (dealt > 0) {
      const prev = target.turnHit?.by === me ? target.turnHit.amount : 0;
      target.turnHit = { by: me, physical: move.category === 'physical', special: move.category === 'special', amount: prev + dealt };
      if (target.volatiles.locked?.kind === 'bide') target.volatiles.locked.damage += dealt;
    }
    target.timesHit = (target.timesHit ?? 0) + 1;
    if (target.volatiles.rage) boost(battle, target, { atk: 1 }, target);
    if (target.status?.kind === 'frz' && (move.type === 'fire' || move.flags.includes('defrost')) && target.hp > 0) cure(battle, target);
    if (target.volatiles.focusing === 'beak-blast' && move.flags.includes('contact')) setStatus(battle, me, 'brn', target);
    const answer = (): void => {
      run(battle, target, 'onDamagingHit', move, me, { crit, before, dmg: dealt });
    };
    if (answers) answers.push(answer);
    else answer();
  }
  return { target, total, hpLost, landed, toSub };
}

function afterStrikes(battle: BattleState, me: BattleFighter, strikes: Strike[], move: BattleMove, api: MoveRuleApi, answers: (() => void)[]): void {
  if (me.volatiles.charge && move.type === 'electric') delete me.volatiles.charge;
  const reached = strikes.filter((struck) => !struck.toSub);
  for (const { target } of reached) applySecondaries(battle, me, target, move);
  if (move.self && !move.multihit) boost(battle, me, move.self, me);
  for (const answer of answers) answer();
  const dealt = strikes.reduce((sum, struck) => sum + struck.total, 0);
  if (faintsItsUser(move)) {
    me.hp = 0;
    faint(battle, me);
  }
  for (const { target, hpLost } of strikes) if (target.hp <= 0) run(battle, target, 'onKnockedOut', me, move, hpLost);
  for (const { target } of strikes) faint(battle, target, me, move);
  for (const { target, landed } of strikes) if (landed > 1 && !splitsItsHits(move)) emit(battle, { type: 'hits', ...where(battle, target), count: landed });
  if (move.self && move.multihit) boost(battle, me, move.self, me);
  if (move.recoil && dealt > 0 && !flag(battle, me, 'noRecoil')) hurt(battle, me, Math.round(dealt * move.recoil), 'recoil');
  for (const { target, total } of reached) if (me.hp > 0) run(battle, me, 'onAfterMoveHit', move, target, total);
  if (me.hp > 0 && !sheerForced(battle, me, move)) run(battle, me, 'onAfterAttack', move, reached.reduce((sum, struck) => sum + struck.total, 0));
  for (const { target } of reached) afterHit(battle, me, target, move);
  afterSelf(battle, me, move);
  for (const { target } of reached) if (move.forceSwitch && target.hp > 0) dragOut(battle, target);
  if ((move.id === 'rapid-spin' || move.id === 'mortal-spin') && me.hp > 0) {
    clearHazards(battle, sideIndexOf(battle, me));
    delete me.volatiles.bound;
    delete me.volatiles.leechSeed;
  }
  for (const { target, total } of strikes) MOVE_RULES[move.id]?.hit?.(api, me, target, move, total);
}

function drain(battle: BattleState, me: BattleFighter, target: BattleFighter, move: BattleMove, dealt: number, rounded: (share: number) => number): void {
  if (!move.drain || dealt <= 0 || me.hp <= 0) return;
  const amount = Math.max(1, rounded(dealt * move.drain));
  if (flag(battle, target, 'oozes')) {
    showAbility(battle, target);
    hurt(battle, me, amount, 'ooze');
  } else heal(battle, me, amount);
}
