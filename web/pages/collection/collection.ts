import { STAT_NAME } from '../../details/format.ts';
import type { AbilityInfo, MoveView, NatureInfo, StatKey, Stats } from '../../api/mon.ts';
import type { RosterMon } from '../../auth/session.ts';
import { statFormula } from '../../served.ts';
import { matchesRoster, type RosterFilter } from './RosterFilters.tsx';

export const COLLECTION_PATH = '/coleccion';
export const HIDDEN_POWER = 'hidden-power';
export const UNSAVED_MSG = 'Tienes cambios sin guardar. ¿Descartarlos?';

export type MoveOrigin = 'level' | 'machine' | 'tutor' | 'egg' | 'other';

export type MoveOption = MoveView & {
  key: string;
  type: string;
  pp: number;
  accuracy: number | null;
  origin: MoveOrigin;
  level: number | null;
  supported: boolean;
  doublesOnly?: boolean;
  chosen: boolean;
};

export interface AbilityOption extends AbilityInfo {
  key: string;
  hidden: boolean;
}

export interface MonDetail extends RosterMon {
  speciesBase: Stats;
  ivs: Stats;
  evs: Stats;
  moves: MoveView[];
  ability: string | null;
  movepool: MoveOption[];
  abilityOptions: AbilityOption[];
  currentNature: NatureInfo;
  savedNature: string | null;
  natureOptions: NatureInfo[];
  maxMoves: number;
}

export interface MonBuild {
  moves: string[];
  ability: string | null;
  nature: string;
  evs: Stats;
}

export interface PartyChange {
  ids: string[];
  swapped: RosterMon | null;
}

export function addToParty(roster: readonly RosterMon[], ids: readonly string[], uid: string): PartyChange {
  const byId = new Map(roster.map((mon) => [mon.uid, mon]));
  const added = byId.get(uid);
  const twin = ids.findIndex((id) => byId.get(id)?.species === added?.species);
  if (twin < 0) return { ids: [...ids, uid], swapped: null };
  const next = ids.slice();
  next[twin] = uid;
  return { ids: next, swapped: byId.get(ids[twin]) ?? null };
}

const colorName = (mon: RosterMon): string => (mon.shiny ? 'el shiny' : 'el normal');
const genderName = (mon: RosterMon): string => (mon.gender === 'female' ? 'la hembra' : 'el macho');

export function swapNote(from: RosterMon, to: RosterMon): string {
  if (from.speciesName !== to.speciesName) return `Solo puedes llevar uno de cada especie: cambié a ${from.speciesName} por ${to.speciesName}.`;
  const lookName = from.shiny === to.shiny ? genderName : colorName;
  return `Solo puedes llevar un ${to.speciesName}: cambié ${lookName(from)} por ${lookName(to)}.`;
}

export interface SpeciesCard {
  species: number;
  shown: RosterMon;
  unlocked: RosterMon[];
}

export function speciesCards(roster: readonly RosterMon[], chosen: { team: readonly string[]; preferred: readonly string[] }): SpeciesCard[] {
  const bySpecies = new Map<number, RosterMon[]>();
  for (const mon of roster) bySpecies.set(mon.species, [...(bySpecies.get(mon.species) ?? []), mon]);
  return [...bySpecies].map(([species, unlocked]) => ({
    species,
    unlocked,
    shown: unlocked.find((mon) => chosen.team.includes(mon.uid)) ?? unlocked.find((mon) => chosen.preferred.includes(mon.uid)) ?? unlocked[0],
  }));
}

export interface LookChange {
  uid: string;
  form?: number;
}

export interface FormLook {
  id: number;
  name: string;
  preview: Pick<RosterMon, 'sprite' | 'shiny' | 'gender'>;
  change: LookChange;
}

type Look = Pick<RosterMon, 'speciesId' | 'shiny' | 'gender'>;

function changeTo(look: Look, current: RosterMon, unlocked: readonly RosterMon[]): LookChange | null {
  const sameColor = unlocked.filter((mon) => mon.shiny === look.shiny);
  const inForm = sameColor.filter((mon) => mon.speciesId === look.speciesId);
  const owned = inForm.find((mon) => mon.gender === look.gender) ?? inForm[0];
  if (owned) return { uid: owned.uid };
  const canSwap = (mon: RosterMon) => mon.forms?.some((form) => form.id === look.speciesId);
  const swapped = [current, ...sameColor].find((mon) => mon.shiny === look.shiny && canSwap(mon));
  return swapped ? { uid: swapped.uid, form: look.speciesId } : null;
}

export function allShiny(cards: readonly SpeciesCard[]): boolean | null {
  const switchable = cards.filter(({ shown, unlocked }) => otherColor(shown, unlocked));
  return switchable.length ? switchable.every(({ shown }) => shown.shiny) : null;
}

const isFemaleForm = ({ sprite }: Pick<RosterMon, 'sprite'>): boolean => String(sprite).endsWith('-female');

