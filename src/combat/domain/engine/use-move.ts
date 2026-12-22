import type { Weather } from '../../../catalog/domain/creatures.js';
import { aimedTarget, formMoveType, hiddenPowerType, moveAt, type MoveData, STRUGGLE, STRUGGLE_MOVE } from '../moves.js';
import { MOVE_RULES, type MoveOutcome, type MoveRuleApi } from '../rules/move-rules.js';
import { isRain, isSun, stageMult } from '../conditions.js';
import type { AnyMove, BattleFighter, BattleMove, BattleState, MoveAction, MoveEvent, OrderReason, Position, StatusMoveEffect } from '../battle-types.js';
import { attack, baseDamage, blockedByProtection, bypassesSub, damageRoll, HIDDEN_BY, hits, targetRefusal } from './damage.js';
import { faint } from './switching.js';
import { asleep, clearHazards, clearScreens, cure, currentWeather, grounded, heal, hurt, setScreen, statusImmune, typeEffectiveness } from './effects.js';
import { activeFighters, emit, foesOf, nameOf, onField, positionOf, sideIndexOf, where } from './state.js';
import { addVolatile, boost, run, setStatus, setTerrain, setWeather, speedOf } from './ability-engine.js';
import { abilityKey, anyActiveHas, flag, showAbility } from './abilities.js';
import { makeMoveApi } from './move-rule-api.js';
import { shownTarget } from './fighter-view.js';
import { type Aimed, coversWholeField, hitsFighters, resolveTargets, ruleTarget, sharedWithAllies } from './targeting.js';

const CONFUSION_POWER = 40;

const moveApis = new WeakMap<BattleState, MoveRuleApi>();

const CHARGE_BOOSTS = new Set(['meteor-beam', 'electro-shot']);
const HEALS_WITH_WEATHER: Record<string, Weather> = { synthesis: 'sun', 'morning-sun': 'sun', moonlight: 'sun', 'shore-up': 'sand' };

export function moveBlocked(battle: BattleState, fighter: BattleFighter, move: AnyMove): string | null {
  if (fighter.volatiles.disabled?.key === move.key) return 'disable';
  if (fighter.volatiles.taunt && move.kind === 'status') return 'taunt';
  if (fighter.volatiles.healBlock && (move.flags.includes('heal') || move.heal)) return 'healBlock';
  if (battle.field.rooms.gravity && move.flags.includes('gravity')) return 'gravity';
  if (foesOf(battle, fighter).some((foe) => foe.volatiles.imprison && foe.moves.some((x) => x.key === move.key))) return 'imprison';
  if (fighter.volatiles.throatChop && move.flags.includes('sound')) return 'throatChop';
  return null;
}

export function encoreMove(fighter: BattleFighter): number | undefined {
  const { encore } = fighter.volatiles;
  return encore && fighter.moves.findIndex((move) => move.key === encore.key);
}

export function lastResortReady(fighter: BattleFighter): boolean {
  const others = fighter.moves.filter((move) => move.key !== 'last-resort');
  return others.length > 0 && others.every((move) => fighter.volatiles.usedMoves?.has(move.key));
}

