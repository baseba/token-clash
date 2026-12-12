import { poisoned } from '../conditions.js';
import type { BattleFighter, BattleState, Position, SideCondition } from '../battle-types.js';
import { computeDamage } from './damage.js';
import { faint, settle } from './switching.js';
import { currentWeather, grounded, heal, hurt, SCREEN_KINDS, typeEffectiveness } from './effects.js';
import { activeFighters, emit, fighterAt, nameOf, onField, positions, slotAt, where, whereAt } from './state.js';
import { boost, chain, clearTerrain, clearWeather, run, setStatus, speedOf } from './ability-engine.js';
import { abilityDef, flag } from './abilities.js';

const SAND_PROOF = ['rock', 'ground', 'steel'];

function statusDamage(battle: BattleState, fighter: BattleFighter): void {
  const status = fighter.status;
  if (!status || (status.kind !== 'brn' && !poisoned(status.kind))) return;
  let amount: number;
  if (status.kind === 'brn') amount = fighter.stats.hp / (flag(battle, fighter, 'halvesBurn') ? 32 : 16);
  else if (status.kind === 'psn') amount = fighter.stats.hp / 8;
  else {
    status.turns = Math.min(15, status.turns + 1);
    amount = (fighter.stats.hp * status.turns) / 16;
  }
  amount = chain(battle, fighter, 'onStatusDamage', Math.max(1, Math.floor(amount)), status.kind);
  if (amount > 0) hurt(battle, fighter, amount, status.kind);
}

function landDelayed(battle: BattleState, at: Position): void {
  const slot = slotAt(battle, at);
  const fighter = fighterAt(battle, at);
  if (slot.wish && slot.wish.at <= battle.turn) {
    const wish = slot.wish;
    delete slot.wish;
    if (fighter.hp > 0) {
      emit(battle, { type: 'wish', ...whereAt(battle, at), name: wish.name });
      heal(battle, fighter, wish.amount);
    }
  }
  if (slot.future && slot.future.at <= battle.turn) {
    const future = slot.future;
    delete slot.future;
    if (fighter.hp > 0) {
      emit(battle, { type: 'futureHit', ...whereAt(battle, at), name: nameOf(fighter), move: future.name });
      const eff = typeEffectiveness(battle, future.move, future.user, fighter);
      if (eff === 0) emit(battle, { type: 'immune', ...whereAt(battle, at) });
      else {
        const { dmg } = computeDamage(battle, future.user, fighter, future.move, eff, future.move.power);
        hurt(battle, fighter, dmg, 'future');
      }
    }
  }
}