export function formLooks(current: RosterMon, unlocked: readonly RosterMon[]): FormLook[] {
  const forms = new Map(unlocked.flatMap((mon) => [{ id: mon.speciesId, name: mon.speciesName, sprite: mon.sprite }, ...(mon.forms ?? [])]).map((form) => [form.id, form]));
  return [...forms.values()]
    .filter((form) => isFemaleForm(form) === isFemaleForm(current))
    .sort((first, second) => first.id - second.id)
    .flatMap(({ id, name, sprite }) => {
      const look = { speciesId: id, shiny: current.shiny, gender: current.gender };
      const inColor = changeTo(look, current, unlocked);
      const change = inColor ?? changeTo({ ...look, shiny: !current.shiny }, current, unlocked);
      return change ? [{ id, name, change, preview: { sprite, shiny: inColor ? current.shiny : !current.shiny, gender: current.gender } }] : [];
    });
}

export const hasBothColors = (unlocked: readonly RosterMon[]): boolean => unlocked.some((mon) => mon.shiny) && unlocked.some((mon) => !mon.shiny);

export const otherColor = (current: RosterMon, unlocked: readonly RosterMon[]): LookChange | null => changeTo({ ...current, shiny: !current.shiny }, current, unlocked);

export function otherGender(current: RosterMon, unlocked: readonly RosterMon[]): LookChange | null {
  const others = unlocked.filter((mon) => mon.shiny === current.shiny && mon.gender !== current.gender);
  const other = others.find((mon) => mon.speciesId === current.speciesId) ?? others.find((mon) => isFemaleForm(mon) !== isFemaleForm(current));
  return other ? { uid: other.uid } : null;
}

const hasVariants = ({ shown, unlocked }: SpeciesCard): boolean => formLooks(shown, unlocked).length > 1;

const totalStats = (mon: RosterMon): number => Object.values(mon.stats).reduce((sum, stat) => sum + stat, 0);

function inOrder(cards: SpeciesCard[], order: RosterFilter['order']): SpeciesCard[] {
  switch (order) {
    case 'number':
      return cards;
    case 'name':
      return cards.toSorted((first, second) => first.shown.name.localeCompare(second.shown.name, 'es'));
    case 'stats':
      return cards.toSorted((first, second) => totalStats(second.shown) - totalStats(first.shown));
  }
}

function matchingLook({ shown, unlocked }: SpeciesCard, filter: RosterFilter): RosterMon | undefined {
  const matching = [shown, ...unlocked].filter((mon) => matchesRoster(filter, mon));
  const sameForm = matching.filter((mon) => mon.speciesId === shown.speciesId);
  return matching.find((mon) => mon.uid === shown.uid) ?? sameForm.find((mon) => mon.gender === shown.gender) ?? sameForm[0] ?? matching[0];
}

export function filteredCards(cards: readonly SpeciesCard[], filter: RosterFilter, chosen: { team: readonly string[]; edited: readonly number[] }): SpeciesCard[] {
  const found = cards.flatMap((card) => {
    if (filter.team && !chosen.team.includes(card.shown.uid)) return [];
    if (filter.variants && !hasVariants(card)) return [];
    if (chosen.edited.includes(card.species)) return [card];
    const shown = matchingLook(card, filter);
    return shown ? [{ ...card, shown }] : [];
  });
  return inOrder(found, filter.order);
}

