import { type BoostKey, type Boosts, effectiveness, formData, type MajorStatus, statsFor, type Weather } from '../../../catalog/domain/creatures.js';
import type { AbilityHook, BoostChanges, BoostOptions, ChainArgs, ChainHook, Hook, HookArgs } from '../rules/ability-effects.js';
import { isSun, poisoned, stageMult } from '../conditions.js';
import type { AnyMove, BattleFighter, BattleState } from '../battle-types.js';
import { across, activeFighters, clamp, emit, foesOf, nameOf, positionOf, sideIndexOf, where } from './state.js';
import { anyActiveHas, flag, showAbility } from './abilities.js';
import { publicMoves } from './fighter-view.js';

export const STAGE_LIMIT = 6;
const FIELD_TURNS = 5;
const PRIMAL = new Set<Weather | null>(['heavyrain', 'harshsun', 'winds']);
export const SCREEN_KINDS = ['reflect', 'lightscreen', 'auroraveil'];
const VEIL_WEATHER = new Set<Weather | null>(['hail', 'snow']);

export interface AbilityTriggers {
  run<H extends AbilityHook>(fighter: BattleFighter, hook: H, ...args: HookArgs<H>): ReturnType<Hook<H>> | undefined;
  chain<H extends ChainHook>(fighter: BattleFighter, hook: H, value: number, ...args: ChainArgs<H>): number;
}

const MAX_TOXIC_SPIKES = 2;
const DIRECT_DAMAGE = new Set(['confusion', 'cost', 'painsplit']);

export function boostWithTriggers(triggers: AbilityTriggers, battle: BattleState, fighter: BattleFighter, changes: Boosts, source: BattleFighter | null = null, opts: BoostOptions = {}): Boosts {
  if (fighter.hp <= 0) return {};
  const ch: BoostChanges = { ...changes } as BoostChanges;
  if (source && source !== fighter && battle.sides[sideIndexOf(battle, fighter)].conds.mist)
    for (const key of Object.keys(ch)) if (ch[key] < 0) delete ch[key];
  triggers.run(fighter, 'onTryBoost', ch, source, opts.effect);
  triggers.run(fighter, 'onChangeBoost', ch);
  const applied: Boosts = {};
  for (const [stat, by] of Object.entries(ch) as [BoostKey, number][]) {
    if (!by) continue;
    const cur = fighter.boosts[stat];
    const next = clamp(cur + by, -STAGE_LIMIT, by > 0 ? (opts.cap ?? STAGE_LIMIT) : STAGE_LIMIT);
    if (next !== cur) applied[stat] = next - cur;
  }
  const changed = Object.entries(applied) as [BoostKey, number][];
  if (changed.length && opts.ability) showAbility(battle, opts.ability);
  for (const [stat, by] of changed) {
    fighter.boosts[stat] += by;
    if (by > 0) fighter.raisedOnTurn = battle.turn;
    else fighter.loweredOnTurn = battle.turn;
    emit(battle, { type: 'boost', ...where(battle, fighter), stat, by, stage: fighter.boosts[stat] });
  }
  if (source && source !== fighter && ((Object.values(applied) as number[]).some((v) => v < 0) || opts.effect === 'intimidate'))
    triggers.run(fighter, 'onAfterEachBoost', applied, source, opts.effect);
  const ups: Boosts = Object.fromEntries((Object.entries(applied) as [BoostKey, number][]).filter(([, v]) => v > 0));
  if (Object.keys(ups).length) for (const foe of foesOf(battle, fighter)) triggers.run(foe, 'onFoeBoost', fighter, ups, opts.effect);
  return applied;
}

export function grounded(battle: BattleState, fighter: BattleFighter): boolean {
  if (fighter.volatiles.smackedDown || fighter.volatiles.ingrain || battle.field.rooms.gravity) return true;
  if (fighter.volatiles.magnetRise || fighter.volatiles.telekinesis) return false;
  return !defendingTypes(battle, fighter).includes('flying') && !flag(battle, fighter, 'levitates');
}

