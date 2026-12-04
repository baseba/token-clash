import { effectiveness } from '../../../catalog/domain/creatures.js';
import type { BattleFighter, BattleMove, BattleState, Position } from '../battle-types.js';
import { clearToxicSpikes, cure, grounded, heal, hurt } from './effects.js';
import { activeFighters, benchFor, clamp, emit, fighterAt, freshBoosts, lookOf, nameOf, positionOf, positions, sideIndexOf, slotAt } from './state.js';
import { boost, clearWeather, run, setStatus, speedOf } from './ability-engine.js';
import { flag } from './abilities.js';
import { fighterView } from './fighter-view.js';

export function prepareEntry(battle: BattleState, at: Position): void {
  const fighter = fighterAt(battle, at);
  fighter.volatiles = { enteredTurn: battle.turn };
  fighter.activeTurns = 0;
  if (flag(battle, fighter, 'disguisesOnEntry')) {
    const mate = [...battle.sides[at.side].team].reverse().find((o) => o !== fighter && o.hp > 0);
    if (mate) fighter.volatiles.illusion = lookOf(mate);
  }
  fighter.seen = true;
  fighter.seenAs = fighter.volatiles.illusion ?? null;
}

export function runEntry(battle: BattleState, at: Position): void {
  const fighter = fighterAt(battle, at);
  if (fighter.hp <= 0) return;
  const side = battle.sides[at.side];
  const slot = slotAt(battle, at);
  if (slot.healingWish) {
    const kind = slot.healingWish;
    delete slot.healingWish;
    if (fighter.hp < fighter.stats.hp || fighter.status) {
      emit(battle, { type: 'healingWish', side: at.side, name: nameOf(fighter), kind });
      heal(battle, fighter, fighter.stats.hp);
      cure(battle, fighter);
      if (kind === 'lunardance') fighter.pp = Object.fromEntries(fighter.moves.map((m) => [m.key, m.pp]));
    }
  }
  const hz = side.hazards;
  if (hz.stealthrock && !flag(battle, fighter, 'noIndirectDamage'))
    hurt(battle, fighter, (fighter.stats.hp * effectiveness('rock', fighter.types)) / 8, 'stealthrock');
  if (hz.spikes && grounded(battle, fighter) && fighter.hp > 0) hurt(battle, fighter, fighter.stats.hp / [8, 6, 4][hz.spikes - 1], 'spikes');
  if (hz.stickyweb && grounded(battle, fighter) && fighter.hp > 0) {
    emit(battle, { type: 'stickyWeb', side: at.side, name: nameOf(fighter) });
    boost(battle, fighter, { spd: -1 }, null);
  }
  if (fighter.hp <= 0) return;
  if (side.toxicSpikes && grounded(battle, fighter)) {
    if (fighter.types.includes('poison')) clearToxicSpikes(battle, at.side);
    else setStatus(battle, fighter, side.toxicSpikes >= 2 ? 'tox' : 'psn', null);
  }
  run(battle, fighter, 'onStart');
}

function leave(battle: BattleState, fighter: BattleFighter): boolean {
  const hadGas = fighter.ability === 'neutralizing-gas';
  if (fighter.hp > 0) run(battle, fighter, 'onSwitchOut');
  const { mimic } = fighter.volatiles;
  if (mimic) fighter.moves = fighter.moves.map((m, i) => (i === mimic.slot ? mimic.original : m));
  if (fighter.volatiles.powerTrick) fighter.stats = { ...fighter.stats, atk: fighter.stats.def, def: fighter.stats.atk };
  if (fighter.volatiles.transformed) Object.assign(fighter, fighter.volatiles.transformed);
  fighter.boosts = freshBoosts();
  fighter.volatiles = {};
  fighter.types = [...fighter.baseTypes];
  fighter.ability = fighter.baseAbility;
  if (fighter.form !== (fighter.permanentForm ?? null)) {
    const max = fighter.stats.hp;
    fighter.stats = { ...fighter.baseStats };
    fighter.sprite = fighter.baseSprite;
    if (fighter.hp > 0) fighter.hp = clamp(fighter.hp + fighter.stats.hp - max, 1, fighter.stats.hp);
    fighter.form = fighter.permanentForm ?? null;
  }
  if (battle.field.weatherSetter === fighter) clearWeather(battle);
  return hadGas;
}