export function moveSlot(ids: readonly string[], from: number, to: number): string[] {
  const next = ids.slice();
  const [id] = next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

export const partyOf = (roster: readonly RosterMon[], team: readonly string[]): RosterMon[] => {
  const byId = new Map(roster.map((mon) => [mon.uid, mon]));
  return team.map((id) => byId.get(id)).filter((mon): mon is RosterMon => Boolean(mon));
};

export const NATURE_STATS: Exclude<StatKey, 'hp'>[] = ['atk', 'def', 'satk', 'sdef', 'spd'];
const NEUTRAL_NATURE_AT: Record<Exclude<StatKey, 'hp'>, string> = { atk: 'hardy', def: 'docile', satk: 'bashful', sdef: 'quirky', spd: 'serious' };
const SUGGESTED_NATURES = { physical: ['adamant', 'jolly'], special: ['modest', 'timid'] };

export const natureLabel = (nature: NatureInfo): string => (nature.up && nature.down ? `${nature.name} (+${STAT_NAME[nature.up]}, −${STAT_NAME[nature.down]})` : `${nature.name} (neutra)`);

export const natureAt = (options: readonly NatureInfo[], up: Exclude<StatKey, 'hp'>, down: Exclude<StatKey, 'hp'>): NatureInfo | undefined =>
  options.find((option) => (up === down ? !option.up && NEUTRAL_NATURE_AT[up] === option.key : option.up === up && option.down === down));

export const physicalAttacker = (base: Stats): boolean => base.atk >= base.satk;

export const suggestedNature = (base: Stats, key: string): boolean => SUGGESTED_NATURES[physicalAttacker(base) ? 'physical' : 'special'].includes(key);

export const spread = (values: Partial<Stats>): Stats => Object.fromEntries(statFormula.STAT_KEYS.map((key) => [key, values[key as StatKey] ?? 0])) as Stats;

export const sameSpread = (a: Stats, b: Stats): boolean => statFormula.STAT_KEYS.every((key) => a[key as StatKey] === b[key as StatKey]);

export interface EvPreset {
  label: string;
  note: string;
  evs: Stats;
  star?: boolean;
}

export function evPresets(base: Stats): EvPreset[] {
  const physical = physicalAttacker(base);
  return [
    { label: 'Sugerido', note: physical ? 'Ataque y Velocidad al máximo: pega fuerte y primero.' : 'At. Esp. y Velocidad al máximo: pega fuerte y primero.', evs: spread(physical ? { atk: 252, spd: 252, hp: 6 } : { satk: 252, spd: 252, hp: 6 }), star: true },
    { label: 'Atacante físico', note: 'Ataque y Velocidad al máximo.', evs: spread({ atk: 252, spd: 252, hp: 6 }) },
    { label: 'Atacante especial', note: 'At. Esp. y Velocidad al máximo.', evs: spread({ satk: 252, spd: 252, hp: 6 }) },
    { label: 'Muro físico', note: 'PS y Defensa al máximo: aguanta golpes físicos.', evs: spread({ hp: 252, def: 252, sdef: 6 }) },
    { label: 'Muro especial', note: 'PS y Def. Esp. al máximo: aguanta golpes especiales.', evs: spread({ hp: 252, sdef: 252, def: 6 }) },
    { label: 'Equilibrado', note: 'Un poco en cada stat.', evs: spread({ hp: 85, atk: 85, def: 85, satk: 85, sdef: 85, spd: 85 }) },
  ];
}

export function withEv(evs: Stats, key: StatKey, raw: string | number): Stats {
  const room = statFormula.MAX_EV_TOTAL - (statFormula.evTotal(evs) - evs[key]);
  return { ...evs, [key]: Math.max(0, Math.min(statFormula.MAX_EV, room, Math.round(Number(raw) || 0))) };
}

export function evLeftText(evs: Stats): string {
  const used = statFormula.evTotal(evs);
  const total = statFormula.MAX_EV_TOTAL;
  return used >= total ? `${total} / ${total} · todo repartido` : `${used} / ${total} · te quedan ${total - used}`;
}

export function statsWith(mon: Pick<MonDetail, 'speciesBase' | 'level' | 'natureOptions'>, natureKey: string, ivs: Stats, evs: Stats): Stats {
  const info = mon.natureOptions.find((option) => option.key === natureKey);
  return Object.fromEntries(
    statFormula.STAT_KEYS.map((key) => [key, statFormula.statValue(key, mon.speciesBase[key as StatKey], ivs[key as StatKey], evs[key as StatKey], mon.level, info?.up === key ? 1.1 : info?.down === key ? 0.9 : 1)]),
  ) as Stats;
}

export function savedBuild(mon: MonDetail): MonBuild {
  const chosen = mon.movepool.filter((move) => move.chosen).map((move) => move.key);
  return { moves: chosen.length ? chosen : mon.moves.map((move) => move.key ?? ''), ability: mon.ability, nature: mon.currentNature.key, evs: { ...mon.evs } };
}

export const sameBuild = (a: MonBuild, b: MonBuild): boolean => a.ability === b.ability && a.nature === b.nature && sameSpread(a.evs, b.evs) && a.moves.join() === b.moves.join();

export const buildChanges = (build: MonBuild, saved: MonBuild) => ({
  ...(build.moves.length ? { moves: build.moves } : {}),
  ...(build.ability ? { ability: build.ability } : {}),
  ...(build.nature !== saved.nature ? { nature: build.nature } : {}),
  ...(sameSpread(build.evs, saved.evs) ? {} : { evs: build.evs }),
});

export const shownMoves = (movepool: readonly MoveOption[], filter: { query: string; origin: MoveOrigin | 'all'; onlyUsable: boolean }, typeLabel: (type: string) => string): MoveOption[] => {
  const query = filter.query.toLowerCase();
  return movepool.filter((move) => (!filter.onlyUsable || move.supported) && (filter.origin === 'all' || move.origin === filter.origin) && (!query || move.name.toLowerCase().includes(query) || typeLabel(move.type).toLowerCase().includes(query)));
};

export function tweenNumber(el: HTMLElement, to: number, ms = 350): () => void {
  const from = Number(el.textContent) || 0;
  if (from === to || !el.isConnected || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.textContent = String(to);
    return () => undefined;
  }
  const start = performance.now();
  let frame = 0;
  const step = (time: number) => {
    const progress = Math.min(1, (time - start) / ms);
    el.textContent = String(Math.round(from + (to - from) * (1 - (1 - progress) ** 3)));
    if (progress < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}