function canAct(battle: BattleState, me: BattleFighter, move: BattleMove): boolean {
  const cant = (reason: string) => {
    emit(battle, { type: 'cant', ...where(battle, me), name: nameOf(me), reason });
    return false;
  };
  if (me.status?.kind === 'slp') {
    me.status.turns -= flag(battle, me, 'wakesFaster') ? 2 : 1;
    if (me.status.turns > 0) {
      if (!move.usableAsleep && !move.sleepUsable) return cant('slp');
    } else cure(battle, me);
  }
  if (me.status?.kind === 'frz') {
    if (!move.thaws && battle.random() >= 0.2) return cant('frz');
    cure(battle, me);
  }
  if (me.volatiles.flinch) {
    delete me.volatiles.flinch;
    cant('flinch');
    run(battle, me, 'onFlinch');
    return false;
  }
  if (run(battle, me, 'onBeforeMove', move) === false) return cant('truant');
  const blocked = moveBlocked(battle, me, move);
  if (blocked) {
    emit(battle, { type: 'cant', ...where(battle, me), name: nameOf(me), reason: blocked, move: move.name });
    return false;
  }
  if (me.volatiles.confusion) {
    me.volatiles.confusion -= 1;
    if (!me.volatiles.confusion) emit(battle, { type: 'volatileEnd', ...where(battle, me), name: nameOf(me), kind: 'confusion' });
    else {
      emit(battle, { type: 'confused', ...where(battle, me), name: nameOf(me) });
      if (battle.random() < 1 / 3) {
        const attack = Math.max(1, Math.floor(me.stats.atk * stageMult(me.boosts.atk)));
        const defense = Math.max(1, Math.floor(me.stats.def * stageMult(me.boosts.def)));
        const roll = damageRoll(battle.random());
        hurt(battle, me, Math.floor((baseDamage(me.level, CONFUSION_POWER, attack, defense) * roll) / 100), 'confusion');
        return false;
      }
    }
  }
  if (me.volatiles.attract) {
    if (!onField(battle, me.volatiles.attract)) delete me.volatiles.attract;
    else {
      emit(battle, { type: 'infatuated', ...where(battle, me), name: nameOf(me), by: nameOf(me.volatiles.attract) });
      if (battle.random() < 0.5) return cant('attract');
    }
  }
  if (me.status?.kind === 'par' && battle.random() < 0.25) return cant('par');
  const refused = run(battle, me, 'onTryMove', move);
  if (refused) {
    emit(battle, { type: 'cant', ...where(battle, me), name: nameOf(me), reason: refused, move: move.name });
    return false;
  }
  return true;
}

function statusEffectOf(move: AnyMove): StatusMoveEffect {
  if (move.heal || HEALS_WITH_WEATHER[move.id] || move.id === 'rest') return { effect: 'heal' };
  if (move.weather || move.terrain) return { effect: 'weather' };
  if (move.screen) return { effect: 'boost', stat: move.screen === 'lightscreen' ? 'sdef' : 'def' };
  const raised = move.target === 'self' && move.boosts ? Object.entries(move.boosts).find(([, v]) => v > 0) : undefined;
  return raised ? { effect: 'boost', stat: raised[0] } : { effect: 'debuff' };
}

const ALWAYS_PRESSURED = new Set(['imprison', 'snatch', 'spikes', 'stealth-rock', 'toxic-spikes', 'tera-blast']);

function pressuredBy(battle: BattleState, me: BattleFighter, move: AnyMove, targets: BattleFighter[]): BattleFighter[] {
  if (battle.slots === 1 || ALWAYS_PRESSURED.has(move.id) || coversWholeField(move)) return foesOf(battle, me);
  return targets.filter((target) => sideIndexOf(battle, target) !== sideIndexOf(battle, me));
}

function spendPP(battle: BattleState, me: BattleFighter, move: AnyMove, targets: BattleFighter[]): void {
  if (move.key === STRUGGLE.key) return;
  const pressing = pressuredBy(battle, me, move, targets).filter((foe) => abilityKey(battle, foe) === 'pressure').length;
  me.pp[move.key] = Math.max(0, (me.pp[move.key] ?? 0) - 1 - pressing);
}

const WEATHER_BALL: Partial<Record<Weather, string>> = { sun: 'fire', harshsun: 'fire', rain: 'water', heavyrain: 'water', sand: 'rock', hail: 'ice', snow: 'ice' };
const TERRAIN_PULSE: Record<string, string> = { electric: 'electric', grassy: 'grass', misty: 'fairy', psychic: 'psychic' };

