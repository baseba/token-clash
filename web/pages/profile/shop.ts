import type { Goal, ShopRarity, TrainerProgress } from '../home/achievements.ts';
import { ago, tokensM } from '../../lib/format.ts';
import { trainerLabel, trainerVariant } from '../../trainer/trainers.ts';
import { ballFx, shop as shopModule, trainerSprites } from '../../served.ts';
import type { EquipKind, ShopSummary } from '../../auth/session.ts';

export type ShopKind = EquipKind | 'trainer';

interface ShopItemFields {
  id: string;
  kind: ShopKind;
  name: string;
  price: number;
  desc: string;
  owned: boolean;
}

export interface SoldItem extends ShopItemFields {
  key: string;
  rarity: ShopRarity;
  free?: false;
  requiresName?: string;
  available?: boolean;
  recolorOf?: string;
  edition?: string;
}

interface FreeItem extends ShopItemFields {
  key: string | null;
  rarity: null;
  free: true;
  locked?: boolean;
}

export type ShopItem = SoldItem | FreeItem;

export interface Shop extends ShopSummary {
  avatar: string;
  items: SoldItem[];
}

export interface TrainerFamily {
  kind: 'trainer';
  key: string;
  members: ShopItem[];
  owned: boolean;
}

export type ShopEntry = ShopItem | TrainerFamily;

export type VersionState = 'equipped' | 'owned' | 'locked' | 'buy';

export type Ownership = '' | 'mine' | 'missing';

export interface ShopFilters {
  kind: ShopKind;
  ownership: Ownership;
  rarity: string;
  query: string;
  group: string;
  gender: string;
}

export interface ShopContext {
  shop: Shop;
  progress: Map<string, TrainerProgress>;
  avatar: string;
}

export const SHOP_PAGE = 72;

export const FREE_ITEMS: FreeItem[] = [
  { id: 'ball:pb', kind: 'ball', key: 'pb', name: 'Poké Ball', rarity: null, price: 0, desc: 'La Poké Ball de siempre.', owned: true, free: true },
  { id: 'window:none', kind: 'window', key: null, name: 'Ventana normal', rarity: null, price: 0, desc: 'El cuadro de texto de siempre.', owned: true, free: true },
  { id: 'frame:none', kind: 'frame', key: null, name: 'Sin marco', rarity: null, price: 0, desc: 'Tu foto, sin aro.', owned: true, free: true },
];

const BALL_FX_NOTE: Record<ShopRarity, string> = {
  free: 'Los destellos clásicos de PokeRogue.',
  common: 'Por ser común, con un destello y un anillo de partículas.',
  rare: 'Por ser rara, con más partículas, un segundo anillo y brillo en el suelo.',
  epic: 'Por ser épica, más intenso, con ondas y espirales alrededor de tu Pokémon.',
  legendary: 'Por ser legendaria, suma un segundo efecto, rayos, un pilar de luz y ondas expansivas.',
  mythic: 'Por ser mítica, tres efectos juntos, rayos dobles, lluvia de destellos y una corona de estrellas.',
};
const BARE_FX_NOTE = 'Por ser mítica, la pantalla tiembla y todo se oscurece mientras dura la tormenta.';

export const TRAINER_CATEGORIES: [value: string, text: string][] = [
  ['', 'Todas las categorías'],
  ['class', 'Clases de entrenador'],
  ['shop', 'En venta'],
  ['variant', 'Variantes de colores'],
  ['gym', 'Líderes de gimnasio'],
  ['elite', 'Alto Mando'],
  ['champion', 'Campeones'],
  ['villain', 'Villanos'],
  ['special', 'Especiales'],
];

export const TRAINER_GENDERS: [value: string, text: string][] = [
  ['', 'Ambos géneros'],
  ['♂', '♂ Hombres'],
  ['♀', '♀ Mujeres'],
];

export const OWNERSHIP: [value: Ownership, text: string][] = [
  ['', 'Todo'],
  ['mine', 'Obtenidos'],
  ['missing', 'No obtenidos'],
];

export const VERSION_STATUS: Record<VersionState, string> = { equipped: 'En uso', owned: 'Obtenido', locked: 'Por desbloquear', buy: 'En venta' };
export const CORNER_TIP: Record<VersionState, string> = { equipped: 'En uso', owned: 'Obtenido', locked: 'Bloqueado', buy: 'En venta' };
export const STATE_GLYPH: Record<VersionState, string> = { equipped: 'star', owned: 'check', locked: 'lock', buy: 'coin' };

