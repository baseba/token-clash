import { creature, types } from '../../../../served.ts';
import type { BattleState, PrepFighter, PrepSide, PreviewState } from '../battle.ts';
import { trainerShort } from '../../names.ts';

export const ROLL_START_MS = 700;
export const ROLL_STEP_MS = 450;
export const ROLL_TAIL_MS = 300;
export const REROLL_MS = 1400;
export const REROLL_BANNER_MS = REROLL_MS + 1600;
export const DIE_SPIN_MS = 90;
export const REROLL_SPIN_MS = 80;
export const PREP_TICK_MS = 200;
export const CARD_STAGGER_MS = 70;
export const DIE_STAGGER_MS = 110;
export const URGENT_MS = 10_000;

export const rolledRooms = new Set<string>();

export interface Foe {
  name: string;
  types?: string[];
}

export function matchupOf(fighter: Pick<PrepFighter, 'moves' | 'types'>, foes: readonly Foe[]) {
  const attacking = fighter.moves?.length ? [...new Set(fighter.moves.filter((move) => move.category !== 'status' && move.power).map((move) => move.type))] : (fighter.types ?? []);
  const strong = foes.filter((foe) => attacking.some((type) => types.effectiveness(type, foe.types) >= 2));
  const weak = foes.filter((foe) => (foe.types ?? []).some((type) => types.effectiveness(type, fighter.types) >= 2));
  return { strong, weak, byMoves: Boolean(fighter.moves?.length) };
}

export const foeNames = (foes: readonly Foe[]): string => foes.map((foe) => foe.name).join(', ');

export const cardKey = (fighter: PrepFighter): string => [fighter.sprite, fighter.name, fighter.abilityInfo?.name ?? '', ...(fighter.moves ?? []).map((move) => move.name)].join('|');

const teamOf = (preview: Pick<PreviewState, 'sides'>, seat: number): number => preview.sides[seat]?.side ?? seat;

export const seatsOn = (preview: Pick<PreviewState, 'sides'>, team: number): number[] => preview.sides.flatMap((_, seat) => (teamOf(preview, seat) === team ? [seat] : []));

export const rivalSeats = (preview: Pick<PreviewState, 'sides'>, seat: number): number[] => preview.sides.flatMap((_, other) => (teamOf(preview, other) === teamOf(preview, seat) ? [] : [other]));

export const partnerSeats = (preview: Pick<PreviewState, 'sides'>, seat: number): number[] => seatsOn(preview, teamOf(preview, seat)).filter((other) => other !== seat);

export function slotNote(preview: Pick<PreviewState, 'sides'>, seat: number): string | null {
  const [partner] = partnerSeats(preview, seat);
  if (partner === undefined) return null;
  const leads = seatsOn(preview, teamOf(preview, seat)).indexOf(seat) === 0;
  const name = trainerShort(preview.sides[partner].name);
  const needed = preview.sides[seat].needed;
  return `En 2 vs 2 cada uno elige ${needed} y manda a uno de los dos Pokémon de su lado: tú, al de la ${leads ? 'izquierda' : 'derecha'}; ${name}, al de la ${leads ? 'derecha' : 'izquierda'}. Solo cambias entre los tuyos.`;
}

export const foePartyOf = (preview: Pick<PreviewState, 'sides'>, seat: number): PrepFighter[] => rivalSeats(preview, seat).flatMap((other) => preview.sides[other].party);

export const rolledSides = (preview: PreviewState): number[] => preview.sides.map((side, i) => (preview.mode === 'random' || side.trainerId?.startsWith('ai:') ? i : null)).filter((side): side is number => side !== null);

export function sideStatus(side: PrepSide, rolling: boolean): string {
  if (rolling) return 'roll';
  if (side.picks) return 'revealed';
  if (side.ready) return 'ready';
  return side.draft ? `picking:${side.draft.length}` : 'picking';
}

export function shownOrder(side: PrepSide): { order: number[] | null; drafting: boolean } {
  return { order: side.picks ?? side.locked ?? side.draft ?? null, drafting: !side.picks && !side.locked && Boolean(side.draft) };
}

export interface ShownParty {
  party: readonly { sprite: string }[];
  back: boolean;
}

export const nearSide = (you: number | null): number => you ?? 0;

export const battleParties = (state: Pick<BattleState, 'sides'>, you: number | null): ShownParty[] =>
  state.sides.map((side, index) => ({ party: side.team.filter((fighter) => !fighter.hidden), back: index === nearSide(you) }));

export function prepParties(preview: Pick<PreviewState, 'sides'>, you: number | null): ShownParty[] {
  const near = teamOf(preview, nearSide(you));
  return preview.sides.map((side, seat) => ({ party: side.party, back: teamOf(preview, seat) === near }));
}

export function preloadFor(parties: readonly ShownParty[]): void {
  for (const { party, back } of parties) creature.preloadSprites([...party, { sprite: 'substitute' }], { back });
}

export function togglePick(picks: readonly number[], index: number, needed: number): number[] | 'full' {
  const at = picks.indexOf(index);
  if (at >= 0) return picks.filter((_, i) => i !== at);
  if (picks.length >= needed) return 'full';
  return [...picks, index];
}