export function failReason(battle: BattleState, me: BattleFighter, foe: BattleFighter | null, move: AnyMove, firstAction: boolean): string | null {
  if (move.firstTurnOnly && !firstAction) return 'notFirstTurn';
  if (move.id === 'sucker-punch' || move.id === 'thunderclap') {
    const theirs = foe && battle.chosen.get(foe);
    if (!foe || battle.moved.has(foe) || !theirs || theirs.kind === 'status') return 'suckerPunch';
  }
  if (move.id === 'upper-hand') {
    const theirs = foe && battle.chosen.get(foe);
    if (!foe || battle.moved.has(foe) || !theirs || theirs.kind === 'status' || theirs.priority <= 0) return 'upperHand';
  }
  if (move.id === 'poltergeist' && !foe?.item) return 'noItem';
  if (move.id === 'focus-punch' && me.turnHit) return 'lostFocus';
  if (move.id === 'shell-trap' && !me.turnHit?.physical) return 'shellTrap';
  if (move.id === 'last-resort' && !lastResortReady(me)) return 'lastResort';
  if (move.id === 'dream-eater' && (!foe || !asleep(battle, foe))) return 'notAsleep';
  if (move.id === 'snore' && !asleep(battle, me)) return 'notAsleepSelf';
  if (move.id === 'steel-roller' && !battle.field.terrain) return 'noTerrain';
  if (move.losesType && !me.types.includes(move.losesType)) return 'noType';
  const refused = battle.slots === 1 && foe ? targetRefusal(me, foe, move) : null;
  if (refused) return refused;
  if (move.selfCost && me.hp <= Math.floor(me.stats.hp * move.selfCost)) return 'lowHp';
  return null;
}

function adaptMove(battle: BattleState, me: BattleFighter, move: BattleMove): void {
  const weather = currentWeather(battle);
  const ballType = weather && WEATHER_BALL[weather];
  if (move.id === 'weather-ball' && ballType) {
    move.type = ballType;
    move.power = 100;
  }
  if (move.id === 'terrain-pulse' && battle.field.terrain && grounded(battle, me)) {
    move.type = TERRAIN_PULSE[battle.field.terrain];
    move.power = 100;
  }
  if (move.id === 'revelation-dance') move.type = me.types[0];
  move.type = formMoveType(move.id, me.speciesId) ?? move.type;
  if (move.id === 'hidden-power') move.type = hiddenPowerType(me.nature);
  if (move.id === 'photon-geyser' && me.stats.atk * stageMult(me.boosts.atk) > me.stats.satk * stageMult(me.boosts.satk)) move.category = 'physical';
  run(battle, me, 'onModifyMove', move);
  if (me.volatiles.electrify === battle.turn && move.key !== STRUGGLE.key) move.type = 'electric';
  if (battle.field.ionDeluge === battle.turn && move.type === 'normal') move.type = 'electric';
}

function moveApi(battle: BattleState): MoveRuleApi {
  let api = moveApis.get(battle);
  if (api) return api;
  api = makeMoveApi(battle, (fighter, called, opts) => runCalled(battle, fighter, called, null, opts));
  moveApis.set(battle, api);
  return api;
}

