import type { Weather } from '../../../catalog/domain/creatures.js';
import { aimedTarget, hiddenPowerType, moveAt, moveData, type MoveData, STRUGGLE, STRUGGLE_MOVE } from '../moves.js';
import { MOVE_RULES, type MoveRuleApi } from '../rules/move-rules.js';
import { isRain, isSun, stageMult } from '../conditions.js';
import type { AnyMove, BattleFighter, BattleMove, BattleState, MoveAction, MoveEvent, OrderReason, Position, StatusMoveEffect } from '../battle-types.js';
import { attack, baseDamage, blockedByProtection, bypassesSub, damageRoll, HIDDEN_BY, hiddenFrom, hits, targetRefusal } from './damage.js';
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
  if (fighter.volatiles.taunt && move.kind === 'status') return 'taunt';
  if (fighter.volatiles.torment && fighter.volatiles.lastMove === move.key && move.key !== STRUGGLE.key) return 'torment';
  if (fighter.volatiles.healBlock && (move.flags.includes('heal') || move.heal)) return 'healBlock';
  if (battle.field.rooms.gravity && move.flags.includes('gravity')) return 'gravity';
  if (foesOf(battle, fighter).some((foe) => foe.volatiles.imprison && foe.moves.some((x) => x.key === move.key))) return 'imprison';
  if (move.flags.includes('cantusetwice') && fighter.volatiles.lastMove === move.key) return 'twice';
  if (fighter.volatiles.throatChop && move.flags.includes('sound')) return 'throatChop';
  return null;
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
  return true;
}

function statusEffectOf(move: AnyMove): StatusMoveEffect {
  if (move.heal || HEALS_WITH_WEATHER[move.id] || move.id === 'rest') return { effect: 'heal' };
  if (move.weather || move.terrain) return { effect: 'weather' };
  if (move.screen) return { effect: 'boost', stat: move.screen === 'lightscreen' ? 'sdef' : 'def' };
  if (move.target === 'self' && move.boosts) {
    const up = Object.entries(move.boosts).find(([, v]) => v > 0);
    return { effect: up ? 'boost' : 'debuff', stat: (up ?? Object.entries(move.boosts)[0])[0] };
  }
  return { effect: 'debuff' };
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
  if (move.id === 'hidden-power') move.type = hiddenPowerType(me.nature);
  if (move.id === 'photon-geyser' && me.stats.atk * stageMult(me.boosts.atk) > me.stats.satk * stageMult(me.boosts.satk)) move.category = 'physical';
}

