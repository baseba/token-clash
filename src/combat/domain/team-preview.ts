import { buildFighter, type Fighter } from './fighter.js';
import type { RosterEntry } from '../../catalog/domain/roster-entry.js';
import { conflict, invalid } from '../../shared/domain/errors.js';
import { BATTLE_SIZE } from './battle.js';

export const PARTY_SIZE = 6;

export interface PreviewSide {
  trainerId: string;
  name: string;
  avatar?: string;
  frame?: string | null;
  entries: RosterEntry[];
  picks: number[] | null;
  side?: number;
  needed?: number;
  draft?: number[];
  rerolled?: number;
}

export interface PreviewSeatInput {
  trainerId: string;
  name: string;
  avatar?: string;
  frame?: string | null;
  entries: RosterEntry[];
  side?: number;
  needed?: number;
}

export interface PreviewState {
  mode: string;
  picksPerSide: number;
  slots?: 1 | 2;
  sides: PreviewSide[];
  revealed?: boolean;
}

export function createPreview({
  sides,
  mode = 'team',
  picks = BATTLE_SIZE,
  slots = 1,
}: {
  sides: PreviewSeatInput[];
  mode?: string;
  picks?: number;
  slots?: 1 | 2;
}): PreviewState {
  return {
    mode,
    picksPerSide: picks,
    ...(slots === 2 ? { slots } : {}),
    sides: sides.map((s) => ({
      trainerId: s.trainerId,
      name: s.name,
      ...(s.avatar ? { avatar: s.avatar } : {}),
      ...(s.frame ? { frame: s.frame } : {}),
      entries: s.entries.slice(0, PARTY_SIZE),
      picks: null,
      ...(s.side === undefined ? {} : { side: s.side }),
      ...(s.needed === undefined ? {} : { needed: s.needed }),
    })),
  };
}

export const picksNeeded = (preview: PreviewState, sideIndex: number): number => {
  const side = preview.sides[sideIndex];
  return Math.min(side.needed ?? preview.picksPerSide, side.entries.length);
};

export const partnersIn = (preview: PreviewState, seat: number): boolean[] => {
  const own = preview.sides[seat]?.side;
  return preview.sides.map((side, index) => own !== undefined && index !== seat && side.side === own);
};

function validPicks(preview: PreviewState, sideIndex: number, picks: number[]): boolean {
  const needed = picksNeeded(preview, sideIndex);
  return picks.length === needed
    && new Set(picks).size === needed
    && picks.every((i) => Number.isInteger(i) && i >= 0 && i < preview.sides[sideIndex].entries.length);
}

export function pick(preview: PreviewState, sideIndex: number, picks: number[]): void {
  if (preview.sides[sideIndex].picks) throw conflict('Ya elegiste tu equipo.');
  if (!validPicks(preview, sideIndex, picks)) throw invalid(`Elige ${picksNeeded(preview, sideIndex)} Pokémon distintos.`);
  preview.sides[sideIndex].picks = [...picks];
}

export function randomPicks(preview: PreviewState, sideIndex: number, random: () => number = Math.random): number[] {
  const order = preview.sides[sideIndex].entries.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order.slice(0, picksNeeded(preview, sideIndex));
}

export function fillMissing(preview: PreviewState, random: () => number = Math.random): void {
  preview.sides.forEach((side, sideIndex) => {
    if (!side.picks) side.picks = randomPicks(preview, sideIndex, random);
  });
}

export const canReroll = (preview: PreviewState, sideIndex: number): boolean =>
  preview.mode === 'random' && !preview.revealed && preview.sides[sideIndex].rerolled === undefined && !preview.sides[sideIndex].picks;

export const previewReady = (preview: PreviewState): boolean => preview.sides.every((s) => s.picks);

export function chosenEntries(preview: PreviewState, sideIndex: number): RosterEntry[] {
  const { picks, entries } = preview.sides[sideIndex];
  if (!picks) throw conflict('Todavía falta elegir el equipo.');
  return picks.map((i) => entries[i]);
}

export type SeenCard = Pick<Fighter, 'name' | 'speciesName' | 'sprite' | 'shiny' | 'floats' | 'rarity' | 'types' | 'gender'>;

function seenCard(fighter: Fighter): SeenCard {
  return {
    name: fighter.name,
    speciesName: fighter.speciesName,
    sprite: fighter.sprite,
    shiny: fighter.shiny,
    floats: fighter.floats,
    rarity: fighter.rarity,
    types: fighter.types,
    gender: fighter.gender,
  };
}

export interface PreviewSideView {
  trainerId: string;
  name: string;
  avatar: string | null;
  frame: string | null;
  ready: boolean;
  needed: number;
  party: (Fighter | SeenCard)[];
  picks: number[] | null;
  draft: number[] | null;
  locked: number[] | null;
  canReroll: boolean;
  rerolled: number | null;
  side?: number;
  partner?: true;
}

export interface PreviewView {
  mode: string;
  sides: PreviewSideView[];
  revealed: boolean;
}

export function previewView(preview: PreviewState, viewer: number | null = null): PreviewView {
  const partners = viewer === null ? [] : partnersIn(preview, viewer);
  const seated = preview.sides.length > 2;
  return {
    mode: preview.mode,
    sides: preview.sides.map((side, sideIndex) => {
      const fighters = side.entries.map((e) => buildFighter(e));
      const own = viewer === sideIndex;
      const partner = partners[sideIndex] === true;
      const watching = viewer === null || partner;
      return {
        trainerId: side.trainerId,
        name: side.name,
        avatar: side.avatar ?? null,
        frame: side.frame ?? null,
        ready: !!side.picks,
        needed: picksNeeded(preview, sideIndex),
        party: own || watching ? fighters : fighters.map(seenCard),
        picks: own || (viewer === null && preview.revealed) ? side.picks : null,
        draft: watching && !side.picks ? side.draft ?? [] : null,
        locked: watching && !!side.picks ? side.picks : null,
        canReroll: canReroll(preview, sideIndex),
        rerolled: side.rerolled ?? null,
        ...(seated && side.side !== undefined ? { side: side.side } : {}),
        ...(partner ? { partner: true as const } : {}),
      };
    }),
    revealed: !!preview.revealed,
  };
}