function perform(
  battle: BattleState,
  me: BattleFighter,
  base: MoveData,
  move: BattleMove,
  { targets }: Aimed,
  moveIdx: number | null,
  firstAction: boolean,
  opts: { called?: boolean } = {},
): void {
  const target = ruleTarget(battle, me, targets);
  const rules = MOVE_RULES[base.id];
  const failed = failReason(battle, me, target, move, firstAction) ?? rules?.fail?.(moveApi(battle), me, target, move) ?? null;
  if (failed) {
    emit(battle, { type: 'nothing', ...where(battle, me), reason: failed });
    me.volatiles.lastFailed = true;
    delete me.volatiles.rampage;
    delete me.volatiles.furyCutter;
    delete me.volatiles.locked;
    return;
  }
  if (rules?.call) {
    const called = rules.call(moveApi(battle), me, target, move);
    if (!called.move) {
      emit(battle, { type: 'nothing', ...where(battle, me), ...(called.fail ? { reason: called.fail } : {}) });
      me.volatiles.lastFailed = true;
      return;
    }
    runCalled(battle, me, called.move, move.lock.move, { powerMult: called.powerMult, aim: target && positionOf(battle, target) });
    return;
  }
  if (rules?.before?.(moveApi(battle), me, target, move) === 'skip') return;
  if (base.id === 'echoed-voice') {
    const echo = battle.memory.echo;
    battle.memory.echo = echo.turn === battle.turn ? echo : { turn: battle.turn, count: echo.turn === battle.turn - 1 ? Math.min(5, echo.count + 1) : 1 };
  }
  if (!opts.called) (me.volatiles.usedMoves ??= new Set()).add(base.key);
  if (!move.flags.includes('failcopycat')) battle.memory.last = base.key;
  if (move.curls) me.volatiles.defenseCurl = true;
  let targetsHit = 0;
  if (move.kind === 'status') statusOnEach(battle, me, targets, move);
  else if (move.aimable && target && sideIndexOf(battle, target) === sideIndexOf(battle, me)) {
    if (!heal(battle, target, target.stats.hp / 2)) emit(battle, { type: 'nothing', ...where(battle, me) });
  } else {
    targetsHit = attack(battle, me, targets, move, moveApi(battle));
    if (targetsHit && move.flags.includes('recharge') && moveIdx != null) me.volatiles.mustRecharge = moveIdx;
    if (move.recoilMaxHp) hurt(battle, me, Math.round(me.stats.hp * move.recoilMaxHp), 'recoil');
    me.volatiles.lastFailed = !targetsHit;
    if (move.selfDestruct) selfDestruct(battle, me);
  }
  rules?.after?.(moveApi(battle), me, target, move, targetsHit);
  if (base.id === 'fury-cutter' && targetsHit) me.volatiles.furyCutter = Math.min(2, (me.volatiles.furyCutter ?? 0) + 1);
  else delete me.volatiles.furyCutter;
  if (base.rampage && me.hp > 0 && moveIdx != null) {
    const rampage = me.volatiles.rampage;
    if (!rampage && targetsHit) me.volatiles.rampage = { move: moveIdx, left: 1 + Math.floor(battle.random() * 2) };
    if (rampage && (--rampage.left <= 0 || !targetsHit)) {
      delete me.volatiles.rampage;
      if (rampage.left <= 0) addVolatile(battle, me, 'confusion', me);
    }
  }
}

function selfDestruct(battle: BattleState, me: BattleFighter): void {
  me.hp = 0;
  faint(battle, me);
}

function announceMove(battle: BattleState, me: BattleFighter, base: MoveData, move: BattleMove, aimed: Aimed, extra: Pick<MoveEvent, 'called' | 'why'>): void {
  emit(battle, {
    type: 'move',
    ...where(battle, me),
    name: nameOf(me),
    move: move.name,
    moveType: move.type,
    key: base.key,
    category: move.category,
    target: shownTarget(me, base.key, move.target),
    flags: move.flags,
    ...(move.kind === 'status'
      ? { kind: 'status', ...statusEffectOf(move) }
      : { kind: 'attack', ...(move.multihit ? { multihit: true } : {}), ...(move.drain ? { drain: true } : {}) }),
    ...extra,
    ...(battle.slots === 2 ? { targets: aimed.targets.flatMap((target) => positionOf(battle, target) ?? []) } : {}),
  });
  if (aimed.drawnBy) emit(battle, { type: 'redirected', ...where(battle, aimed.drawnBy), name: nameOf(aimed.drawnBy) });
}

function runCalled(battle: BattleState, me: BattleFighter, base: MoveData, callerSlot: number | null, opts: { powerMult?: number; aim?: Position | null } = {}): void {
  battle.moldBreaker = null;
  const lock = { move: callerSlot, called: base };
  const move = { ...base, flags: [...base.flags], effectivePriority: base.priority, slot: null, lock, target: aimedTarget(base, null) };
  if (opts.powerMult && move.power) move.power = Math.floor(move.power * opts.powerMult);
  adaptMove(battle, me, move);
  const aimed = resolveTargets(battle, me, move, opts.aim ?? null);
  announceMove(battle, me, base, move, aimed, { called: true });
  perform(battle, me, base, move, aimed, null, false, { called: true });
}

