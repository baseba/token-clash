import type { BattleEvent, BattleSide, BattleState } from './battle-types.js';
import { needsAction } from './battle.js';
import { currentWeather } from './engine/effects.js';
import { fighterView, percentOf } from './engine/fighter-view.js';
import { captainOf, slotAt } from './engine/state.js';

function inPercent(event: Extract<BattleEvent, { hp: number }>) {
  const hp = percentOf(event.hp, event.max);
  const shown = { ...event, hp, max: 100, pct: true as const, ...('stats' in event ? { stats: { hp: 100 } } : {}) };
  if (!('amount' in event)) return shown;
  const before = event.type === 'heal' ? event.hp - event.amount : event.hp + event.amount;
  return { ...shown, amount: event.amount > 0 ? Math.max(1, Math.abs(percentOf(before, event.max) - hp)) : 0 };
}

function viewEvent(event: BattleEvent, viewer: number | null) {
  if (event.type === 'switch') {
    const { card, seen, ...rest } = event;
    return { ...rest, mon: event.side === viewer ? card : seen };
  }
  if (!('side' in event) || event.side === viewer) return event;
  if ('hp' in event) return inPercent(event);
  return 'stats' in event ? { ...event, stats: { hp: 100 } } : event;
}

export type EventView = ReturnType<typeof viewEvent>;

export function viewEvents(events: BattleEvent[], viewer: number | null = null): EventView[] {
  return events.map((e) => viewEvent(e, viewer));
}

export function publicState(battle: BattleState, viewer: number | null = null) {
  return {
    id: battle.id,
    status: battle.status,
    phase: battle.phase,
    turn: battle.turn,
    winner: battle.winner,
    field: {
      weather: battle.field.weather,
      terrain: battle.field.terrain,
      weatherSuppressed: !!battle.field.weather && !currentWeather(battle),
      rooms: { ...battle.field.rooms },
    },
    intro: battle.turn === 1 && battle.phase === 'choose' ? viewEvents(battle.intro, viewer) : [],
    sides: battle.sides.map((side, sideIndex) => {
      const captain = captainOf(battle, sideIndex);
      const lead = slotAt(battle, { side: sideIndex, slot: 0 });
      return {
        trainerId: captain.trainerId,
        name: captain.name,
        avatar: captain.avatar,
        frame: captain.frame,
        ball: captain.ball,
        active: lead.fighter,
        ready: !needsAction(battle, sideIndex),
        mustSwitch: lead.mustSwitch,
        toxicSpikes: side.toxicSpikes,
        screens: { ...side.screens },
        hazards: { ...side.hazards },
        conds: { ...side.conds },
        ...(lead.wish ? { wish: true } : {}),
        ...(lead.future ? { future: lead.future.name } : {}),
        team: side.team.map((_, i) => fighterView(battle, sideIndex, i, viewer === sideIndex || battle.status === 'finished', viewer === null)),
        ...(battle.slots === 2 ? { slots: slotsView(side) } : {}),
      };
    }),
    ...(battle.slots === 2 ? { slots: battle.slots, seats: battle.seats.map((seat) => ({ ...seat })) } : {}),
  };
}

function slotsView(side: BattleSide) {
  return side.slots.map((slot) => ({ fighter: slot.fighter, seat: slot.seat, mustSwitch: slot.mustSwitch, wish: !!slot.wish, future: slot.future?.name ?? null }));
}