function defendingTypes(battle: BattleState, fighter: BattleFighter): string[] {
  if (fighter.volatiles.roost !== battle.turn || !fighter.types.includes('flying')) return fighter.types;
  const landed = fighter.types.filter((type) => type !== 'flying');
  return landed.length ? landed : ['normal'];
}

export function currentWeather(battle: BattleState): Weather | null {
  if (anyActiveHas(battle, 'cloud-nine') || anyActiveHas(battle, 'air-lock')) return null;
  return battle.field.weather;
}

export function weatherFor(battle: BattleState, fighter: BattleFighter): Weather | null {
  const weather = currentWeather(battle);
  return !weather && flag(battle, fighter, 'actsInSun') ? 'harshsun' : weather;
}

export function statusImmune(battle: BattleState, fighter: BattleFighter, status: MajorStatus, source: BattleFighter | null): boolean {
  if (status === 'brn' && fighter.types.includes('fire')) return true;
  if (status === 'par' && fighter.types.includes('electric')) return true;
  if (status === 'frz' && (fighter.types.includes('ice') || isSun(currentWeather(battle)))) return true;
  if (poisoned(status) && (fighter.types.includes('poison') || fighter.types.includes('steel')) && !(source && flag(battle, source, 'corrosion')))
    return true;
  if (grounded(battle, fighter) && battle.field.terrain === 'misty') return true;
  if (status === 'slp' && grounded(battle, fighter) && battle.field.terrain === 'electric') return true;
  return false;
}

export function setStatusWithTriggers(
  triggers: AbilityTriggers,
  battle: BattleState,
  fighter: BattleFighter,
  status: MajorStatus,
  source: BattleFighter | null = null,
  opts: { ability?: BattleFighter } = {},
): boolean {
  if (fighter.hp <= 0 || fighter.status) return false;
  if (statusImmune(battle, fighter, status, source)) return false;
  if (source && source !== fighter && battle.sides[sideIndexOf(battle, fighter)].conds.safeguard) return false;
  if (status === 'slp' && activeFighters(battle).some((o) => o.volatiles.uproar)) return false;
  if (triggers.run(fighter, 'onSetStatus', status, source) === false) return false;
  if (opts.ability) showAbility(battle, opts.ability);
  fighter.status = { kind: status, turns: status === 'slp' ? 1 + Math.floor(battle.random() * 3) : 0 };
  emit(battle, { type: 'status', ...where(battle, fighter), name: nameOf(fighter), status });
  triggers.run(fighter, 'onAfterSetStatus', status, source);
  if (source && source !== fighter) triggers.run(source, 'onInflictStatus', fighter, status);
  return true;
}

export function cure(battle: BattleState, fighter: BattleFighter, announce = true): void {
  if (!fighter.status) return;
  const status = fighter.status.kind;
  fighter.status = null;
  if (announce) emit(battle, { type: 'cure', ...where(battle, fighter), name: nameOf(fighter), status });
}