export function useMove(battle: BattleState, me: BattleFighter, chosen: MoveAction, priority: number, why: OrderReason | null = null): void {
  if (me.hp <= 0) return;
  battle.moved.add(me);
  if (me.volatiles.mustRecharge != null) {
    delete me.volatiles.mustRecharge;
    emit(battle, { type: 'cant', ...where(battle, me), name: nameOf(me), reason: 'recharge' });
    return;
  }
  const encored = encoreMove(me);
  const swapped = encored != null && encored !== chosen.move && chosen.move !== STRUGGLE_MOVE;
  const moveIdx = swapped ? encored : chosen.move;
  const { target, aim }: Pick<MoveAction, 'target' | 'aim'> = swapped ? {} : chosen;
  const base = moveAt(me, moveIdx);
  const move = {
    ...base,
    flags: [...base.flags],
    effectivePriority: priority,
    priorityRaised: priority > moveAt(me, chosen.move).priority,
    slot: moveIdx,
    lock: { move: moveIdx },
    target: aimedTarget(base, target),
  };
  const charged = me.volatiles.charging === moveIdx;
  const continuing = me.volatiles.rampage?.move === moveIdx || me.volatiles.locked?.move === moveIdx;
  const firstAction = !me.volatiles.acted;
  me.volatiles.acted = true;
  delete me.volatiles.focusing;
  delete me.volatiles.destinyBond;
  if (!move.stalling) delete me.volatiles.stall;
  if (base.id !== 'rage') delete me.volatiles.rage;
  if (!canAct(battle, me, move)) {
    delete me.volatiles.charging;
    delete me.volatiles.chargeAim;
    interruptLocks(battle, me);
    delete me.volatiles.furyCutter;
    return;
  }
  run(battle, me, 'onBeforeMoveForm', move);
  adaptMove(battle, me, move);
  run(battle, me, 'onPrepareMove', move);
  me.revealedMoves.add(base.key);
  me.volatiles.prevMove = me.volatiles.lastMove;
  me.volatiles.lastMove = base.key;
  const weather = currentWeather(battle);
  const skipsCharge = (isSun(weather) && (base.id === 'solar-beam' || base.id === 'solar-blade')) || (isRain(weather) && base.id === 'electro-shot');
  const startsCharge = move.flags.includes('charge') && !charged && !skipsCharge;
  if (startsCharge) {
    spendPP(battle, me, move, resolveTargets(battle, me, move, aim ?? null).targets);
    me.volatiles.charging = moveIdx;
    me.volatiles.chargeAim = aim;
    emit(battle, { type: 'charging', ...where(battle, me), name: nameOf(me), move: move.name, key: base.key, hidden: !!HIDDEN_BY[base.id] });
    if (CHARGE_BOOSTS.has(base.id)) boost(battle, me, { satk: 1 }, me);
    return;
  }
  if (skipsCharge && !charged && CHARGE_BOOSTS.has(base.id)) boost(battle, me, { satk: 1 }, me);
  const aimed = resolveTargets(battle, me, move, (charged ? me.volatiles.chargeAim : aim) ?? null);
  announceMove(battle, me, base, move, aimed, why ? { why } : {});

  delete me.volatiles.charging;
  delete me.volatiles.chargeAim;
  if (!charged && !continuing) spendPP(battle, me, move, aimed.targets);

  if (((move.selfDestruct && move.kind !== 'status') || base.id === 'mind-blown') && !flag(battle, me, 'moldBreaker') && anyActiveHas(battle, 'damp')) {
    emit(battle, { type: 'nothing', ...where(battle, me) });
    return;
  }
  perform(battle, me, base, move, aimed, moveIdx, firstAction);

  run(battle, me, 'onAfterMove', move);
  if (move.flags.includes('dance')) {
    const dancers = activeFighters(battle).filter((other) => other !== me).sort((a, b) => speedOf(battle, b) - speedOf(battle, a));
    for (const dancer of dancers) run(battle, dancer, 'onDance', me, move);
  }
}

function allyRefuses(battle: BattleState, me: BattleFighter, ally: BattleFighter, move: BattleMove): boolean {
  if (run(battle, ally, 'onTryHit', move, me)) return true;
  if (!flag(battle, ally, 'blocksStatusMoves')) return false;
  showAbility(battle, ally);
  emit(battle, { type: 'immune', ...where(battle, ally) });
  return true;
}

