import { expect, test } from 'vitest';
import type { TrainerProgress } from '../home/achievements.ts';
import { trainerLabel } from '../../trainer/trainers.ts';
import { SHOP } from './profile.setup.tsx';
import { baseOf, familyKeys, familyLabel, isFamily, ledgerText, rarityOf, recolorCount, shopListing, trainerItem, unlockTip, versionName, versionState, type ShopContext, type ShopFilters } from './shop.ts';

const context = (progress: TrainerProgress[] = [], avatar = 'youngster_m'): ShopContext => ({ shop: SHOP, progress: new Map(progress.map((entry) => [entry.key, entry])), avatar });
const filters = (extra: Partial<ShopFilters> = {}): ShopFilters => ({ kind: 'ball', ownership: '', rarity: '', query: '', group: '', gender: '', ...extra });

test('a family is the male original, then the female one, then its recolors sorted by name and gender', () => {
  const keys = familyKeys('youngster_m');
  expect(keys.slice(0, 2)).toEqual(['youngster_m', 'youngster_f']);
  expect(keys.toSorted()).toEqual(['youngster_f', 'youngster_f__forest', 'youngster_f__violet', 'youngster_m', 'youngster_m__forest', 'youngster_m__violet']);
  expect(baseOf('youngster_f__forest')).toBe('youngster_m');
  expect(baseOf('youngster_f')).toBe('youngster_m');
  expect(familyLabel('youngster_m')).toBe('Youngster');
  expect(versionName('youngster_m')).toBe('Original ♂');
  expect(versionName('youngster_f__violet')).toBe('Galaxia ♀');
});

test('a trainer whose key is not a name is named in Spanish, and so are its recolors', () => {
  expect(['lt_surge', 'rocket_boss_giovanni_1', 'collector'].map(familyLabel)).toEqual(['Teniente Surge', 'Giovanni', 'Coleccionista']);
  expect(familyLabel('rich_m')).toBe('Millonario');
  expect(['rich_m', 'rich_f'].map(trainerLabel)).toEqual(['Millonario ♂', 'Millonaria ♀']);
  expect(trainerLabel('lt_surge__indigo')).toBe('Teniente Surge Índigo');
  expect(versionName('lt_surge_zapdos')).toBe('Zapdos');
  expect(versionName('collector_melmetal')).toBe('Melmetal');
});

test('the recolor count names the originals it comes after', () => {
  expect(recolorCount('youngster_m', 6)).toBe('4 recolores, después de los originales ♂ y ♀');
  expect(recolorCount('red', 2)).toBe('1 recolor, después del original');
  expect(recolorCount('red', 1)).toBeNull();
});

test('a trainer nobody sells is free and usable unless its progress says it is still locked, or it is the one you wear', () => {
  const locked: TrainerProgress = { key: 'leon', group: 'champion', rarity: 'legendary', title: 'Campeón', unlocked: false, goals: [{ text: 'Victorias', have: 3, need: 50 }] };
  expect(trainerItem(context(), 'leon')).toMatchObject({ owned: true, locked: false });
  expect(trainerItem(context([locked]), 'leon')).toMatchObject({ owned: false, locked: true });
  expect(trainerItem(context([locked], 'leon'), 'leon')).toMatchObject({ owned: true, locked: false });
  expect(versionState(context([locked]), trainerItem(context([locked]), 'leon'))).toBe('locked');
  expect(unlockTip(context([locked]), 'leon')).toEqual({ tip: 'Leon · Campeón', note: 'Te falta: Victorias 3/50' });
  expect(unlockTip(context([{ ...locked, unlocked: true }]), 'leon')).toEqual({ tip: 'Leon · Campeón', note: 'Lo desbloqueaste con: Victorias (50)' });
  expect(unlockTip(context(), 'leon')).toEqual({ tip: trainerLabel('leon'), note: null });
});

test('a free trainer takes its rarity from its progress, and a cosmetic without one is free', () => {
  const youngster = shopListing(context([{ key: 'youngster_m', group: 'starter', rarity: 'rare', unlocked: true }]), filters({ kind: 'trainer', query: 'youngster' })).entries.find((entry) => entry.key === 'youngster_m')!;
  expect(isFamily(youngster)).toBe(true);
  expect(rarityOf(context([{ key: 'youngster_m', group: 'starter', rarity: 'rare', unlocked: true }]), youngster)).toBe('rare');
  expect(rarityOf(context(), shopListing(context(), filters()).entries[0])).toBe('free');
});

test('the listing counts every match, then keeps only what the ownership pill asks for', () => {
  expect(shopListing(context(), filters()).counts).toEqual([4, 2, 2]);
  expect(shopListing(context(), filters({ ownership: 'missing' })).entries.map((entry) => entry.key)).toEqual(['ub', 'mb']);
  expect(shopListing(context(), filters({ kind: 'frame', rarity: 'common' })).entries.map((entry) => entry.key)).toEqual(['bronze']);
});

test('the ledger explains the balance with the save, what was recycled and what was spent', () => {
  expect(ledgerText({ ...SHOP, updatedAt: null })).toBe('550 M de tu save + 50 M reciclados − 100 M gastados');
});