const RARITIES: Record<ShopRarity, { label: string }> = shopModule.RARITIES;
const RARITY_ORDER = Object.keys(RARITIES);
const FEMALE_OF: Record<string, string> = trainerSprites.FEMALE_OF;
const MALE_OF: Record<string, string> = trainerSprites.MALE_OF;
const TRAINER_SPRITES: string[] = trainerSprites.TRAINER_SPRITES;
const TRAINER_VARIANTS: { key: string; base: string }[] = trainerSprites.TRAINER_VARIANTS;

export const rarityLabel = (rarity: ShopRarity): string => RARITIES[rarity].label;

export const RARITY_OPTIONS: [value: string, text: string][] = Object.entries(RARITIES).map(([value, { label }]) => [value, label]);

export const SHOP_TABS: [value: ShopKind, text: string][] = Object.entries(shopModule.SHOP_KINDS) as [ShopKind, string][];

export const itemLabel = (item: Pick<ShopItem, 'kind' | 'key' | 'name'>): string => (item.kind === 'trainer' ? trainerLabel(item.key ?? '') : item.name);

const entryLabel = (entry: ShopEntry): string => ('members' in entry ? trainerLabel(entry.key) : itemLabel(entry));

export const isFamily = (entry: ShopEntry): entry is TrainerFamily => 'members' in entry;

export const ballPreviewNote = (item: ShopItem): string => [ballFx.ballFxNote(item.key), ballFx.ballFxBare(item.key) ? BARE_FX_NOTE : BALL_FX_NOTE[item.rarity ?? 'free']].filter(Boolean).join(' ');

export const goalProgress = (goal: Goal): string => (goal.need === 1 ? (goal.have >= 1 ? 'Listo' : 'Pendiente') : `${goal.have.toLocaleString('es')} / ${goal.need.toLocaleString('es')}`);

const goalState = (goal: Goal): string => (goal.need === 1 ? (goal.have >= 1 ? 'listo' : 'pendiente') : `${goal.have.toLocaleString('es')}/${goal.need.toLocaleString('es')}`);

export function unlockTip(context: ShopContext, key: string): { tip: string; note: string | null } {
  const progress = context.progress.get(key);
  if (!progress) return { tip: trainerLabel(key), note: null };
  if (progress.group === 'starter') return { tip: `${trainerLabel(key)} · disponible desde el inicio`, note: null };
  const goals = progress.goals ?? [];
  if (progress.unlocked) return { tip: `${trainerLabel(key)} · ${progress.title}`, note: `Lo desbloqueaste con: ${goals.map((goal) => (goal.need === 1 ? goal.text : `${goal.text} (${goal.need.toLocaleString('es')})`)).join(' y ')}` };
  return {
    tip: `${trainerLabel(key)} · ${progress.title}`,
    note: `Te falta: ${goals
      .filter((goal) => goal.have < goal.need)
      .map((goal) => `${goal.text} ${goalState(goal)}`)
      .join(' · ')}`,
  };
}

export const familyBases = (family: string): string[] => [family, FEMALE_OF[family]].filter(Boolean);

export function baseOf(key: string): string {
  const base = trainerVariant(key)?.base ?? key;
  return MALE_OF[base] ?? base;
}

const genderMark = (base: string): string => (base in FEMALE_OF ? '♂' : base in MALE_OF ? '♀' : '');

export const familyLabel = (family: string): string => (FEMALE_OF[family] ? trainerLabel(family).replace(' ♂', '') : trainerLabel(family));

function plainVersionName(key: string): string {
  const variant = trainerVariant(key);
  if (!variant) return 'Original';
  const base = trainerLabel(variant.base);
  if (!variant.name) return trainerSprites.variantColorName(variant);
  return variant.name.startsWith(`${base} `) ? variant.name.slice(base.length + 1) : variant.name;
}

export const versionName = (key: string): string => [plainVersionName(key), genderMark(trainerVariant(key)?.base ?? key)].filter(Boolean).join(' ');

const byVersion = (a: string, b: string): number =>
  plainVersionName(a).localeCompare(plainVersionName(b), 'es', { numeric: true, sensitivity: 'base' }) || genderMark(trainerVariant(a)?.base ?? a).localeCompare(genderMark(trainerVariant(b)?.base ?? b));

export function familyKeys(family: string): string[] {
  const bases = familyBases(family);
  return [
    ...bases,
    ...TRAINER_VARIANTS.filter((variant) => bases.includes(variant.base))
      .map((variant) => variant.key)
      .sort(byVersion),
  ];
}

export function recolorCount(family: string, total: number): string | null {
  const originals = familyBases(family).length;
  const recolors = total - originals;
  if (!recolors) return null;
  return `${recolors} ${recolors === 1 ? 'recolor' : 'recolores'}, ${originals > 1 ? 'después de los originales ♂ y ♀' : 'después del original'}`;
}