function selfStatus(battle: BattleState, me: BattleFighter, move: BattleMove, recipients?: BattleFighter[]): void {
  const snatcher = move.flags.includes('snatch') ? activeFighters(battle).find((other) => other.volatiles.snatch === battle.turn) : undefined;
  if (snatcher) {
    delete snatcher.volatiles.snatch;
    emit(battle, { type: 'snatched', ...where(battle, snatcher), name: nameOf(snatcher), move: move.name });
    return selfStatus(battle, snatcher, move);
  }
  if (recipients?.length) {
    for (const recipient of recipients) {
      battle.moldBreaker = moldBroken(battle, me, move, recipient);
      if (recipient === me || !allyRefuses(battle, me, recipient, move)) selfStatus(battle, recipient, move);
      battle.moldBreaker = null;
    }
    return;
  }
  const use = MOVE_RULES[move.id]?.use;
  if (use) return failLoudly(battle, me, () => use(moveApi(battle), me, move));
  const useOn = MOVE_RULES[move.id]?.useOn;
  if (useOn) return failLoudly(battle, me, () => useOn(moveApi(battle), me, me, move));
  let did = false;
  if (move.selfCost) {
    if (!Object.keys(boost(battle, me, move.boosts ?? {}, me)).length) {
      emit(battle, { type: 'nothing', ...where(battle, me) });
      return;
    }
    hurt(battle, me, me.stats.hp * move.selfCost, 'cost');
    return;
  }
  if (move.id === 'no-retreat') {
    if (me.volatiles.noRetreat) {
      emit(battle, { type: 'nothing', ...where(battle, me) });
      return;
    }
    me.volatiles.noRetreat = true;
  }
  if (move.id === 'charge' && !me.volatiles.charge) {
    me.volatiles.charge = true;
    emit(battle, { type: 'volatile', ...where(battle, me), name: nameOf(me), kind: 'charge' });
    did = true;
  }
  if (move.id === 'growth' && isSun(currentWeather(battle))) move = { ...move, boosts: { atk: 2, satk: 2 } };
  if (move.weather) did = setWeather(battle, move.weather, null) || did;
  if (move.terrain) did = setTerrain(battle, move.terrain, null) || did;
  if (move.screen) did = setScreen(battle, sideIndexOf(battle, me), move.screen) || did;
  did = Object.keys(boost(battle, me, move.boosts ?? {}, me)).length > 0 || did;
  if (move.heal) did = heal(battle, me, me.stats.hp * move.heal) > 0 || did;
  const weatherHeal = HEALS_WITH_WEATHER[move.id];
  if (weatherHeal) {
    const weather = currentWeather(battle);
    const share = weather === weatherHeal || (weatherHeal === 'sun' && isSun(weather)) ? 2 / 3 : weather && weather !== 'winds' ? 1 / 4 : 1 / 2;
    did = heal(battle, me, me.stats.hp * share) > 0 || did;
  }
  if (move.id === 'rest'
    && me.hp < me.stats.hp
    && me.status?.kind !== 'slp'
    && run(battle, me, 'onSetStatus', 'slp', me) !== false
    && !statusImmune(battle, me, 'slp', me)) {
    me.status = { kind: 'slp', turns: 3 };
    emit(battle, { type: 'status', ...where(battle, me), name: nameOf(me), status: 'slp' });
    heal(battle, me, me.stats.hp);
    did = true;
  }
  if (!did) emit(battle, { type: 'nothing', ...where(battle, me) });
}

function failLoudly(battle: BattleState, user: BattleFighter, rule: () => MoveOutcome): void {
  const before = battle.events.length;
  if (!rule() && battle.events.length === before) emit(battle, { type: 'nothing', ...where(battle, user) });
}

function statusOnEach(battle: BattleState, me: BattleFighter, targets: BattleFighter[], move: BattleMove): void {
  if (!hitsFighters(move)) return selfStatus(battle, me, move);
  if (sharedWithAllies(move)) return selfStatus(battle, me, move, targets);
  if (!targets.length) {
    emit(battle, { type: 'notarget', ...where(battle, me) });
    return;
  }
  for (const target of targets) {
    if (target === me) selfStatus(battle, me, move);
    else statusOn(battle, me, target, move);
  }
}