function moveApi(battle: BattleState): MoveRuleApi {
  let api = moveApis.get(battle);
  if (api) return api;
  api = makeMoveApi(battle, (fighter, key, opts) => runCalled(battle, fighter, key, opts));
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
    if (!called?.key) {
      emit(battle, { type: 'nothing', ...where(battle, me), ...(called?.fail ? { reason: called.fail } : {}) });
      me.volatiles.lastFailed = true;
      return;
    }
    runCalled(battle, me, called.key, { powerMult: called.powerMult, aim: target && positionOf(battle, target) });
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
  let dealt = 0;
  let landed = true;
  if (move.kind === 'status') landed = battle.slots === 1 ? statusMove(battle, me, target, move) : statusOnEach(battle, me, targets, move);
  else if (move.aimable && target && sideIndexOf(battle, target) === sideIndexOf(battle, me)) {
    if (!heal(battle, target, target.stats.hp / 2)) emit(battle, { type: 'nothing', ...where(battle, me) });
  } else {
    dealt = attack(battle, me, targets, move, moveApi(battle));
    if (dealt && move.flags.includes('recharge') && me.hp > 0 && moveIdx != null) me.volatiles.mustRecharge = moveIdx;
    if (move.recoilMaxHp && me.hp > 0) hurt(battle, me, Math.round(me.stats.hp * move.recoilMaxHp), 'recoil');
    me.volatiles.lastFailed = !dealt;
  }
  rules?.after?.(moveApi(battle), me, target, move, dealt);
  if (base.id === 'fury-cutter' && dealt) me.volatiles.furyCutter = Math.min(2, (me.volatiles.furyCutter ?? 0) + 1);
  else delete me.volatiles.furyCutter;
  if (base.rampage && me.hp > 0 && moveIdx != null) {
    if (!me.volatiles.rampage) me.volatiles.rampage = { move: moveIdx, left: 1 + Math.floor(battle.random() * 2) };
    else me.volatiles.rampage.left -= 1;
    if (me.volatiles.rampage.left <= 0) {
      delete me.volatiles.rampage;
      addVolatile(battle, me, 'confusion', me);
    }
  }
  if (move.selfDestruct && landed && me.hp > 0) {
    me.hp = 0;
    faint(battle, me);
  }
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

function runCalled(battle: BattleState, me: BattleFighter, key: string, opts: { powerMult?: number; instructed?: boolean; aim?: Position | null } = {}): void {
  const base = moveData(key);
  if (!base || me.hp <= 0) return;
  const move = { ...base, flags: [...base.flags], effectivePriority: base.priority, slot: null, target: aimedTarget(base, null) };
  if (opts.powerMult && move.power) move.power = Math.floor(move.power * opts.powerMult);
  adaptMove(battle, me, move);
  run(battle, me, 'onModifyMove', move);
  const aimed = resolveTargets(battle, me, move, opts.aim ?? null);
  announceMove(battle, me, base, move, aimed, { called: true });
  perform(battle, me, base, move, aimed, null, false, { called: true });
}

export function useMove(battle: BattleState, me: BattleFighter, action: MoveAction, priority: number, why: OrderReason | null = null): void {
  const moveIdx = action.move;
  if (me.hp <= 0) return;
  battle.moved.add(me);
  if (me.volatiles.mustRecharge != null) {
    delete me.volatiles.mustRecharge;
    emit(battle, { type: 'cant', ...where(battle, me), name: nameOf(me), reason: 'recharge' });
    return;
  }
  const base = moveAt(me, moveIdx);
  const move = { ...base, flags: [...base.flags], effectivePriority: priority, slot: moveIdx, target: aimedTarget(base, action.target) };
  const charged = me.volatiles.charging === moveIdx;
  const continuing = me.volatiles.rampage?.move === moveIdx || me.volatiles.locked?.move === moveIdx;
  const firstAction = !me.volatiles.acted;
  me.volatiles.acted = true;
  delete me.volatiles.focusing;
  delete me.volatiles.destinyBond;
  if (!move.stalling) delete me.volatiles.stall;
  if (base.id !== 'rage') delete me.volatiles.rage;
  const blocked = moveIdx === STRUGGLE_MOVE ? null : moveBlocked(battle, me, base);
  if (blocked) {
    emit(battle, { type: 'cant', ...where(battle, me), name: nameOf(me), reason: blocked, move: base.name });
    return;
  }
  if (!canAct(battle, me, move)) {
    delete me.volatiles.charging;
    delete me.volatiles.chargeAim;
    delete me.volatiles.rampage;
    delete me.volatiles.furyCutter;
    return;
  }
  run(battle, me, 'onBeforeMoveForm', move);
  adaptMove(battle, me, move);
  if (me.volatiles.electrify === battle.turn) move.type = 'electric';
  if (battle.field.ionDeluge === battle.turn && move.type === 'normal') move.type = 'electric';
  run(battle, me, 'onModifyMove', move);
  run(battle, me, 'onPrepareMove', move);
  me.revealedMoves.add(base.key);
  me.volatiles.prevMove = me.volatiles.lastMove;
  me.volatiles.lastMove = base.key;
  const weather = currentWeather(battle);
  const skipsCharge = (isSun(weather) && (base.id === 'solar-beam' || base.id === 'solar-blade')) || (isRain(weather) && base.id === 'electro-shot');
  const startsCharge = move.flags.includes('charge') && !charged && !skipsCharge;
  if (startsCharge) {
    spendPP(battle, me, move, resolveTargets(battle, me, move, action.aim ?? null).targets);
    me.volatiles.charging = moveIdx;
    if (action.aim) me.volatiles.chargeAim = action.aim;
    emit(battle, { type: 'charging', ...where(battle, me), name: nameOf(me), move: move.name, key: base.key, hidden: !!HIDDEN_BY[base.id] });
    if (CHARGE_BOOSTS.has(base.id)) boost(battle, me, { satk: 1 }, me);
    return;
  }
  if (skipsCharge && !charged && CHARGE_BOOSTS.has(base.id)) boost(battle, me, { satk: 1 }, me);
  const aimed = resolveTargets(battle, me, move, (charged ? me.volatiles.chargeAim : action.aim) ?? null);
  announceMove(battle, me, base, move, aimed, why ? { why } : {});

  delete me.volatiles.charging;
  delete me.volatiles.chargeAim;
  if (!charged && !continuing) spendPP(battle, me, move, aimed.targets);

  if (((move.selfDestruct && move.kind !== 'status') || base.id === 'mind-blown') && anyActiveHas(battle, 'damp')) {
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
  battle.moldBreaker = flag(battle, me, 'moldBreaker') || move.ignoresAbility ? new Set([ally]) : null;
  try {
    if (run(battle, ally, 'onTryHit', move, me)) return true;
    if (!flag(battle, ally, 'blocksStatusMoves')) return false;
    showAbility(battle, ally);
    emit(battle, { type: 'immune', ...where(battle, ally) });
    return true;
  } finally {
    battle.moldBreaker = null;
  }
}

function selfStatus(battle: BattleState, me: BattleFighter, move: BattleMove, target: BattleFighter | null, recipients: BattleFighter[] = [me]): void {
  const snatcher = move.flags.includes('snatch') ? activeFighters(battle).find((other) => other !== me && other.volatiles.snatch === battle.turn) : undefined;
  if (snatcher) {
    delete snatcher.volatiles.snatch;
    emit(battle, { type: 'snatched', ...where(battle, snatcher), name: nameOf(snatcher), move: move.name });
    return selfStatus(battle, snatcher, move, ruleTarget(battle, snatcher, []));
  }
  if (recipients.length > 1) {
    for (const recipient of recipients) if (recipient === me || !allyRefuses(battle, me, recipient, move)) selfStatus(battle, recipient, move, recipient);
    return;
  }
  const use = MOVE_RULES[move.id]?.use;
  if (use) return failLoudly(battle, me, () => use(moveApi(battle), me, target, move));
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
  if (move.boosts) did = Object.keys(boost(battle, me, move.boosts, me)).length > 0 || did;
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

function failLoudly(battle: BattleState, user: BattleFighter, rule: () => boolean): void {
  const before = battle.events.length;
  if (!rule() && battle.events.length === before) emit(battle, { type: 'nothing', ...where(battle, user) });
}

function statusMove(battle: BattleState, me: BattleFighter, target: BattleFighter | null, move: BattleMove): boolean {
  if (move.target !== 'foe') {
    selfStatus(battle, me, move, target);
    return true;
  }
  if (!target) {
    emit(battle, { type: 'notarget', ...where(battle, me) });
    return false;
  }
  return statusOn(battle, me, target, move);
}

function statusOnEach(battle: BattleState, me: BattleFighter, targets: BattleFighter[], move: BattleMove): boolean {
  if (!hitsFighters(move)) {
    selfStatus(battle, me, move, null);
    return true;
  }
  if (sharedWithAllies(move)) {
    selfStatus(battle, me, move, me, targets);
    return true;
  }
  if (!targets.length) {
    emit(battle, { type: 'notarget', ...where(battle, me) });
    return false;
  }
  let landed = false;
  for (const target of targets) {
    if (target !== me) landed = statusOn(battle, me, target, move) || landed;
    else {
      selfStatus(battle, me, move, me);
      landed = true;
    }
  }
  return landed;
}

function statusOn(battle: BattleState, me: BattleFighter, aimed: BattleFighter, move: BattleMove): boolean {
  if (blockedByProtection(battle, me, aimed, move)) return false;
  if (aimed.volatiles.substitute && !bypassesSub(battle, me, move)) {
    emit(battle, { type: 'nothing', ...where(battle, me), reason: 'substitute' });
    return false;
  }
  let target = aimed;
  battle.moldBreaker = flag(battle, me, 'moldBreaker') || move.ignoresAbility ? new Set([aimed]) : null;
  try {
    const tryHit = (): boolean => !!run(battle, aimed, 'onTryHit', move, me);
    if (battle.slots === 2 && tryHit()) return false;
    if (move.effectivePriority > move.priority && aimed.types.includes('dark') && sideIndexOf(battle, aimed) !== sideIndexOf(battle, me)) {
      emit(battle, { type: 'immune', ...where(battle, aimed) });
      return false;
    }
    if (move.id === 'thunder-wave' && typeEffectiveness(battle, move, me, aimed) === 0) {
      emit(battle, { type: 'immune', ...where(battle, aimed) });
      return false;
    }
    if (battle.slots === 1 && tryHit()) return false;
    if (flag(battle, aimed, 'blocksStatusMoves')) {
      showAbility(battle, aimed);
      emit(battle, { type: 'immune', ...where(battle, aimed) });
      return false;
    }
    if (battle.slots === 2 && targetRefusal(me, aimed, move)) {
      emit(battle, { type: 'immune', ...where(battle, aimed) });
      return false;
    }
    if ((move.accuracy != null || hiddenFrom(aimed, move)) && !hits(battle, me, aimed, move)) {
      emit(battle, { type: 'miss', ...where(battle, me) });
      return false;
    }
    if (flag(battle, aimed, 'bouncesStatus') && move.flags.includes('reflectable')) {
      showAbility(battle, aimed, 'bounce');
      target = me;
    } else if (aimed.volatiles.magicCoat === battle.turn && move.flags.includes('reflectable')) {
      emit(battle, { type: 'bounced', ...where(battle, aimed), name: nameOf(aimed), move: move.name });
      target = me;
    }
  } finally {
    battle.moldBreaker = null;
  }
  const source = target === me ? aimed : me;
  const useOn = MOVE_RULES[move.id]?.useOn;
  if (useOn) {
    failLoudly(battle, source, () => useOn(moveApi(battle), source, target, move));
    return true;
  }
  let did = false;
  if (move.boosts) did = Object.keys(boost(battle, target, move.boosts, source)).length > 0 || did;
  if (move.status) did = setStatus(battle, target, move.status, source) || did;
  if (move.volatile === 'confusion') did = addVolatile(battle, target, 'confusion', source) || did;
  if (move.volatile === 'attract') did = addVolatile(battle, target, 'attract', source) || did;
  if (move.volatile === 'leechseed') did = addVolatile(battle, target, 'leechseed', source) || did;
  if (move.volatile === 'tarshot') did = addVolatile(battle, target, 'tarshot', source) || did;
  if (move.self) did = Object.keys(boost(battle, source, move.self, source)).length > 0 || did;
  if (!did && move.volatile === 'attract' && (!target.gender || !source.gender || target.gender === source.gender)) {
    emit(battle, { type: 'nothing', ...where(battle, me), reason: !target.gender || !source.gender ? 'genderless' : 'sameGender' });
    return true;
  }
  if (move.clearsScreens) {
    did = clearScreens(battle, sideIndexOf(battle, target), 'defog') || did;
    for (const side of [0, 1]) did = clearHazards(battle, side) || did;
  }
  if (!did) emit(battle, { type: 'nothing', ...where(battle, me) });
  return true;
}