export function addVolatileWithTriggers(
  triggers: AbilityTriggers,
  battle: BattleState,
  fighter: BattleFighter,
  kind: string,
  source: BattleFighter | null = null,
  opts: { ability?: BattleFighter; move?: { key: string; name: string } } = {},
): boolean {
  if (fighter.hp <= 0) return false;
  if (kind === 'confusion' && (fighter.volatiles.confusion || (grounded(battle, fighter) && battle.field.terrain === 'misty'))) return false;
  if (kind === 'attract' && (fighter.volatiles.attract || !fighter.gender || !source?.gender || fighter.gender === source.gender)) return false;
  if (kind === 'disable' && (fighter.volatiles.disabled || !opts.move?.key)) return false;
  if (kind === 'perish' && fighter.volatiles.perish) return false;
  if (kind === 'leechseed' && (fighter.volatiles.leechSeed || fighter.types.includes('grass'))) return false;
  if (kind === 'tarshot' && fighter.volatiles.tarShot) return false;
  if (triggers.run(fighter, 'onSetStatus', kind, source) === false) return false;
  if (opts.ability) showAbility(battle, opts.ability);
  if (kind === 'flinch') fighter.volatiles.flinch = true;
  else if (kind === 'confusion') fighter.volatiles.confusion = 2 + Math.floor(battle.random() * 4);
  else if (kind === 'attract' && source) fighter.volatiles.attract = source;
  else if (kind === 'disable' && opts.move) fighter.volatiles.disabled = { key: opts.move.key, name: opts.move.name, turns: 4 };
  else if (kind === 'perish') fighter.volatiles.perish = 4;
  else if (kind === 'charge') fighter.volatiles.charge = true;
  else if (kind === 'leechseed') fighter.volatiles.leechSeed = (source && positionOf(battle, source)) ?? across(positionOf(battle, fighter) ?? { side: sideIndexOf(battle, fighter), slot: 0 });
  else if (kind === 'tarshot') fighter.volatiles.tarShot = true;
  if (kind !== 'flinch')
    emit(battle, { type: 'volatile', ...where(battle, fighter), name: nameOf(fighter), kind, ...(kind === 'disable' && opts.move ? { move: opts.move.name } : {}) });
  return true;
}

export function hurt(battle: BattleState, fighter: BattleFighter, amount: number, cause?: string | null): number {
  if (fighter.hp <= 0) return 0;
  if (!DIRECT_DAMAGE.has(cause ?? '') && flag(battle, fighter, 'noIndirectDamage')) return 0;
  const dealt = Math.min(fighter.hp, Math.max(1, Math.floor(amount)));
  fighter.hp -= dealt;
  emit(battle, { type: 'hurt', ...where(battle, fighter), amount: dealt, hp: fighter.hp, max: fighter.stats.hp, cause });
  return dealt;
}

export function heal(battle: BattleState, fighter: BattleFighter, amount: number, opts: { silent?: boolean } = {}): number {
  if (fighter.hp <= 0 || fighter.hp >= fighter.stats.hp || fighter.volatiles.healBlock) return 0;
  const healed = Math.min(fighter.stats.hp - fighter.hp, Math.max(1, Math.floor(amount)));
  fighter.hp += healed;
  emit(battle, {
    type: 'heal',
    ...where(battle, fighter),
    amount: healed,
    hp: fighter.hp,
    max: fighter.stats.hp,
    ...(opts.silent ? { quiet: true } : {}),
  });
  return healed;
}

export function setTypes(battle: BattleState, fighter: BattleFighter, types: readonly string[]): void {
  fighter.types = [...types];
  emit(battle, { type: 'types', ...where(battle, fighter), types: fighter.types });
}

export function setWeatherWithTriggers(triggers: AbilityTriggers, battle: BattleState, weather: Weather, source: BattleFighter | null): boolean {
  const cur = battle.field.weather;
  if (cur === weather) return false;
  if (PRIMAL.has(cur) && !PRIMAL.has(weather)) return false;
  if (source) showAbility(battle, source);
  battle.field.weather = weather;
  battle.field.weatherTurns = PRIMAL.has(weather) ? Infinity : FIELD_TURNS;
  battle.field.weatherSetter = PRIMAL.has(weather) ? source : null;
  emit(battle, { type: 'weather', weather });
  for (const fighter of activeFighters(battle)) triggers.run(fighter, 'onWeatherChange');
  return true;
}

export function clearWeatherWithTriggers(triggers: AbilityTriggers, battle: BattleState): void {
  const weather = battle.field.weather;
  if (!weather) return;
  battle.field.weather = null;
  battle.field.weatherTurns = 0;
  battle.field.weatherSetter = null;
  emit(battle, { type: 'weatherEnd', weather });
  for (const fighter of activeFighters(battle)) triggers.run(fighter, 'onWeatherChange');
}