function statusOn(battle: BattleState, me: BattleFighter, aimed: BattleFighter, move: BattleMove): void {
  if (blockedByProtection(battle, me, aimed, move)) return;
  if (aimed.volatiles.substitute && !bypassesSub(battle, me, move)) {
    emit(battle, { type: 'nothing', ...where(battle, me), reason: 'substitute' });
    return;
  }
  let target = aimed;
  battle.moldBreaker = moldBroken(battle, me, move, aimed);
  try {
    const tryHit = (): boolean => !!run(battle, aimed, 'onTryHit', move, me);
    if (battle.slots === 2 && tryHit()) return;
    if (move.priorityRaised && aimed.types.includes('dark') && sideIndexOf(battle, aimed) !== sideIndexOf(battle, me)) {
      emit(battle, { type: 'immune', ...where(battle, aimed) });
      return;
    }
    if (move.id === 'thunder-wave' && typeEffectiveness(battle, move, me, aimed) === 0) {
      emit(battle, { type: 'immune', ...where(battle, aimed) });
      return;
    }
    if (battle.slots === 1 && tryHit()) return;
    if (flag(battle, aimed, 'blocksStatusMoves')) {
      showAbility(battle, aimed);
      emit(battle, { type: 'immune', ...where(battle, aimed) });
      return;
    }
    if (targetRefusal(me, aimed, move)) {
      emit(battle, { type: 'immune', ...where(battle, aimed) });
      return;
    }
    if (!hits(battle, me, aimed, move)) {
      emit(battle, { type: 'miss', ...where(battle, me) });
      return;
    }
    if (flag(battle, aimed, 'bouncesStatus') && move.flags.includes('reflectable')) {
      showAbility(battle, aimed, 'bounce');
      target = me;
    } else if (aimed.volatiles.magicCoat === battle.turn && move.flags.includes('reflectable')) {
      emit(battle, { type: 'bounced', ...where(battle, aimed), name: nameOf(aimed), move: move.name });
      target = me;
    }
    const source = target === me ? aimed : me;
    battle.moldBreaker = moldBroken(battle, source, move, target);
    landStatus(battle, me, source, target, move);
  } finally {
    battle.moldBreaker = null;
  }
}

function landStatus(battle: BattleState, me: BattleFighter, source: BattleFighter, target: BattleFighter, move: BattleMove): void {
  const useOn = MOVE_RULES[move.id]?.useOn;
  if (useOn) return failLoudly(battle, source, () => useOn(moveApi(battle), source, target, move));
  let did = Object.keys(boost(battle, target, move.boosts ?? {}, source)).length > 0;
  if (move.status) did = setStatus(battle, target, move.status, source) || did;
  if (move.volatile === 'confusion') did = addVolatile(battle, target, 'confusion', source) || did;
  if (move.volatile === 'attract') did = addVolatile(battle, target, 'attract', source) || did;
  if (move.volatile === 'leechseed') did = addVolatile(battle, target, 'leechseed', source) || did;
  if (move.volatile === 'tarshot') did = addVolatile(battle, target, 'tarshot', source) || did;
  if (!did && move.volatile === 'attract' && (!target.gender || !source.gender || target.gender === source.gender)) {
    emit(battle, { type: 'nothing', ...where(battle, me), reason: !target.gender || !source.gender ? 'genderless' : 'sameGender' });
    return;
  }
  if (move.clearsScreens) {
    did = clearScreens(battle, sideIndexOf(battle, target), 'defog') || did;
    for (const side of [0, 1]) did = clearHazards(battle, side) || did;
  }
  if (!did) emit(battle, { type: 'nothing', ...where(battle, me) });
  if (move.selfDestruct) selfDestruct(battle, me);
}

function moldBroken(battle: BattleState, user: BattleFighter, move: BattleMove, holder: BattleFighter): Set<BattleFighter> | null {
  return flag(battle, user, 'moldBreaker') || move.ignoresAbility ? new Set([holder]) : null;
}

function interruptLocks(battle: BattleState, me: BattleFighter): void {
  const onLastRampageTurn = me.volatiles.rampage?.left === 1;
  delete me.volatiles.rampage;
  if (onLastRampageTurn) addVolatile(battle, me, 'confusion', me);
  if (me.volatiles.locked?.kind !== 'uproar') delete me.volatiles.locked;
}