export function doSwitch(battle: BattleState, at: Position, to: number): boolean {
  const slot = slotAt(battle, at);
  const old = fighterAt(battle, at);
  const pass = old.hp > 0 ? slot.pass : null;
  delete slot.pass;
  const hadGas = leave(battle, old);
  slot.fighter = to;
  prepareEntry(battle, at);
  const fighter = fighterAt(battle, at);
  battle.chosen.set(fighter, battle.chosen.get(old) ?? null);
  if (pass) {
    const { boosts, ...vols } = pass;
    if (boosts) fighter.boosts = { ...boosts };
    Object.assign(fighter.volatiles, vols);
  }
  emit(battle, {
    type: 'switch',
    side: at.side,
    to,
    name: nameOf(fighter),
    from: old.seenAs?.name ?? old.name,
    forced: old.hp <= 0,
    card: fighterView(battle, at.side, to, true),
    seen: fighterView(battle, at.side, to, false),
  });
  return hadGas;
}

export function entryOrder(battle: BattleState, entered: Position[]): Position[] {
  const gas = (at: Position) => (fighterAt(battle, at).ability === 'neutralizing-gas' ? 1 : 0);
  return [...entered].sort((x, y) => gas(y) - gas(x) || speedOf(battle, fighterAt(battle, y)) - speedOf(battle, fighterAt(battle, x)));
}

export function wakeAbilities(battle: BattleState, except: BattleFighter): void {
  for (const fighter of activeFighters(battle)) if (fighter !== except) run(battle, fighter, 'onStart');
}

export function faint(battle: BattleState, fighter: BattleFighter, by: BattleFighter | null = null, move: BattleMove | null = null, lastHit = 0): void {
  if (fighter.fainted || fighter.hp > 0) return;
  fighter.fainted = true;
  battle.sides[sideIndexOf(battle, fighter)].faintedTurn = battle.turn;
  const hadGas = fighter.ability === 'neutralizing-gas';
  emit(battle, { type: 'faint', side: sideIndexOf(battle, fighter), name: nameOf(fighter) });
  if (by && by !== fighter && by.hp > 0 && fighter.volatiles.destinyBond) {
    emit(battle, { type: 'destinyBond', side: sideIndexOf(battle, by), name: nameOf(by), from: nameOf(fighter) });
    by.hp = 0;
    faint(battle, by);
  }
  if (by && by !== fighter && move && fighter.volatiles.grudge && by.pp[move.key] > 0) {
    by.pp[move.key] = 0;
    emit(battle, { type: 'grudge', side: sideIndexOf(battle, by), name: nameOf(by), move: move.name });
  }
  run(battle, fighter, 'onFaint', by, move, lastHit);
  if (by && by.hp > 0 && move) run(battle, by, 'onFoeFaint', fighter);
  for (const other of activeFighters(battle)) if (other !== fighter) run(battle, other, 'onAnyFaint', fighter);
  if (battle.field.weatherSetter === fighter) clearWeather(battle);
  if (hadGas) wakeAbilities(battle, fighter);
}

export function settle(battle: BattleState): void {
  for (const at of positions(battle)) {
    const fighter = fighterAt(battle, at);
    if (fighter.hp <= 0 && !fighter.fainted) faint(battle, fighter);
  }
}

export function dragOut(battle: BattleState, target: BattleFighter): boolean {
  const at = positionOf(battle, target);
  if (!at) return false;
  const bench = benchFor(battle, at);
  if (!bench.length || flag(battle, target, 'suctionCups') || target.volatiles.ingrain) return false;
  const to = bench[Math.floor(battle.random() * bench.length)];
  emit(battle, { type: 'dragged', side: at.side, name: nameOf(target) });
  if (doSwitch(battle, at, to)) wakeAbilities(battle, fighterAt(battle, at));
  runEntry(battle, at);
  return true;
}