export function setTerrainWithTriggers(triggers: AbilityTriggers, battle: BattleState, terrain: string, source: BattleFighter | null): boolean {
  if (battle.field.terrain === terrain) return false;
  if (source) showAbility(battle, source);
  battle.field.terrain = terrain;
  battle.field.terrainTurns = FIELD_TURNS;
  emit(battle, { type: 'terrain', terrain });
  for (const fighter of activeFighters(battle)) triggers.run(fighter, 'onTerrainChange');
  return true;
}

export function clearTerrainWithTriggers(triggers: AbilityTriggers, battle: BattleState): void {
  const terrain = battle.field.terrain;
  if (!terrain) return;
  battle.field.terrain = null;
  battle.field.terrainTurns = 0;
  emit(battle, { type: 'terrainEnd', terrain });
  for (const fighter of activeFighters(battle)) triggers.run(fighter, 'onTerrainChange');
}

export function setScreen(battle: BattleState, sideIndex: number, kind: string): boolean {
  const side = battle.sides[sideIndex];
  if (side.screens[kind]) return false;
  if (kind === 'auroraveil' && !VEIL_WEATHER.has(currentWeather(battle))) return false;
  side.screens[kind] = FIELD_TURNS;
  emit(battle, { type: 'screen', side: sideIndex, screen: kind, turns: FIELD_TURNS });
  return true;
}

export function clearScreens(battle: BattleState, sideIndex: number, cause: string): boolean {
  const side = battle.sides[sideIndex];
  const kinds = SCREEN_KINDS.filter((k) => side.screens[k]);
  for (const kind of kinds) {
    delete side.screens[kind];
    emit(battle, { type: 'screenEnd', side: sideIndex, screen: kind, cause });
  }
  return kinds.length > 0;
}

export function clearHazards(battle: BattleState, sideIndex: number): boolean {
  const side = battle.sides[sideIndex];
  let did = clearToxicSpikes(battle, sideIndex);
  const { hazards } = side;
  for (const kind of ['spikes', 'stealthrock', 'stickyweb'] as const) {
    if (!hazards[kind]) continue;
    if (kind === 'spikes') hazards.spikes = 0;
    else hazards[kind] = false;
    emit(battle, { type: 'sideEnd', side: sideIndex, kind });
    did = true;
  }
  return did;
}

export function clearToxicSpikes(battle: BattleState, sideIndex: number): boolean {
  if (!battle.sides[sideIndex].toxicSpikes) return false;
  battle.sides[sideIndex].toxicSpikes = 0;
  emit(battle, { type: 'hazardEnd', side: sideIndex });
  return true;
}

export function addToxicSpikes(battle: BattleState, sideIndex: number): boolean {
  const side = battle.sides[sideIndex];
  if (side.toxicSpikes >= MAX_TOXIC_SPIKES) return false;
  side.toxicSpikes += 1;
  emit(battle, { type: 'hazard', side: sideIndex, layers: side.toxicSpikes });
  return true;
}

export function transform(battle: BattleState, fighter: BattleFighter, into: BattleFighter): void {
  fighter.volatiles.transformed = {
    types: fighter.types,
    stats: fighter.stats,
    moves: fighter.moves,
    sprite: fighter.sprite,
    floats: fighter.floats,
    pp: fighter.pp,
  };
  fighter.types = [...into.types];
  fighter.stats = { ...into.stats, hp: fighter.stats.hp };
  fighter.moves = into.moves.map((m) => ({ ...m, flags: [...m.flags] }));
  fighter.pp = Object.fromEntries(fighter.moves.map((m) => [m.key, 5]));
  fighter.sprite = into.sprite;
  fighter.floats = into.floats;
  fighter.boosts = { ...into.boosts };
  fighter.ability = into.ability;
  emit(battle, {
    type: 'transform',
    ...where(battle, fighter),
    into: nameOf(into),
    sprite: fighter.sprite,
    floats: fighter.floats,
    types: fighter.types,
    stats: fighter.stats,
    moves: publicMoves(fighter),
    boosts: fighter.boosts,
  });
}

