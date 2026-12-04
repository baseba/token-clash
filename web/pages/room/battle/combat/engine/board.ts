import type { BattleEvent, BattleFighter, BattleFrame, BattleSide, BattleState, Half, SlotChoice, SlotView } from '../../battle.ts';

export type SlotIndex = 0 | 1;

export interface Spot {
  half: Half;
  slot: SlotIndex;
}

export interface At {
  side: number;
  slot: SlotIndex;
}

export type SpotKey = `${Half}${SlotIndex}`;

export const spotKey = (spot: Spot): SpotKey => `${spot.half}${spot.slot}`;

export const SPOT_KEYS: SpotKey[] = ['foe0', 'foe1', 'me0', 'me1'];

const SINGLES_SPOTS: Spot[] = [
  { half: 'foe', slot: 0 },
  { half: 'me', slot: 0 },
];

const DOUBLES_SPOTS: Spot[] = [
  { half: 'foe', slot: 0 },
  { half: 'foe', slot: 1 },
  { half: 'me', slot: 0 },
  { half: 'me', slot: 1 },
];

export const spotsFor = (slots: 1 | 2): Spot[] => (slots === 2 ? DOUBLES_SPOTS : SINGLES_SPOTS);

export const slotIndex = (slot: number | undefined): SlotIndex => (slot === 1 ? 1 : 0);

export interface BoardSide extends BattleSide {
  slots: SlotView[];
}

type Slotted<Event> = Event extends { side: number } ? Event & { slot: SlotIndex } : Event;

export type BoardEvent = Slotted<BattleEvent>;

type EventsTagged<Event extends BoardEvent, Kind> = Event extends BoardEvent ? (Event['type'] extends Kind ? Event : never) : never;

export type BoardEventOf<Kind extends BoardEvent['type']> = EventsTagged<BoardEvent, Kind>;

export interface BoardState extends BattleState {
  slots: 1 | 2;
  sides: BoardSide[];
  intro?: BoardEvent[];
}

export interface BoardFrame extends BattleFrame {
  state: BoardState;
  events?: BoardEvent[];
  choices: SlotChoice[];
}

const slotted = (event: BattleEvent): BoardEvent => ('side' in event ? { ...event, slot: slotIndex(event.slot) } : event);

const boardSide = (side: BattleSide, index: number): BoardSide => ({ ...side, slots: side.slots ?? [{ fighter: side.active, seat: index, mustSwitch: Boolean(side.mustSwitch) }] });

function boardState({ intro, ...state }: BattleState): BoardState {
  return { ...state, slots: state.slots ?? 1, sides: state.sides.map(boardSide), ...(intro ? { intro: intro.map(slotted) } : {}) };
}

const singlesChoices = (frame: BattleFrame): SlotChoice[] => (frame.you == null || !frame.actions.length ? [] : [{ at: { side: frame.you, slot: 0 }, actions: frame.actions, aims: [] }]);

export function toBoard({ events, ...frame }: BattleFrame): BoardFrame {
  return {
    ...frame,
    state: boardState(frame.state),
    choices: frame.choices ?? singlesChoices(frame),
    ...(events ? { events: events.map(slotted) } : {}),
  };
}

export const fighterAt = (state: Pick<BoardState, 'sides'>, at: At): BattleFighter | undefined => {
  const side = state.sides[at.side];
  const slot = side?.slots[at.slot];
  return slot ? side.team[slot.fighter] : undefined;
};

export const fieldedOf = (side: BoardSide): Set<number> => new Set(side.slots.map((slot) => slot.fighter));