const usable = (context: ShopContext, key: string): boolean => key === context.avatar || context.progress.get(key)?.unlocked !== false;

export function trainerItem(context: ShopContext, key: string): ShopItem {
  const sold = context.shop.items.find((item) => item.kind === 'trainer' && item.key === key);
  if (sold) return sold;
  const progress = context.progress.get(key);
  const open = usable(context, key);
  return { id: `trainer:${key}`, kind: 'trainer', key, name: trainerLabel(key), rarity: null, price: 0, desc: progress?.title ?? 'Disponible desde el inicio', owned: open, free: true, locked: !open };
}

export const familyMembers = (context: ShopContext, family: string): ShopItem[] => familyKeys(family).map((key) => trainerItem(context, key));

const isRecolor = (item: ShopItem): boolean => !item.free && Boolean(item.recolorOf);

export const ballVersions = (context: ShopContext, ball: ShopItem): ShopItem[] => [ball, ...context.shop.items.filter((item) => item.recolorOf === ball.key)];

export const editionName = (item: ShopItem): string => (!item.free && item.edition) || 'Original';

export const shownBall = (context: ShopContext, ball: ShopItem): ShopItem => ballVersions(context, ball).find((item) => isEquipped(context, item)) ?? ball;

export const isEquipped = (context: ShopContext, item: ShopItem): boolean => (item.kind === 'trainer' ? context.avatar === item.key : (context.shop.equipped[item.kind] ?? null) === item.key);

export function versionState(context: ShopContext, item: ShopItem): VersionState {
  if (isEquipped(context, item)) return 'equipped';
  if (item.owned) return 'owned';
  if (item.free ? item.locked : item.available === false) return 'locked';
  return 'buy';
}

export function rarityOf(context: ShopContext, entry: ShopEntry): ShopRarity {
  if (entry.kind === 'trainer' && !('price' in entry && entry.price)) return context.progress.get(entry.key ?? '')?.rarity ?? 'common';
  return ('rarity' in entry && entry.rarity) || 'free';
}

function rankOf(context: ShopContext, entry: ShopEntry): number {
  const rank = RARITY_ORDER.indexOf(rarityOf(context, entry));
  return rank === -1 ? 0 : rank;
}

const byRarityThenName = (context: ShopContext) => (a: ShopEntry, b: ShopEntry) => rankOf(context, a) - rankOf(context, b) || entryLabel(a).localeCompare(entryLabel(b), 'es', { numeric: true, sensitivity: 'base' });

function entriesFor(context: ShopContext, filters: ShopFilters): ShopEntry[] {
  if (filters.kind !== 'trainer') return [...FREE_ITEMS, ...context.shop.items].filter((item) => item.kind === filters.kind && !isRecolor(item)).sort(byRarityThenName(context));
  return TRAINER_SPRITES.filter((key) => !trainerVariant(key))
    .filter((base) => !(base in MALE_OF))
    .filter((base) => (!filters.group || familyKeys(base).some((key) => context.progress.get(key)?.group === filters.group)) && (!filters.gender || familyBases(base).some((member) => trainerLabel(member).includes(filters.gender))))
    .map((base): TrainerFamily => {
      const members = familyMembers(context, base);
      return { kind: 'trainer', key: base, members, owned: Boolean(members[0].owned) };
    })
    .sort(byRarityThenName(context));
}

export interface ShopListing {
  counts: [all: number, mine: number, missing: number];
  entries: ShopEntry[];
}

export function shopListing(context: ShopContext, filters: ShopFilters): ShopListing {
  const matchesText = (entry: ShopEntry) => !filters.query || (isFamily(entry) ? entry.members : [entry]).some((member) => itemLabel(member).toLowerCase().includes(filters.query));
  const matchesRarity = (entry: ShopEntry) => !filters.rarity || rarityOf(context, entry) === filters.rarity;
  const matching = entriesFor(context, filters).filter((entry) => matchesText(entry) && matchesRarity(entry));
  const mine = matching.filter((entry) => entry.owned).length;
  return {
    counts: [matching.length, mine, matching.length - mine],
    entries: matching.filter((entry) => !filters.ownership || (filters.ownership === 'mine') === Boolean(entry.owned)),
  };
}

export function genderPick(family: TrainerFamily, gender: string): ShopItem | undefined {
  if (!gender) return undefined;
  const base = familyBases(family.key).find((member) => trainerLabel(member).includes(gender));
  return family.members.find((item) => item.key === base);
}

export const ledgerText = (shop: Shop): string => `${tokensM(shop.total ?? 0)} de tu save${shop.updatedAt ? ` (subido ${ago(shop.updatedAt)})` : ''} + ${tokensM(shop.recycled ?? 0)} reciclados − ${tokensM(shop.spent)} gastados`;