export function changeForm(battle: BattleState, fighter: BattleFighter, form: string | null, { permanent = false }: { permanent?: boolean } = {}): void {
  const data = form ? formData(form) : null;
  if (form && !data) return;
  const stats = data ? statsFor(data.base, fighter.ivs, fighter.level, fighter.nature, fighter.evs) : { ...fighter.speciesStats };
  const gained = stats.hp - fighter.stats.hp;
  fighter.stats = stats;
  if (data) {
    const [hp, atk, def, satk, sdef, spd] = data.base;
    fighter.speciesBase = { hp, atk, def, satk, sdef, spd };
  }
  fighter.hp = fighter.hp > 0 ? clamp(fighter.hp + gained, 1, stats.hp) : 0;
  fighter.types = data ? [...data.types] : [...fighter.speciesTypes];
  fighter.sprite = data ? data.sprite : String(fighter.speciesId);
  fighter.form = form;
  if (permanent) {
    fighter.baseStats = { ...stats };
    fighter.baseTypes = [...fighter.types];
    fighter.baseSprite = fighter.sprite;
    fighter.permanentForm = form;
  }
  emit(battle, {
    type: 'form',
    ...where(battle, fighter),
    form,
    stats,
    types: fighter.types,
    sprite: fighter.sprite,
    hp: fighter.hp,
    max: stats.hp,
  });
}

export function breakIllusion(fighter: BattleFighter): boolean {
  if (!fighter.volatiles.illusion) return false;
  delete fighter.volatiles.illusion;
  fighter.seenAs = null;
  return true;
}

export function speedOfWithTriggers(triggers: AbilityTriggers, battle: BattleState, fighter: BattleFighter): number {
  let spd = fighter.stats.spd * stageMult(fighter.boosts.spd);
  if (battle.sides[sideIndexOf(battle, fighter)]?.conds.tailwind) spd *= 2;
  spd = triggers.chain(fighter, 'onSpeed', spd);
  if (fighter.status?.kind === 'par' && !flag(battle, fighter, 'ignoresParalysisSpeed')) spd *= 0.5;
  return spd;
}

export function typeEffectiveness(battle: BattleState, move: AnyMove, attacker: BattleFighter, target: BattleFighter): number {
  if (!move.type) return 1;
  if (move.type === 'ground' && !move.hitsAirborne && (target.volatiles.magnetRise || target.volatiles.telekinesis) && !grounded(battle, target)) return 0;
  let eff = 1;
  for (const type of defendingTypes(battle, target)) {
    let multiplier = effectiveness(move.type, [type]);
    if (move.extraType) multiplier *= effectiveness(move.extraType, [type]);
    if (move.id === 'freeze-dry' && type === 'water') multiplier = 2;
    if (multiplier === 0
      && type === 'flying'
      && move.type === 'ground'
      && (move.hitsAirborne || target.volatiles.smackedDown || target.volatiles.ingrain || battle.field.rooms.gravity))
      multiplier = 1;
    if (multiplier === 0 && type === 'ghost' && (move.type === 'normal' || move.type === 'fighting') && target.volatiles.foresight) multiplier = 1;
    if (multiplier === 0 && type === 'dark' && move.type === 'psychic' && target.volatiles.miracleEye) multiplier = 1;
    if (multiplier === 0 && type === 'ghost' && (move.type === 'normal' || move.type === 'fighting') && flag(battle, attacker, 'hitsGhost'))
      multiplier = 1;
    if (multiplier > 1 && type === 'flying' && currentWeather(battle) === 'winds') multiplier = 1;
    eff *= multiplier;
  }
  return move.type === 'fire' && target.volatiles.tarShot ? eff * 2 : eff;
}

export const movePriority = (battle: BattleState, fighter: BattleFighter, move: AnyMove): number =>
  move.priority + (move.id === 'grassy-glide' && battle.field.terrain === 'grassy' && grounded(battle, fighter) ? 1 : 0);

export const asleep = (battle: BattleState, fighter: BattleFighter): boolean => fighter.status?.kind === 'slp' || flag(battle, fighter, 'comatose');