export function residual(battle: BattleState): void {
  const trickRoom = battle.field.rooms.trickroom;
  const bySpeed = (one: BattleFighter, other: BattleFighter) => (trickRoom ? speedOf(battle, one) - speedOf(battle, other) : speedOf(battle, other) - speedOf(battle, one));
  const order = () => activeFighters(battle).sort(bySpeed);
  const weather = currentWeather(battle);
  if (battle.field.ionDeluge === battle.turn) {
    delete battle.field.ionDeluge;
    emit(battle, { type: 'fieldEnd', kind: 'iondeluge' });
  }
  for (const fighter of order()) {
    if (weather === 'sand' && !fighter.types.some((t) => SAND_PROOF.includes(t)) && !abilityDef(battle, fighter)?.weatherImmune?.includes('sand'))
      hurt(battle, fighter, fighter.stats.hp / 16, 'sand');
    if (weather === 'hail' && !fighter.types.includes('ice') && !abilityDef(battle, fighter)?.weatherImmune?.includes('hail'))
      hurt(battle, fighter, fighter.stats.hp / 16, 'hail');
    if (battle.field.terrain === 'grassy' && grounded(battle, fighter)) heal(battle, fighter, fighter.stats.hp / 16);
    if (fighter.hp > 0) statusDamage(battle, fighter);
    if (fighter.volatiles.leechSeed) {
      const seeder = fighterAt(battle, fighter.volatiles.leechSeed);
      const drained = hurt(battle, fighter, fighter.stats.hp / 8, 'leechseed');
      if (drained && flag(battle, fighter, 'oozes')) hurt(battle, seeder, drained, 'ooze');
      else if (drained) heal(battle, seeder, drained);
    }
    if (fighter.hp > 0 && fighter.volatiles.bound) {
      const bound = fighter.volatiles.bound;
      if (!onField(battle, bound.by) || --bound.turns <= 0) {
        delete fighter.volatiles.bound;
        emit(battle, { type: 'volatileEnd', ...where(battle, fighter), name: nameOf(fighter), kind: 'bound', move: bound.move });
      } else hurt(battle, fighter, fighter.stats.hp / 8, 'bound');
    }
    if (fighter.volatiles.saltCure)
      hurt(battle, fighter, fighter.stats.hp / (fighter.types.includes('water') || fighter.types.includes('steel') ? 4 : 8), 'saltcure');
    if (fighter.volatiles.aquaRing) heal(battle, fighter, fighter.stats.hp / 16);
    if (fighter.volatiles.ingrain) heal(battle, fighter, fighter.stats.hp / 16);
    if (fighter.volatiles.curse) hurt(battle, fighter, fighter.stats.hp / 4, 'curse');
    if (fighter.volatiles.nightmare) {
      if (fighter.status?.kind === 'slp') hurt(battle, fighter, fighter.stats.hp / 4, 'nightmare');
      else delete fighter.volatiles.nightmare;
    }
    if (fighter.volatiles.octolock) {
      if (onField(battle, fighter.volatiles.octolock)) boost(battle, fighter, { def: -1, sdef: -1 }, fighter.volatiles.octolock);
      else delete fighter.volatiles.octolock;
    }
    faint(battle, fighter);
    settle(battle);
  }
  for (const fighter of order()) {
    if (fighter.volatiles.yawn && --fighter.volatiles.yawn <= 0) {
      delete fighter.volatiles.yawn;
      setStatus(battle, fighter, 'slp', null);
    }
    if (fighter.volatiles.syrupBomb) boost(battle, fighter, { spd: -1 }, null);
    for (const [key, kind] of [['taunt', 'taunt'], ['encore', 'encore'], ['healBlock', 'healblock'], ['telekinesis', 'telekinesis'], ['magnetRise', 'magnetrise'], ['throatChop', 'throatchop'], ['syrupBomb', 'syrupbomb']] as const) {
      const effect = fighter.volatiles[key];
      if (!effect) continue;
      if (--effect.turns <= 0 || ('key' in effect && !(fighter.pp[effect.key] > 0))) {
        delete fighter.volatiles[key];
        emit(battle, { type: 'volatileEnd', ...where(battle, fighter), name: nameOf(fighter), kind });
      }
    }
  }
  for (const at of positions(battle).sort((x, y) => bySpeed(fighterAt(battle, x), fighterAt(battle, y)))) {
    landDelayed(battle, at);
    settle(battle);
  }
  battle.sides.forEach((side, sideIndex) => {
    side.guards.clear();
    for (const [kind, turns] of Object.entries(side.conds) as [SideCondition, number][]) {
      if (turns > 1) side.conds[kind] = turns - 1;
      else {
        delete side.conds[kind];
        emit(battle, { type: 'sideEnd', side: sideIndex, kind });
      }
    }
  });
  for (const key of Object.keys(battle.field.rooms)) {
    if (--battle.field.rooms[key] <= 0) {
      delete battle.field.rooms[key];
      emit(battle, { type: 'fieldEnd', kind: key });
    }
  }
  for (const fighter of order()) {
    run(battle, fighter, 'onEndTurn');
    settle(battle);
  }
  for (const fighter of order()) {
    if (fighter.volatiles.perish) {
      fighter.volatiles.perish -= 1;
      emit(battle, { type: 'perish', ...where(battle, fighter), name: nameOf(fighter), count: fighter.volatiles.perish });
      if (!fighter.volatiles.perish) {
        fighter.hp = 0;
        faint(battle, fighter);
        continue;
      }
    }
    if (fighter.volatiles.disabled && --fighter.volatiles.disabled.turns <= 0) {
      emit(battle, {
        type: 'volatileEnd',
        ...where(battle, fighter),
        name: nameOf(fighter),
        kind: 'disable',
        move: fighter.volatiles.disabled.name,
      });
      delete fighter.volatiles.disabled;
    }
    delete fighter.volatiles.flinch;
    if (fighter.status?.kind === 'slp') delete fighter.volatiles.rampage;
    const lock = fighter.volatiles.locked;
    if (lock?.kind === 'uproar' && (fighter.volatiles.throatChop || --lock.turns <= 0)) {
      delete fighter.volatiles.locked;
      delete fighter.volatiles.uproar;
      emit(battle, { type: 'volatileEnd', ...where(battle, fighter), name: nameOf(fighter), kind: 'uproar' });
    }
  }
  battle.sides.forEach((side, sideIndex) => {
    for (const kind of SCREEN_KINDS) {
      if (!side.screens[kind] || --side.screens[kind] > 0) continue;
      delete side.screens[kind];
      emit(battle, { type: 'screenEnd', side: sideIndex, screen: kind, cause: 'time' });
    }
  });
  if (battle.field.weather && --battle.field.weatherTurns <= 0) clearWeather(battle);
  if (battle.field.terrain && --battle.field.terrainTurns <= 0) clearTerrain(battle);
}
